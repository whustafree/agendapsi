import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Landmark } from 'lucide-react';
import { Alert, Badge, Button, Card, Field, Modal, Spinner, Textarea } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import type { Payment, PlatformSettings } from '../../data/types';
import { SUBSCRIPTION_PRICE_CLP, subscriptionState, trialDaysLeft } from '../../domain/subscription';
import { formatCLP, formatDateTime, formatLongDate } from '../../lib/format';
import { subscriptionLabel, subscriptionTone } from '../../lib/labels';

export default function Subscription() {
  const { profile, source, refreshProfile } = useApp();
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [reported, setReported] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!profile) return;
    let active = true;
    (async () => {
      try {
        const [s, p] = await Promise.all([source.getPlatformSettings(), source.listPayments(profile.id)]);
        if (!active) return;
        setSettings(s);
        setPayments(p);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'No se pudo cargar la información de pago.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [profile, source]);

  if (!profile) return null;

  const now = new Date();
  const state = subscriptionState(profile, now);
  const daysLeft = trialDaysLeft(profile, now);
  const alreadyReported = reported || Boolean(profile.transferReportedAt);

  async function copyDetails() {
    if (!settings) return;
    const text = `AgendaPsi — Transferencia por ${formatCLP(SUBSCRIPTION_PRICE_CLP)}\nBanco: ${settings.bankName}\nTipo: ${settings.accountType}\nCuenta: ${settings.accountNumber}\nTitular: ${settings.holderName}\nRUT: ${settings.holderRut}\nCorreo: ${settings.holderEmail}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  async function sendReport() {
    setError('');
    setSending(true);
    try {
      await source.reportTransfer(profile!.id, note);
      await refreshProfile();
      setReported(true);
      setModalOpen(false);
      setNote('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar el aviso.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div>
      <div>
        <h1 className="text-3xl text-ink sm:text-4xl">Suscripción</h1>
        <p className="mt-2 text-sm text-ink-soft">Plan único de AgendaPsi con {formatCLP(SUBSCRIPTION_PRICE_CLP)} CLP al mes. Pagas por transferencia manual.</p>
      </div>

      {error && <Alert tone="error" className="mt-6">{error}</Alert>}
      {alreadyReported && (
        <Alert tone="success" className="mt-6">
          <span className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Recibimos tu aviso de transferencia. Activaremos tu cuenta cuando confirmemos el pago.
              {profile.transferReportedAt ? ` Aviso enviado el ${formatDateTime(profile.transferReportedAt)}.` : ''}
            </span>
          </span>
        </Alert>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-mute">Estado actual</p>
                <div className="mt-2 flex items-center gap-2">
                  <Badge tone={subscriptionTone(state)}>{subscriptionLabel(state)}</Badge>
                  {state === 'trial' && (
                    <span className="text-sm font-medium text-ink">
                      {daysLeft === 1 ? 'Te queda 1 día de prueba' : `Te quedan ${daysLeft} días de prueba`}
                    </span>
                  )}
                </div>
                <p className="mt-3 max-w-lg text-sm leading-relaxed text-ink-soft">
                  {state === 'trial' &&
                    'Durante la prueba tienes acceso completo: tu página pública recibe reservas y puedes configurar todo. Cuando termine, podrás activar tu suscripción con una transferencia.'}
                  {state === 'active' &&
                    `Tu suscripción está activa hasta el ${formatLongDate(profile.subscriptionPaidUntil ?? new Date().toISOString())}.`}
                  {state === 'past_due' &&
                    'Tu página pública dejó de recibir reservas nuevas y el panel está en modo solo lectura para configuración. Tus citas ya confirmadas siguen funcionando con normalidad. Transfiere para reactivar todo.'}
                  {state === 'suspended' && 'Tu cuenta está suspendida por el equipo de AgendaPsi. Escríbenos si necesitas revisar tu caso.'}
                </p>
              </div>
              <div className="rounded-2xl bg-sage-50 px-4 py-3 text-right">
                <p className="text-xs text-ink-mute">Plan mensual</p>
                <p className="mt-0.5 font-display text-2xl text-ink">{formatCLP(SUBSCRIPTION_PRICE_CLP)}</p>
                <p className="text-xs text-ink-mute">CLP / mes</p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button type="button" onClick={() => setModalOpen(true)} disabled={alreadyReported}>
                {alreadyReported ? 'Aviso enviado' : 'Ya transferí'}
              </Button>
              {state === 'trial' && (
                <p className="flex items-center text-xs text-ink-mute">Puedes avisarnos antes de que termine la prueba.</p>
              )}
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-xl text-ink">Historial de pagos</h2>
            {loading ? (
              <div className="flex justify-center py-8"><Spinner /></div>
            ) : payments.length === 0 ? (
              <p className="mt-3 text-sm text-ink-soft">Aún no hay pagos registrados. Cuando confirmemos tu primera transferencia aparecerá aquí.</p>
            ) : (
              <ul className="mt-4 divide-y divide-ink/[0.06]">
                {payments.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-medium text-ink">{formatCLP(p.amountClp)}</p>
                      <p className="text-xs text-ink-mute">
                        Período: {formatLongDate(p.periodFrom)} — {formatLongDate(p.periodTo)}
                      </p>
                      {p.note && <p className="mt-0.5 text-xs text-ink-soft">Nota: {p.note}</p>}
                    </div>
                    <span className="text-xs text-ink-mute">Confirmado el {formatLongDate(p.paidAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sand-100 text-ink-soft">
                  <Landmark className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-lg text-ink">Datos para transferir</h2>
                  <p className="text-xs text-ink-mute">Transfiere {formatCLP(SUBSCRIPTION_PRICE_CLP)} CLP</p>
                </div>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => void copyDetails()}>
                <Copy className="h-3.5 w-3.5" /> {copied ? 'Copiado' : 'Copiar'}
              </Button>
            </div>
            {loading || !settings ? (
              <div className="flex justify-center py-6"><Spinner /></div>
            ) : (
              <>
                <dl className="mt-5 space-y-3 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-mute">Banco</dt>
                    <dd className="text-right font-medium text-ink">{settings.bankName}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-mute">Tipo de cuenta</dt>
                    <dd className="text-right font-medium text-ink">{settings.accountType}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-mute">Número</dt>
                    <dd className="text-right font-medium text-ink">{settings.accountNumber}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-mute">Titular</dt>
                    <dd className="text-right font-medium text-ink">{settings.holderName}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-mute">RUT</dt>
                    <dd className="text-right font-medium text-ink">{settings.holderRut}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-mute">Correo</dt>
                    <dd className="text-right font-medium text-ink">{settings.holderEmail}</dd>
                  </div>
                </dl>
                <p className="mt-5 rounded-2xl bg-mist p-4 text-xs leading-relaxed text-ink-soft">{settings.transferNote}</p>
              </>
            )}
          </Card>
          <p className="px-1 text-xs leading-relaxed text-ink-mute">
            La activación la realiza una persona del equipo tras confirmar la transferencia, normalmente en menos de 24 horas hábiles.
            Mientras tanto, tus datos y citas se conservan intactos.
          </p>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Avisar transferencia">
        <div className="space-y-4">
          <p className="text-sm text-ink-soft">
            Cuéntanos cuándo y desde qué banco transferiste para identificar tu pago más rápido.
          </p>
          <Field label="Nota para el equipo (opcional)" htmlFor="transfer-note">
            <Textarea id="transfer-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Transferí hoy desde Banco Estado a nombre de…" className="min-h-[90px]" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>Cancelar</Button>
            <Button type="button" loading={sending} onClick={() => void sendReport()}>Enviar aviso</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

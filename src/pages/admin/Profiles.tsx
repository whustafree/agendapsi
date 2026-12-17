import { useEffect, useState } from 'react';
import { Clock, Landmark } from 'lucide-react';
import { Alert, Avatar, Badge, Button, Card, Field, Modal, Spinner, Textarea } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import type { Payment, Profile } from '../../data/types';
import { subscriptionState, extendPaidUntil } from '../../domain/subscription';
import { formatCLP, formatDateKeyLong, formatLongDate, toDateKey } from '../../lib/format';
import { subscriptionLabel, subscriptionTone } from '../../lib/labels';

export default function Profiles() {
  const { source } = useApp();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [payments, setPayments] = useState<Record<string, Payment[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activateTarget, setActivateTarget] = useState<Profile | null>(null);
  const [note, setNote] = useState('');
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const list = await source.adminListProfiles();
      setProfiles(list);
      const entries = await Promise.all(list.map(async (p) => [p.id, await source.listPayments(p.id)] as const));
      setPayments(Object.fromEntries(entries));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar los psicólogos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  function openActivate(p: Profile) {
    setActivateTarget(p);
    setNote('');
    setModalError('');
  }

  async function confirmActivate() {
    if (!activateTarget) return;
    setModalError('');
    setSaving(true);
    try {
      await source.adminActivateDays(activateTarget.id, 30, note);
      setActivateTarget(null);
      await load();
    } catch (e) {
      setModalError(e instanceof Error ? e.message : 'No se pudo activar la suscripción.');
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(p: Profile, status: 'active' | 'suspended') {
    setError('');
    try {
      await source.adminSetStatus(p.id, status);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cambiar el estado.');
    }
  }

  return (
    <div>
      {error && <Alert tone="error" className="mb-5">{error}</Alert>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl text-ink">Psicólogos</h2>
          <p className="mt-1 text-sm text-ink-soft">Activa suscripciones tras confirmar la transferencia bancaria.</p>
        </div>
        <span className="text-sm text-ink-mute">{profiles.length} registrados</span>
      </div>

      <div className="mt-5 space-y-4">
        {loading && <div className="flex justify-center py-16"><Spinner /></div>}
        {!loading && profiles.length === 0 && <Card className="p-8 text-center text-sm text-ink-soft">Aún no hay psicólogos registrados.</Card>}
        {!loading &&
          profiles.map((p) => {
            const state = subscriptionState(p, new Date());
            const list = payments[p.id] ?? [];
            const last = list[0];
            return (
              <Card key={p.id} className="p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <Avatar name={p.fullName} src={p.photoUrl} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-semibold text-ink">{p.fullName}</p>
                        <Badge tone={subscriptionTone(state)}>{subscriptionLabel(state)}</Badge>
                        {!p.onboarded && <Badge tone="gray">Onboarding pendiente</Badge>}
                        {p.transferReportedAt && <Badge tone="amber">Aviso de transferencia</Badge>}
                      </div>
                      <p className="mt-0.5 text-sm text-ink-mute">{p.email} · /{p.slug}</p>
                      <p className="mt-1.5 text-xs text-ink-soft">
                        {state === 'trial' && `Prueba hasta ${formatLongDate(p.trialEndsAt)}`}
                        {state === 'active' && p.subscriptionPaidUntil && `Pagada hasta ${formatLongDate(p.subscriptionPaidUntil)}`}
                        {state === 'past_due' && `Venció el ${formatLongDate(p.subscriptionPaidUntil ?? p.trialEndsAt)}`}
                        {state === 'suspended' && 'Cuenta suspendida manualmente'}
                      </p>
                      {p.transferReportedAt && (
                        <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                          Aviso enviado el {formatLongDate(p.transferReportedAt)}
                          {p.transferNote ? `: “${p.transferNote}”` : ''}
                        </p>
                      )}
                      {last && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-mute">
                          <Landmark className="h-3.5 w-3.5" /> Último pago: {formatCLP(last.amountClp)} el {formatLongDate(last.paidAt)}
                          {last.note ? ` · ${last.note}` : ''} · período hasta {formatLongDate(last.periodTo)}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" onClick={() => openActivate(p)}>
                      Activar 30 días
                    </Button>
                    {state === 'suspended' || p.planStatus === 'suspended' ? (
                      <Button type="button" variant="outline" size="sm" onClick={() => void changeStatus(p, 'active')}>
                        Reactivar
                      </Button>
                    ) : (
                      <Button type="button" variant="outline" size="sm" onClick={() => void changeStatus(p, 'suspended')}>
                        Suspender
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
      </div>

      <Modal open={Boolean(activateTarget)} onClose={() => setActivateTarget(null)} title="Activar suscripción">
        <div className="space-y-4">
          {modalError && <Alert tone="error">{modalError}</Alert>}
          {activateTarget && (
            <div className="rounded-2xl bg-mist p-4 text-sm">
              <p className="font-medium text-ink">{activateTarget.fullName}</p>
              <p className="mt-1 text-ink-soft">{activateTarget.email}</p>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-mute">
                <Clock className="h-3.5 w-3.5" /> Se suman 30 días desde{' '}
                {activateTarget.subscriptionPaidUntil && new Date(activateTarget.subscriptionPaidUntil) > new Date()
                  ? formatDateKeyLong(toDateKey(activateTarget.subscriptionPaidUntil))
                  : 'hoy'}{' '}
                (nueva fecha: {formatLongDate(extendPaidUntil(activateTarget.subscriptionPaidUntil, new Date(), 30))}).
              </p>
            </div>
          )}
          <Field label="Nota del pago (opcional)" htmlFor="admin-pay-note">
            <Textarea id="admin-pay-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Transferencia recibida, comprobante #…" className="min-h-[80px]" />
          </Field>
          <p className="text-xs text-ink-mute">Se registrará un pago manual de {formatCLP(9900)} CLP y la cuenta pasará a estado activo.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setActivateTarget(null)}>Cancelar</Button>
            <Button type="button" loading={saving} onClick={() => void confirmActivate()}>Confirmar activación</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

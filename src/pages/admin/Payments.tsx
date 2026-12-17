import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field, Input, Select, Spinner, Textarea } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import type { Profile } from '../../data/types';
import { formatCLP, formatLongDate } from '../../lib/format';

export default function Payments() {
  const { source } = useApp();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [note, setNote] = useState('');
  const [days, setDays] = useState('30');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function load() {
    try {
      const list = await source.adminListProfiles();
      setProfiles(list);
      if (!selectedId && list[0]) setSelectedId(list[0].id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar los datos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedId) {
      setError('Selecciona un psicólogo.');
      return;
    }
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const { profile, payment } = await source.adminActivateDays(selectedId, Number(days) || 30, note);
      setSuccess(`Pago registrado para ${profile.fullName}: ${formatCLP(payment.amountClp)}. Suscripción activa hasta ${formatLongDate(payment.periodTo)}.`);
      setNote('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el pago.');
    } finally {
      setSaving(false);
    }
  }

  const selected = profiles.find((p) => p.id === selectedId);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_0.9fr]">
      <Card className="p-6">
        <h2 className="text-2xl text-ink">Registrar pago manual</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Confirma una transferencia recibida y activa o extiende la suscripción del profesional.
        </p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          {success && <Alert tone="success">{success}</Alert>}
          {loading ? (
            <div className="flex justify-center py-8"><Spinner /></div>
          ) : (
            <>
              <Field label="Psicólogo" htmlFor="payment-profile">
                <Select id="payment-profile" value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.email})
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Días a activar" htmlFor="payment-days">
                  <Input id="payment-days" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
                </Field>
                <Field label="Monto" htmlFor="payment-amount">
                  <Input id="payment-amount" value={formatCLP(9900)} readOnly aria-readonly />
                </Field>
              </div>
              <Field label="Nota del pago (opcional)" htmlFor="payment-note">
                <Textarea id="payment-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Comprobante, banco, fecha…" className="min-h-[80px]" />
              </Field>
              <Button type="submit" loading={saving}>Registrar pago y activar</Button>
            </>
          )}
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="text-xl text-ink">Resumen del profesional</h2>
        {!selected ? (
          <p className="mt-3 text-sm text-ink-soft">Selecciona un psicólogo para ver su estado.</p>
        ) : (
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-ink-mute">Nombre</dt>
              <dd className="text-right font-medium text-ink">{selected.fullName}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-mute">Correo</dt>
              <dd className="text-right font-medium text-ink">{selected.email}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-mute">Plan registrado</dt>
              <dd className="text-right font-medium text-ink">{selected.planStatus}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-mute">Prueba hasta</dt>
              <dd className="text-right font-medium text-ink">{formatLongDate(selected.trialEndsAt)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-mute">Pagada hasta</dt>
              <dd className="text-right font-medium text-ink">
                {selected.subscriptionPaidUntil ? formatLongDate(selected.subscriptionPaidUntil) : 'Sin pago'}
              </dd>
            </div>
          </dl>
        )}
        <p className="mt-5 rounded-2xl bg-mist p-4 text-xs leading-relaxed text-ink-soft">
          La extensión se calcula desde la fecha pagada si todavía es futura; si ya venció, se cuenta desde hoy. Queda
          registrado quién confirmó el pago y la nota ingresada.
        </p>
      </Card>
    </div>
  );
}

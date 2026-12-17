import { useEffect, useState } from 'react';
import { fromZonedTime } from 'date-fns-tz';
import { CalendarClock, CalendarOff, Clock, Trash2 } from 'lucide-react';
import { Alert, Avatar, Badge, Button, Card, Field, Input, Modal, Spinner, Textarea } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import type { Appointment, AppointmentStatus, TimeOff } from '../../data/types';
import { formatCLP, formatDateTime, formatLongDate, formatTime, TIME_ZONE } from '../../lib/format';
import { isReadOnly, subscriptionState } from '../../domain/subscription';
import { appointmentStatusLabel, appointmentStatusTone } from '../../lib/labels';

function toIsoFromLocalInput(value: string): string {
  const full = value.length === 16 ? `${value}:00` : value;
  return fromZonedTime(full, TIME_ZONE).toISOString();
}

export default function Agenda() {
  const { profile, source } = useApp();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [timeOff, setTimeOff] = useState<TimeOff[]>([]);
  const [loading, setLoading] = useState(true);

  const [blockOpen, setBlockOpen] = useState(false);
  const [blockStart, setBlockStart] = useState('');
  const [blockEnd, setBlockEnd] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [blockError, setBlockError] = useState('');
  const [blockSaving, setBlockSaving] = useState(false);

  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleValue, setRescheduleValue] = useState('');
  const [rescheduleError, setRescheduleError] = useState('');
  const [rescheduleSaving, setRescheduleSaving] = useState(false);
  const [actionError, setActionError] = useState('');

  async function load() {
    if (!profile) return;
    try {
      const [appts, off] = await Promise.all([source.listAppointments(profile.id), source.listTimeOff(profile.id)]);
      setAppointments(appts);
      setTimeOff(off);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, source]);

  if (!profile) return null;

  const readOnly = isReadOnly(subscriptionState(profile, new Date()));
  const now = Date.now();
  const upcoming = appointments
    .filter((a) => a.status === 'confirmed' && new Date(a.startsAt).getTime() >= now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const history = appointments
    .filter((a) => !(a.status === 'confirmed' && new Date(a.startsAt).getTime() >= now))
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt));

  async function setStatus(appt: Appointment, status: AppointmentStatus) {
    setActionError('');
    try {
      const updated = await source.updateAppointmentStatus(profile!.id, appt.id, status);
      setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'No se pudo actualizar la cita.');
    }
  }

  function openBlock() {
    setBlockStart('');
    setBlockEnd('');
    setBlockReason('');
    setBlockError('');
    setBlockOpen(true);
  }

  async function saveBlock() {
    if (!blockStart || !blockEnd) {
      setBlockError('Completa la fecha y hora de inicio y fin.');
      return;
    }
    setBlockError('');
    setBlockSaving(true);
    try {
      const startsAt = toIsoFromLocalInput(blockStart);
      const endsAt = toIsoFromLocalInput(blockEnd);
      const created = await source.addTimeOff(profile!.id, { startsAt, endsAt, reason: blockReason });
      setTimeOff((prev) => [...prev, created].sort((a, b) => a.startsAt.localeCompare(b.startsAt)));
      setBlockOpen(false);
    } catch (e) {
      setBlockError(e instanceof Error ? e.message : 'No se pudo guardar el bloqueo.');
    } finally {
      setBlockSaving(false);
    }
  }

  async function removeBlock(id: string) {
    await source.removeTimeOff(id);
    setTimeOff((prev) => prev.filter((t) => t.id !== id));
  }

  function openReschedule(appt: Appointment) {
    setRescheduleTarget(appt);
    setRescheduleValue('');
    setRescheduleError('');
  }

  async function saveReschedule() {
    if (!rescheduleTarget || !rescheduleValue) {
      setRescheduleError('Ingresa la nueva fecha y hora.');
      return;
    }
    setRescheduleSaving(true);
    setRescheduleError('');
    try {
      const updated = await source.rescheduleAppointment(profile!.id, rescheduleTarget.id, toIsoFromLocalInput(rescheduleValue));
      setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setRescheduleTarget(null);
    } catch (e) {
      setRescheduleError(e instanceof Error ? e.message : 'No se pudo reprogramar la cita.');
    } finally {
      setRescheduleSaving(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl text-ink sm:text-4xl">Agenda</h1>
          <p className="mt-2 text-sm text-ink-soft">Gestiona tus citas, marca asistencia y bloquea horarios cuando lo necesites.</p>
        </div>
        {!readOnly && (
          <Button type="button" variant="outline" onClick={openBlock}>
            <CalendarOff className="h-4 w-4" /> Bloquear horario
          </Button>
        )}
      </div>

      {readOnly && (
        <Alert tone="warning" className="mt-5">
          Tu cuenta está en modo solo lectura. Puedes gestionar tus citas existentes (asistencia o cancelación), pero no
          crear bloqueos ni reprogramar hasta activar tu suscripción.
        </Alert>
      )}
      {actionError && <Alert tone="error" className="mt-5">{actionError}</Alert>}

      <section className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl text-ink">Próximas citas</h2>
          {!loading && <span className="text-sm text-ink-mute">{upcoming.length} confirmadas</span>}
        </div>
        <div className="mt-4 space-y-3">
          {loading && <div className="flex justify-center py-12"><Spinner /></div>}
          {!loading && upcoming.length === 0 && (
            <Card className="p-8 text-center text-sm text-ink-soft">No tienes citas confirmadas próximas.</Card>
          )}
          {!loading &&
            upcoming.map((appt) => (
              <Card key={appt.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <Avatar name={appt.patientName} size="sm" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-semibold text-ink">{appt.patientName}</p>
                        <Badge tone={appointmentStatusTone(appt.status)}>{appointmentStatusLabel(appt.status)}</Badge>
                      </div>
                      <p className="mt-0.5 text-sm text-ink-soft">
                        {appt.serviceName} · {appt.durationMin} min · {formatCLP(appt.priceClp)}
                      </p>
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-mute">
                        <CalendarClock className="h-3.5 w-3.5" /> {formatDateTime(appt.startsAt)}
                      </p>
                      <p className="mt-1 text-xs text-ink-mute">
                        {appt.patientEmail}
                        {appt.patientPhone ? ` · ${appt.patientPhone}` : ''}
                      </p>
                      {appt.reason && (
                        <p className="mt-2 rounded-xl bg-mist px-3 py-2 text-xs text-ink-soft">Motivo: {appt.reason}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="secondary" size="sm" onClick={() => void setStatus(appt, 'completed')}>
                      Asistió
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => void setStatus(appt, 'no_show')}>
                      No asistió
                    </Button>
                    {!readOnly && (
                      <Button type="button" variant="outline" size="sm" onClick={() => openReschedule(appt)}>
                        Reprogramar
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-600 hover:bg-red-50"
                      onClick={() => void setStatus(appt, 'cancelled')}
                    >
                      Cancelar cita
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
        </div>
      </section>

      {timeOff.length > 0 && (
        <section className="mt-10">
          <h2 className="text-2xl text-ink">Bloqueos de horario</h2>
          <div className="mt-4 space-y-2.5">
            {timeOff.map((t) => (
              <Card key={t.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-sand-100 text-ink-soft">
                    <Clock className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium text-ink">{t.reason || 'Bloqueo de horario'}</p>
                    <p className="text-xs text-ink-mute">
                      {formatLongDate(t.startsAt)} · {formatTime(t.startsAt)}–{formatTime(t.endsAt)} h
                    </p>
                  </div>
                </div>
                {!readOnly && (
                  <Button type="button" variant="ghost" size="sm" aria-label="Eliminar bloqueo" className="text-red-600 hover:bg-red-50" onClick={() => void removeBlock(t.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </Card>
            ))}
          </div>
        </section>
      )}

      <section className="mt-10">
        <h2 className="text-2xl text-ink">Historial</h2>
        <div className="mt-4 space-y-2.5">
          {!loading && history.length === 0 && (
            <Card className="p-6 text-sm text-ink-soft">Aquí aparecerán las citas pasadas, canceladas o completadas.</Card>
          )}
          {history.map((appt) => (
            <Card key={appt.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-mist text-ink-soft">
                  <CalendarClock className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-medium text-ink">{appt.patientName}</p>
                  <p className="text-xs text-ink-mute">
                    {appt.serviceName} · {formatDateTime(appt.startsAt)}
                  </p>
                </div>
              </div>
              <Badge tone={appointmentStatusTone(appt.status)}>{appointmentStatusLabel(appt.status)}</Badge>
            </Card>
          ))}
        </div>
      </section>

      <Modal open={blockOpen} onClose={() => setBlockOpen(false)} title="Bloquear horario">
        <div className="space-y-4">
          {blockError && <Alert tone="error">{blockError}</Alert>}
          <p className="text-sm text-ink-soft">Estos horarios no aparecerán disponibles en tu página pública. Horario de Chile.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Inicio" htmlFor="block-start">
              <Input id="block-start" type="datetime-local" value={blockStart} onChange={(e) => setBlockStart(e.target.value)} />
            </Field>
            <Field label="Fin" htmlFor="block-end">
              <Input id="block-end" type="datetime-local" value={blockEnd} onChange={(e) => setBlockEnd(e.target.value)} />
            </Field>
          </div>
          <Field label="Motivo (opcional)" htmlFor="block-reason">
            <Textarea id="block-reason" value={blockReason} onChange={(e) => setBlockReason(e.target.value)} className="min-h-[70px]" placeholder="Vacaciones, trámite, feriado…" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setBlockOpen(false)}>Cancelar</Button>
            <Button type="button" loading={blockSaving} onClick={() => void saveBlock()}>Guardar bloqueo</Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(rescheduleTarget)} onClose={() => setRescheduleTarget(null)} title="Reprogramar cita">
        <div className="space-y-4">
          {rescheduleError && <Alert tone="error">{rescheduleError}</Alert>}
          {rescheduleTarget && (
            <p className="text-sm text-ink-soft">
              Cita actual de <span className="font-medium text-ink">{rescheduleTarget.patientName}</span>: {formatDateTime(rescheduleTarget.startsAt)}. Elige un nuevo horario dentro de tu disponibilidad.
            </p>
          )}
          <Field label="Nueva fecha y hora" htmlFor="reschedule-start">
            <Input id="reschedule-start" type="datetime-local" value={rescheduleValue} onChange={(e) => setRescheduleValue(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRescheduleTarget(null)}>Cancelar</Button>
            <Button type="button" loading={rescheduleSaving} onClick={() => void saveReschedule()}>Guardar cambio</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

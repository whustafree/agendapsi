import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarDays, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { Alert, Button, Card, Logo, Spinner } from '../components/ui';
import { useApp } from '../context/AppContext';
import type { Appointment } from '../data/types';
import { formatDateTime } from '../lib/format';

export default function CancelAppointment() {
  const { token } = useParams();
  const { source } = useApp();
  const [loading, setLoading] = useState(true);
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancelled, setCancelled] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const appt = await source.getAppointmentByToken(token ?? '');
        if (!active) return;
        setAppointment(appt);
        if (appt?.status === 'cancelled') setCancelled(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token, source]);

  async function handleCancel() {
    setError('');
    setBusy(true);
    try {
      const updated = await source.cancelByToken(token ?? '');
      setAppointment(updated);
      setCancelled(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cancelar la hora.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-mist">
      <header className="border-b border-ink/[0.06]">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-5 py-4">
          <Link to="/"><Logo /></Link>
          <Link to="/" className="text-sm text-ink-mute hover:text-ink">Inicio</Link>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-5 py-12">
        {loading && <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>}

        {!loading && !appointment && (
          <Card className="p-8 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
              <XCircle className="h-7 w-7" />
            </span>
            <h1 className="mt-4 text-2xl text-ink">El enlace no es válido</h1>
            <p className="mt-2 text-sm text-ink-soft">No encontramos una cita asociada a este enlace. Si necesitas ayuda, contacta directamente al profesional.</p>
          </Card>
        )}

        {!loading && appointment && cancelled && (
          <Card className="p-8 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sage-100 text-sage-700">
              <CheckCircle2 className="h-7 w-7" />
            </span>
            <h1 className="mt-4 text-3xl text-ink">Hora cancelada</h1>
            <p className="mt-2 text-sm text-ink-soft">
              Tu hora del {formatDateTime(appointment.startsAt)} fue cancelada correctamente. El cupo quedó nuevamente disponible.
            </p>
            <Link to="/" className="mt-6 inline-block text-sm font-medium text-sage-700 hover:underline">Volver a AgendaPsi</Link>
          </Card>
        )}

        {!loading && appointment && !cancelled && appointment.status !== 'confirmed' && (
          <Card className="p-8 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-mist text-ink-soft">
              <CalendarDays className="h-7 w-7" />
            </span>
            <h1 className="mt-4 text-2xl text-ink">Esta cita no se puede cancelar</h1>
            <p className="mt-2 text-sm text-ink-soft">
              La cita ya fue gestionada por el profesional. Si tienes dudas, contáctate directamente con él.
            </p>
            <Link to="/" className="mt-6 inline-block text-sm font-medium text-sage-700 hover:underline">Volver a AgendaPsi</Link>
          </Card>
        )}

        {!loading && appointment && !cancelled && appointment.status === 'confirmed' && (
          <Card className="p-7 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-sage-600">Cancelación de hora</p>
            <h1 className="mt-2 text-3xl text-ink">¿Cancelar mi hora?</h1>
            <p className="mt-2 text-sm text-ink-soft">
              Revisa los datos antes de confirmar. Puedes cancelar en línea hasta 24 horas antes del inicio de tu sesión.
            </p>

            {error && <Alert tone="error" className="mt-5">{error}</Alert>}

            <div className="mt-6 rounded-2xl bg-mist/70 p-5 text-sm">
              <div className="flex items-start justify-between gap-4">
                <span className="text-ink-mute">Paciente</span>
                <span className="text-right font-medium text-ink">{appointment.patientName}</span>
              </div>
              <div className="mt-3 flex items-start justify-between gap-4">
                <span className="text-ink-mute">Servicio</span>
                <span className="text-right font-medium text-ink">{appointment.serviceName}</span>
              </div>
              <div className="mt-3 flex items-start justify-between gap-4">
                <span className="text-ink-mute">Fecha y hora</span>
                <span className="text-right font-medium text-ink">
                  {formatDateTime(appointment.startsAt)}
                </span>
              </div>
              <div className="mt-3 flex items-start justify-between gap-4">
                <span className="text-ink-mute">Estado</span>
                <span className="text-right font-medium text-sage-700">Confirmada</span>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Button variant="danger" loading={busy} onClick={() => void handleCancel()} className="flex-1">
                Cancelar mi hora
              </Button>
              <Link
                to="/"
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-ink/15 bg-white px-4 py-2.5 text-sm font-medium text-ink hover:border-sage-400"
              >
                <CalendarDays className="h-4 w-4" /> Volver a AgendaPsi
              </Link>
            </div>
            <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-ink-mute">
              <Clock className="h-3.5 w-3.5" /> Pasadas las 24 horas previas, contáctate directamente con tu profesional.
            </p>
          </Card>
        )}
      </main>
    </div>
  );
}

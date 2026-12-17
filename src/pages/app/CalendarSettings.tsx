import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Unlink } from 'lucide-react';
import { Alert, Badge, Button, Card, Spinner } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { isDemoMode } from '../../data';
import type { CalendarConnection, SyncJob } from '../../data/types';
import { subscriptionState, isReadOnly } from '../../domain/subscription';
import { formatDateTime } from '../../lib/format';

export default function CalendarSettings() {
  const { profile, source } = useApp();
  const [connection, setConnection] = useState<CalendarConnection | null>(null);
  const [jobs, setJobs] = useState<SyncJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const readOnly = profile ? isReadOnly(subscriptionState(profile, new Date())) : false;

  async function load() {
    if (!profile) return;
    try {
      const [conn, list] = await Promise.all([source.getCalendarConnection(profile.id), source.listSyncJobs(profile.id)]);
      setConnection(conn);
      setJobs(list);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, source]);

  if (!profile) return null;

  async function connect() {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const conn = await source.connectGoogleCalendar(profile!.id);
      if (conn.authUrl) {
        window.location.href = conn.authUrl;
        return;
      }
      setConnection(conn);
      setMessage(isDemoMode() ? 'Google Calendar conectado (simulado en modo demo).' : 'Google Calendar conectado.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo conectar Google Calendar.');
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const conn = await source.disconnectGoogleCalendar(profile!.id);
      setConnection(conn);
      setMessage('Google Calendar desconectado. Tu agenda de AgendaPsi sigue funcionando.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo desconectar.');
    } finally {
      setBusy(false);
    }
  }

  async function retry() {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      const updated = await source.retrySyncJobs(profile!.id);
      setJobs(updated);
      setMessage('Reintentamos las sincronizaciones pendientes.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo reintentar.');
    } finally {
      setBusy(false);
    }
  }

  const pending = jobs.filter((j) => !j.doneAt);

  return (
    <div>
      <div>
        <h1 className="text-3xl text-ink sm:text-4xl">Calendario</h1>
        <p className="mt-2 text-sm text-ink-soft">
          Conecta tu Google Calendar para reflejar tus reservas y bloquear automáticamente los horarios que ya tienes ocupados.
        </p>
      </div>

      {readOnly && (
        <Alert tone="warning" className="mt-6">
          Tu cuenta está en modo solo lectura. Activa tu suscripción para modificar la conexión con Google Calendar.
        </Alert>
      )}
      {error && <Alert tone="error" className="mt-6">{error}</Alert>}
      {message && <Alert tone="success" className="mt-6">{message}</Alert>}

      <Card className="mt-6 p-6">
        {loading ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-50 text-sage-700">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                  <rect x="3" y="4" width="18" height="17" rx="3" />
                  <path d="M8 2v4M16 2v4M3 9h18" strokeLinecap="round" />
                  <path d="M12 13v3l2 1" strokeLinecap="round" />
                </svg>
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl text-ink">Google Calendar</h2>
                  <Badge tone={connection?.connected ? 'sage' : 'gray'}>
                    {connection?.connected ? 'Conectado' : 'Sin conectar'}
                  </Badge>
                </div>
                {connection?.connected ? (
                  <p className="mt-1.5 text-sm text-ink-soft">
                    {connection.email ? `${connection.email} · ` : ''}
                    Calendario: <span className="font-medium text-ink">{connection.calendarId || 'primary'}</span>
                    {connection.lastSyncAt ? ` · Última sincronización: ${formatDateTime(connection.lastSyncAt)}` : ''}
                  </p>
                ) : (
                  <p className="mt-1.5 max-w-xl text-sm text-ink-soft">
                    Al conectar, AgendaPsi leerá tus eventos ocupados para no ofrecer esos cupos y creará un evento por cada reserva confirmada.
                    Google Calendar es un espejo: si falla, tus reservas en AgendaPsi se mantienen y se reintentan.
                  </p>
                )}
              </div>
            </div>
            {!readOnly && (
              <div className="flex flex-wrap gap-2">
                {connection?.connected ? (
                  <Button type="button" variant="outline" loading={busy} onClick={() => void disconnect()}>
                    <Unlink className="h-4 w-4" /> Desconectar
                  </Button>
                ) : (
                  <Button type="button" loading={busy} onClick={() => void connect()}>
                    Conectar Google Calendar
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </Card>

      <Card className="mt-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl text-ink">Sincronizaciones</h2>
            <p className="mt-1 text-sm text-ink-soft">
              {pending.length === 0
                ? 'No hay operaciones pendientes con Google Calendar.'
                : `Hay ${pending.length} operación(es) pendiente(s) de sincronizar.`}
            </p>
          </div>
          {!readOnly && pending.length > 0 && (
            <Button type="button" variant="outline" size="sm" loading={busy} onClick={() => void retry()}>
              <RefreshCw className="h-4 w-4" /> Reintentar pendientes
            </Button>
          )}
        </div>
        {jobs.length > 0 && (
          <ul className="mt-4 divide-y divide-ink/[0.06]">
            {jobs.slice(0, 10).map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div className="flex items-center gap-2">
                  {job.doneAt ? (
                    <CheckCircle2 className="h-4 w-4 text-sage-600" />
                  ) : (
                    <RefreshCw className="h-4 w-4 text-amber-600" />
                  )}
                  <span className="font-medium text-ink">
                    {job.action === 'create' ? 'Crear evento' : job.action === 'update' ? 'Actualizar evento' : 'Eliminar evento'}
                  </span>
                  <span className="text-xs text-ink-mute">intento {job.attempts}</span>
                </div>
                <span className="text-xs text-ink-mute">
                  {job.doneAt ? 'Completado' : 'Pendiente'}
                  {job.lastError ? ` · ${job.lastError}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="mt-6 rounded-2xl border border-dashed border-ink/10 p-5 text-xs leading-relaxed text-ink-mute">
        <p className="font-semibold uppercase tracking-wider text-ink-soft">Cómo funciona la sincronización</p>
        <p className="mt-2">
          AgendaPsi consulta los eventos ocupados de tu calendario con un tiempo de espera corto. Si Google no responde,
          la página sigue mostrando tus cupos y las reservas se crean igual; las escrituras fallidas quedan en cola y se
          reintentan automáticamente. Los eventos creados en Google bloquean cupos y siempre se respetan como ocupados.
        </p>
        {isDemoMode() && (
          <p className="mt-2 text-ink-soft">Estás en modo demo local: la conexión con Google se simula sin salir de la app.</p>
        )}
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fromZonedTime } from 'date-fns-tz';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  ShieldCheck,
  User,
  Video,
} from 'lucide-react';
import { Alert, Avatar, Badge, Button, Card, Field, Input, Logo, Spinner, Textarea } from '../components/ui';
import { useApp } from '../context/AppContext';
import type { Appointment, Profile, Service } from '../data/types';
import { BookingValidationError, SlotTakenError, SubscriptionUnavailableError } from '../data/errors';
import type { AvailabilityRule, BusyInterval } from '../domain/types';
import { generateSlots, isSlotFree, DEFAULT_TIME_ZONE } from '../domain/slots';
import { MAX_ADVANCE_MS, MIN_NOTICE_MS, validateBookingRequest } from '../domain/booking';
import { canAcceptBookings, subscriptionState } from '../domain/subscription';
import {
  TIME_ZONE,
  addDaysDateKey,
  addMonthsToDateKey,
  buildMonthGrid,
  formatCLP,
  formatDateKeyLong,
  formatLongDate,
  formatTime,
  monthLabel,
  todayDateKey,
  weekdayShort,
} from '../lib/format';

const WEEK_HEADERS = [1, 2, 3, 4, 5, 6, 0];

export default function PublicBooking() {
  const { slug } = useParams();
  const { source } = useApp();

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [rules, setRules] = useState<AvailabilityRule[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');

  const [monthCursor, setMonthCursor] = useState(todayDateKey());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [busy, setBusy] = useState<BusyInterval[]>([]);
  const [busyLoading, setBusyLoading] = useState(true);

  const [patientName, setPatientName] = useState('');
  const [patientEmail, setPatientEmail] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [appointment, setAppointment] = useState<Appointment | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    (async () => {
      try {
        const p = await source.getProfileBySlug(slug ?? '');
        if (cancelled) return;
        if (!p) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const [svc, avail] = await Promise.all([
          source.listServices(p.id, { onlyActive: true }),
          source.listAvailability(p.id),
        ]);
        if (cancelled) return;
        setProfile(p);
        setServices(svc);
        setRules(avail);
        setSelectedServiceId(svc[0]?.id ?? '');
        setLoading(false);
      } catch {
        if (!cancelled) {
          setNotFound(true);
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, source]);

  const state = profile ? subscriptionState(profile, new Date()) : 'past_due';
  const available = Boolean(profile && profile.onboarded && canAcceptBookings(state));

  const grid = useMemo(() => buildMonthGrid(monthCursor), [monthCursor]);

  async function reloadBusy() {
    if (!profile) return;
    setBusyLoading(true);
    const start = grid[0].dateKey;
    const end = grid[grid.length - 1].dateKey;
    const from = fromZonedTime(`${start}T00:00:00`, TIME_ZONE).toISOString();
    const to = fromZonedTime(`${addDaysDateKey(end, 1)}T00:00:00`, TIME_ZONE).toISOString();
    try {
      const b = await source.getBusyIntervals(profile.id, from, to);
      setBusy(b);
    } catch {
      setBusy([]);
    } finally {
      setBusyLoading(false);
    }
  }

  useEffect(() => {
    if (!profile || !available) return;
    void reloadBusy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, available, monthCursor, source]);

  const service = services.find((s) => s.id === selectedServiceId) ?? null;
  const durationMin = service?.durationMin ?? 50;
  const nowMs = Date.now();
  const todayKey = todayDateKey(new Date());
  const maxDateKey = addDaysDateKey(todayKey, 60);

  function freeSlotsForDate(dateKey: string): string[] {
    return generateSlots(rules, dateKey, durationMin, DEFAULT_TIME_ZONE).filter((slot) => {
      const ms = new Date(slot).getTime();
      if (ms < nowMs + MIN_NOTICE_MS || ms > nowMs + MAX_ADVANCE_MS) return false;
      return isSlotFree(slot, durationMin, busy);
    });
  }

  function isDayAvailable(cell: { dateKey: string; inMonth: boolean }): boolean {
    if (busyLoading || !cell.inMonth) return false;
    if (cell.dateKey < todayKey || cell.dateKey > maxDateKey) return false;
    return freeSlotsForDate(cell.dateKey).length > 0;
  }

  const slots = selectedDate && !busyLoading ? freeSlotsForDate(selectedDate) : [];

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!profile || !service || !selectedSlot) {
      setErrors(['Selecciona un servicio, un día y una hora disponibles.']);
      return;
    }
    const input = {
      slug: profile.slug,
      serviceId: service.id,
      startsAt: selectedSlot,
      patientName,
      patientEmail,
      patientPhone: patientPhone || undefined,
      reason: reason || undefined,
    };
    const validation = validateBookingRequest(input, new Date());
    if (!validation.ok) {
      setErrors(validation.errors);
      return;
    }
    setErrors([]);
    setSubmitting(true);
    try {
      const appt = await source.bookAppointment(input);
      setAppointment(appt);
    } catch (err) {
      if (err instanceof SlotTakenError) {
        setErrors([err.message]);
        setSelectedSlot(null);
        await reloadBusy();
      } else if (err instanceof BookingValidationError) {
        setErrors(err.errors);
      } else if (err instanceof SubscriptionUnavailableError) {
        setErrors([err.message]);
      } else {
        setErrors([err instanceof Error ? err.message : 'No se pudo completar la reserva. Intenta nuevamente.']);
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (notFound || !profile) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-5 text-center">
        <p className="font-display text-6xl text-sage-300">404</p>
        <h1 className="mt-4 text-3xl text-ink">No encontramos esta página</h1>
        <p className="mt-2 text-sm text-ink-soft">Revisa el enlace o contacta directamente al profesional.</p>
        <Link to="/" className="mt-6 text-sm font-medium text-sage-700 hover:underline">
          Ir a AgendaPsi
        </Link>
      </div>
    );
  }

  if (!available) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-5 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sand-100 text-ink-soft">
          <Clock className="h-6 w-6" />
        </span>
        <h1 className="mt-5 text-3xl text-ink">Temporalmente no disponible</h1>
        <p className="mt-2 max-w-sm text-sm text-ink-soft">
          Esta agenda no está recibiendo reservas nuevas por el momento. Vuelve a intentarlo más tarde o contacta
          directamente al profesional.
        </p>
        <Link to="/" className="mt-8 text-sm font-medium text-sage-700 hover:underline">
          Ir a AgendaPsi
        </Link>
      </div>
    );
  }

  const serviceInitials = `${profile.fullName}`;

  return (
    <div className="min-h-screen bg-mist">
      <header className="border-b border-ink/[0.06] bg-mist/90">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <Link to="/" aria-label="AgendaPsi inicio">
            <Logo />
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-mute">
            <ShieldCheck className="h-4 w-4 text-sage-600" /> Reserva segura
          </span>
        </div>
      </header>

      {appointment ? (
        <main className="mx-auto max-w-2xl px-5 py-12">
          <Card className="overflow-hidden">
            <div className="bg-sage-700 px-6 py-8 text-center text-white sm:px-10">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white/15">
                <CheckCircle2 className="h-8 w-8" />
              </span>
              <h1 className="mt-4 text-3xl text-white">Reserva confirmada</h1>
              <p className="mt-2 text-sm text-sage-100">
                Te enviamos un correo de confirmación a {appointment.patientEmail}
              </p>
            </div>
            <div className="space-y-5 px-6 py-8 sm:px-10">
              <div className="rounded-2xl bg-mist/70 p-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-mute">Detalle de tu hora</p>
                <div className="mt-4 space-y-3 text-sm">
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-ink-mute">Servicio</span>
                    <span className="text-right font-medium text-ink">{appointment.serviceName}</span>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-ink-mute">Fecha y hora</span>
                    <span className="text-right font-medium text-ink">
                      {formatLongDate(appointment.startsAt)} · {formatTime(appointment.startsAt)} h
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-ink-mute">Profesional</span>
                    <span className="text-right font-medium text-ink">{profile.fullName}</span>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-ink-mute">Paciente</span>
                    <span className="text-right font-medium text-ink">{appointment.patientName}</span>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <span className="text-ink-mute">Valor referencial</span>
                    <span className="text-right font-medium text-ink">{formatCLP(appointment.priceClp)}</span>
                  </div>
                </div>
              </div>

              {profile.paymentInstructions && (
                <div className="rounded-2xl border border-sand-200 bg-sand-50 p-5">
                  <p className="text-sm font-semibold text-ink">Pago de la sesión</p>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-soft">
                    {profile.paymentInstructions}
                  </p>
                  <p className="mt-2 text-xs text-ink-mute">
                    El pago lo recibes directamente con tu profesional. AgendaPsi no procesa el pago de sesiones.
                  </p>
                </div>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Link
                  to={`/cancelar/${appointment.cancelToken}`}
                  className="text-sm font-medium text-ink-soft underline decoration-ink/20 underline-offset-4 hover:text-ink"
                >
                  ¿No puedes asistir? Cancelar mi hora
                </Link>
                <Link to="/" className="text-sm font-medium text-sage-700 hover:underline">
                  Ir a AgendaPsi
                </Link>
              </div>
              <p className="text-xs text-ink-mute">
                Puedes cancelar en línea hasta 24 horas antes del inicio de tu sesión.
              </p>
            </div>
          </Card>
        </main>
      ) : (
        <main className="mx-auto max-w-5xl px-5 py-8 sm:py-12">
          <div className="grid gap-8 lg:grid-cols-[0.82fr_1.18fr]">
            {/* Perfil */}
            <aside>
              <Card className="p-6 sm:p-7">
                <div className="flex items-start gap-4">
                  <Avatar name={serviceInitials} src={profile.photoUrl} size="lg" />
                  <div className="min-w-0 pt-1">
                    <h1 className="text-2xl leading-tight text-ink sm:text-3xl">{profile.fullName}</h1>
                    <p className="mt-1 text-sm font-medium text-sage-700">{profile.specialty}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {profile.city && (
                        <Badge tone="gray">
                          <MapPin className="h-3 w-3" /> {profile.city}
                        </Badge>
                      )}
                      {profile.modality && (
                        <Badge tone="gray">
                          {profile.modality.toLowerCase().includes('online') ? <Video className="h-3 w-3" /> : <User className="h-3 w-3" />}{' '}
                          {profile.modality}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                {profile.bio && <p className="mt-6 whitespace-pre-line text-sm leading-relaxed text-ink-soft">{profile.bio}</p>}
                <div className="mt-6 border-t border-ink/[0.06] pt-5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-ink-mute">Cómo reservar</p>
                  <ol className="mt-3 space-y-2.5 text-sm text-ink-soft">
                    <li className="flex gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sage-100 text-[11px] font-semibold text-sage-800">1</span>
                      Elige el tipo de sesión
                    </li>
                    <li className="flex gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sage-100 text-[11px] font-semibold text-sage-800">2</span>
                      Selecciona día y hora disponible
                    </li>
                    <li className="flex gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sage-100 text-[11px] font-semibold text-sage-800">3</span>
                      Completa tus datos y confirma
                    </li>
                  </ol>
                </div>
              </Card>
              <p className="mt-4 px-2 text-xs leading-relaxed text-ink-mute">
                Tus datos solo son visibles para {profile.fullName}. Si necesitas cambiar o cancelar tu hora, usa el
                enlace del correo de confirmación.
              </p>
            </aside>

            {/* Reserva */}
            <Card className="p-5 sm:p-7">
              <h2 className="text-2xl text-ink sm:text-3xl">Reserva tu hora</h2>
              <p className="mt-1.5 text-sm text-ink-soft">
                Horarios en hora de Chile (zona {TIME_ZONE}). Los cupos disponibles se actualizan en tiempo real.
              </p>

              {errors.length > 0 && (
                <Alert tone="error" className="mt-5">
                  {errors.join(' ')}
                </Alert>
              )}

              <form onSubmit={onSubmit} className="mt-6 space-y-7">
                {/* Servicio */}
                <section>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-mute">1 · Tipo de sesión</h3>
                  <div className="mt-3 space-y-2.5">
                    {services.map((s) => {
                      const active = s.id === selectedServiceId;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setSelectedServiceId(s.id);
                            setSelectedSlot(null);
                          }}
                          className={`flex w-full items-center justify-between gap-4 rounded-2xl border px-4 py-3.5 text-left transition ${
                            active ? 'border-sage-500 bg-sage-50 ring-1 ring-sage-500/30' : 'border-ink/[0.08] bg-white hover:border-sage-300'
                          }`}
                        >
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-ink">{s.name}</span>
                            <span className="mt-0.5 block text-xs text-ink-mute">
                              {s.durationMin} minutos · valor referencial {formatCLP(s.priceClp)}
                            </span>
                          </span>
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              active ? 'border-sage-600 bg-sage-600 text-white' : 'border-ink/15'
                            }`}
                          >
                            {active && <Check className="h-3 w-3" />}
                          </span>
                        </button>
                      );
                    })}
                    {services.length === 0 && (
                      <p className="rounded-2xl bg-mist p-4 text-sm text-ink-soft">Este profesional aún no publica servicios.</p>
                    )}
                  </div>
                </section>

                {/* Fecha */}
                <section>
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-mute">2 · Día y hora</h3>
                    {busyLoading && <Spinner className="h-4 w-4" />}
                  </div>
                  <div className="mt-3 rounded-3xl border border-ink/[0.08] p-4">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        aria-label="Mes anterior"
                        disabled={monthCursor.slice(0, 7) <= todayKey.slice(0, 7)}
                        onClick={() => {
                          setMonthCursor(addMonthsToDateKey(monthCursor, -1));
                          setSelectedDate(null);
                          setSelectedSlot(null);
                        }}
                        className="rounded-full p-2 text-ink-soft hover:bg-ink/[0.05] disabled:opacity-30"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <p className="text-sm font-semibold text-ink">{monthLabel(monthCursor)}</p>
                      <button
                        type="button"
                        aria-label="Mes siguiente"
                        disabled={monthCursor.slice(0, 7) >= maxDateKey.slice(0, 7)}
                        onClick={() => {
                          setMonthCursor(addMonthsToDateKey(monthCursor, 1));
                          setSelectedDate(null);
                          setSelectedSlot(null);
                        }}
                        className="rounded-full p-2 text-ink-soft hover:bg-ink/[0.05] disabled:opacity-30"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-3 grid grid-cols-7 text-center text-[11px] font-medium uppercase tracking-wide text-ink-mute">
                      {WEEK_HEADERS.map((wd) => (
                        <span key={wd} className="py-1">
                          {weekdayShort(wd)}
                        </span>
                      ))}
                    </div>
                    <div className="mt-1 grid grid-cols-7 gap-1.5">
                      {grid.map((cell) => {
                        const enabled = isDayAvailable(cell);
                        const selected = selectedDate === cell.dateKey;
                        return (
                          <button
                            key={cell.dateKey}
                            type="button"
                            disabled={!enabled}
                            aria-label={formatDateKeyLong(cell.dateKey)}
                            aria-pressed={selected}
                            onClick={() => {
                              setSelectedDate(cell.dateKey);
                              setSelectedSlot(null);
                            }}
                            className={`relative flex h-11 flex-col items-center justify-center rounded-xl text-sm transition ${
                              selected
                                ? 'bg-sage-700 font-semibold text-white shadow-sm'
                                : enabled
                                  ? 'bg-sage-50 font-medium text-sage-900 hover:bg-sage-100'
                                  : `text-ink-mute ${cell.inMonth ? '' : 'opacity-40'}`
                            }`}
                          >
                            {cell.day}
                            {enabled && !selected && <span className="absolute bottom-1.5 h-1 w-1 rounded-full bg-sage-500" aria-hidden />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mt-4">
                    {!selectedDate && (
                      <p className="flex items-center gap-2 text-sm text-ink-mute">
                        <CalendarDays className="h-4 w-4" /> Elige un día disponible en el calendario.
                      </p>
                    )}
                    {selectedDate && busyLoading && <Spinner className="h-5 w-5" />}
                    {selectedDate && !busyLoading && slots.length === 0 && (
                      <p className="text-sm text-ink-mute">No quedan cupos disponibles para este día. Prueba con otra fecha.</p>
                    )}
                    {selectedDate && !busyLoading && slots.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs text-ink-mute">{formatDateKeyLong(selectedDate)}</p>
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                          {slots.map((slot) => {
                            const active = selectedSlot === slot;
                            return (
                              <button
                                key={slot}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setSelectedSlot(slot)}
                                className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                                  active
                                    ? 'border-sage-600 bg-sage-600 text-white'
                                    : 'border-ink/[0.1] bg-white text-ink hover:border-sage-400'
                                }`}
                              >
                                {formatTime(slot)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                {/* Datos */}
                <section>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-mute">3 · Tus datos</h3>
                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                    <Field label="Nombre completo" htmlFor="pb-name">
                      <Input id="pb-name" value={patientName} onChange={(e) => setPatientName(e.target.value)} placeholder="María González" autoComplete="name" />
                    </Field>
                    <Field label="Correo electrónico" htmlFor="pb-email">
                      <Input id="pb-email" type="email" value={patientEmail} onChange={(e) => setPatientEmail(e.target.value)} placeholder="maria@correo.cl" autoComplete="email" />
                    </Field>
                    <Field label="Teléfono (opcional)" htmlFor="pb-phone" className="sm:col-span-2">
                      <Input id="pb-phone" value={patientPhone} onChange={(e) => setPatientPhone(e.target.value)} placeholder="+56 9 …" autoComplete="tel" />
                    </Field>
                    <Field label="Motivo de consulta (opcional)" htmlFor="pb-reason" className="sm:col-span-2" hint="Solo lo verá el profesional. Puedes dejarlo en blanco.">
                      <Textarea id="pb-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-[80px]" maxLength={300} />
                    </Field>
                  </div>

                  {selectedSlot && service && selectedDate && (
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-sage-50 px-4 py-3 text-sm">
                      <span className="font-medium text-sage-900">{service.name}</span>
                      <span className="text-sage-800">
                        {formatDateKeyLong(selectedDate)} · {formatTime(selectedSlot)} h
                      </span>
                    </div>
                  )}

                  <Button type="submit" size="lg" loading={submitting} disabled={!selectedSlot || !service} className="mt-6 w-full">
                    Confirmar reserva
                  </Button>
                  <p className="mt-3 text-center text-xs text-ink-mute">
                    Al confirmar aceptas que tus datos sean usados para gestionar esta reserva.
                  </p>
                </section>
              </form>
            </Card>
          </div>

          <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-ink/[0.06] pt-5 text-xs text-ink-mute">
            <span>Reservas gestionadas con AgendaPsi</span>
            <span className="flex items-center gap-4">
              <Link to="/legal/terminos" className="hover:text-ink">Términos</Link>
              <Link to="/legal/privacidad" className="hover:text-ink">Privacidad</Link>
            </span>
          </footer>
        </main>
      )}
    </div>
  );
}


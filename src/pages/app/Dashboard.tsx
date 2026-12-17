import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Briefcase, CalendarDays, CreditCard, ExternalLink, Users } from 'lucide-react';
import { Avatar, Badge, Card, Spinner } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import type { Appointment, Service } from '../../data/types';
import { subscriptionState, trialDaysLeft } from '../../domain/subscription';
import { formatCLP, formatDateTime, formatLongDate, formatTime, initials } from '../../lib/format';
import { appointmentStatusLabel, appointmentStatusTone, subscriptionLabel, subscriptionTone } from '../../lib/labels';

export default function Dashboard() {
  const { profile, source } = useApp();
  const [services, setServices] = useState<Service[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile) return;
    let active = true;
    (async () => {
      try {
        const [svc, appts] = await Promise.all([
          source.listServices(profile.id),
          source.listAppointments(profile.id),
        ]);
        if (!active) return;
        setServices(svc);
        setAppointments(appts);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [profile, source]);

  if (!profile) return null;
  const now = Date.now();
  const firstName = profile.fullName.split(/\s+/).slice(0, 2).join(' ');
  const state = subscriptionState(profile, new Date());
  const daysLeft = trialDaysLeft(profile, new Date());
  const upcoming = appointments
    .filter((a) => a.status === 'confirmed' && new Date(a.startsAt).getTime() >= now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const weekEnd = now + 7 * 24 * 60 * 60 * 1000;
  const thisWeek = upcoming.filter((a) => new Date(a.startsAt).getTime() <= weekEnd);
  const activeServices = services.filter((s) => s.active).length;

  const stats = [
    {
      label: 'Próximas citas',
      value: loading ? '—' : String(upcoming.length),
      icon: CalendarDays,
      hint: 'Confirmadas a futuro',
    },
    {
      label: 'Esta semana',
      value: loading ? '—' : String(thisWeek.length),
      icon: Users,
      hint: 'Próximos 7 días',
    },
    {
      label: 'Servicios activos',
      value: loading ? '—' : String(activeServices),
      icon: Briefcase,
      hint: 'Visibles en tu página',
    },
    {
      label: 'Suscripción',
      value: subscriptionLabel(state),
      icon: CreditCard,
      hint:
        state === 'trial'
          ? daysLeft === 1
            ? 'Te queda 1 día de prueba'
            : `Te quedan ${daysLeft} días de prueba`
          : state === 'active'
            ? `Activa hasta ${formatLongDate(profile.subscriptionPaidUntil ?? new Date().toISOString())}`
            : 'Revisa tu suscripción',
    },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-ink-mute">Panel del profesional</p>
          <h1 className="mt-1 text-3xl text-ink sm:text-4xl">Hola, {firstName}</h1>
          <p className="mt-2 text-sm text-ink-soft">Este es el resumen de tu agenda y tu página pública.</p>
        </div>
        <Link
          to={`/${profile.slug}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white px-4 py-2.5 text-sm font-medium text-ink hover:border-sage-400"
        >
          Ver mi página pública <ExternalLink className="h-4 w-4" />
        </Link>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} className="p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-ink-mute">{s.label}</p>
                <p className="mt-2 text-2xl font-semibold text-ink">{s.value}</p>
                <p className="mt-1 text-xs text-ink-mute">{s.hint}</p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sage-50 text-sage-700">
                <s.icon className="h-5 w-5" />
              </span>
            </div>
            {s.label === 'Suscripción' && (
              <Badge tone={subscriptionTone(state)} className="mt-3">
                {subscriptionLabel(state)}
              </Badge>
            )}
          </Card>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
        <Card className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl text-ink">Próximas citas</h2>
              <p className="mt-1 text-sm text-ink-soft">Tus próximas sesiones confirmadas.</p>
            </div>
            <Link to="/app/agenda" className="inline-flex items-center gap-1 text-sm font-medium text-sage-700 hover:underline">
              Ver agenda <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="mt-5">
            {loading && (
              <div className="flex justify-center py-10">
                <Spinner />
              </div>
            )}
            {!loading && upcoming.length === 0 && (
              <div className="rounded-2xl border border-dashed border-ink/10 p-8 text-center">
                <p className="text-sm font-medium text-ink">No tienes citas próximas</p>
                <p className="mt-1 text-sm text-ink-soft">Comparte tu página pública para empezar a recibir reservas.</p>
              </div>
            )}
            {!loading && upcoming.length > 0 && (
              <ul className="divide-y divide-ink/[0.06]">
                {upcoming.slice(0, 5).map((appt) => (
                  <li key={appt.id} className="flex items-center gap-4 py-3.5">
                    <Avatar name={appt.patientName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{appt.patientName}</p>
                      <p className="truncate text-xs text-ink-mute">
                        {appt.serviceName} · {formatDateTime(appt.startsAt)}
                      </p>
                    </div>
                    <div className="hidden text-right sm:block">
                      <p className="text-sm font-medium text-ink">{formatTime(appt.startsAt)} h</p>
                      <p className="text-xs text-ink-mute">{formatCLP(appt.priceClp)}</p>
                    </div>
                    <Badge tone={appointmentStatusTone(appt.status)}>{appointmentStatusLabel(appt.status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex items-start gap-4">
              <Avatar name={profile.fullName} src={profile.photoUrl} />
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-ink">{profile.fullName}</p>
                <p className="truncate text-sm text-sage-700">{profile.specialty || 'Completa tu perfil'}</p>
                <p className="mt-1 text-xs text-ink-mute">{initials(profile.fullName)} · {profile.city || 'Sin ciudad'}</p>
              </div>
            </div>
            <p className="mt-4 text-sm text-ink-soft">
              Tu enlace público es <span className="font-medium text-ink">/{profile.slug}</span>. Compártelo con tus
              pacientes para que reserven directo.
            </p>
            <Link
              to="/app/servicios"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-sage-700 hover:underline"
            >
              Configurar servicios <ArrowRight className="h-4 w-4" />
            </Link>
          </Card>
          <Card className="bg-sage-900 p-6 text-sage-50">
            <p className="text-xs font-semibold uppercase tracking-wider text-sage-300">Recordatorio</p>
            <p className="mt-2 text-lg leading-snug text-white">
              Tus pacientes pagan directo a ti. AgendaPsi solo pone la agenda y la tecnología.
            </p>
            <Link to="/app/suscripcion" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-sage-100 hover:underline">
              Ver mi suscripción <ArrowRight className="h-4 w-4" />
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}

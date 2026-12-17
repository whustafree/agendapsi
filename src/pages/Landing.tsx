import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarCheck,
  CalendarDays,
  Check,
  Clock,
  CreditCard,
  Globe,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Logo, Badge } from '../components/ui';
import { isDemoMode } from '../data';
import { SUBSCRIPTION_PRICE_CLP, TRIAL_DAYS } from '../domain/subscription';
import { formatCLP } from '../lib/format';

export default function Landing() {
  const demo = isDemoMode();
  return (
    <div className="min-h-screen overflow-hidden bg-mist">
      <header className="sticky top-0 z-40 border-b border-ink/[0.06] bg-mist/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <Logo />
          <nav className="hidden items-center gap-8 text-sm font-medium text-ink-soft md:flex">
            <a href="#como-funciona" className="hover:text-ink">
              Cómo funciona
            </a>
            <a href="#funciones" className="hover:text-ink">
              Funciones
            </a>
            <a href="#precios" className="hover:text-ink">
              Precios
            </a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link to="/login" className="whitespace-nowrap rounded-full px-2 py-2 text-sm font-medium text-ink-soft hover:text-ink sm:px-3">
              Ingresar
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-sage-700 px-3 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-sage-800 sm:px-4 sm:py-2.5 sm:text-sm"
            >
              Crear mi agenda
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative">
          <div className="pointer-events-none absolute -right-32 top-10 h-96 w-96 rounded-full bg-sage-200/50 blur-3xl" aria-hidden />
          <div className="pointer-events-none absolute -left-24 bottom-0 h-72 w-72 rounded-full bg-sand-200/60 blur-3xl" aria-hidden />
          <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-14 lg:grid-cols-[1.05fr_0.95fr] lg:pt-20">
            <div>
              <Badge tone="sage" className="mb-6 px-3 py-1 text-sm">
                <Sparkles className="h-3.5 w-3.5" /> Agenda online para psicólogos en Chile
              </Badge>
              <h1 className="max-w-xl text-[2.75rem] leading-[1.05] text-ink sm:text-6xl">
                Tu agenda llena,
                <span className="block italic text-sage-700">tus pacientes tranquilos.</span>
              </h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-ink-soft">
                Una página propia para que tus pacientes reserven hora, paguen directo a ti y reciban recordatorios
                automáticos. Tú solo abres tu agenda y te dedicas a acompañar.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 rounded-full bg-sage-700 px-6 py-3.5 text-base font-medium text-white shadow-soft transition hover:bg-sage-800"
                >
                  Probar 14 días gratis <ArrowRight className="h-4 w-4" />
                </Link>
                {demo && (
                  <Link
                    to="/dra-ana-perez"
                    className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white px-6 py-3.5 text-base font-medium text-ink transition hover:border-sage-400"
                  >
                    Ver página de ejemplo
                  </Link>
                )}
              </div>
              <p className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-mute">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-sage-600" /> Sin tarjeta para empezar
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-sage-600" /> Cobras tus sesiones directo
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-4 w-4 text-sage-600" /> 0% comisión por reserva
                </span>
              </p>
            </div>

            {/* Visual mock */}
            <div className="relative mx-auto w-full max-w-md">
              <div className="card relative z-10 overflow-hidden p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-ink-mute">Semana del 15 al 21</p>
                    <h2 className="mt-1 text-2xl">Tu agenda</h2>
                  </div>
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sage-100 text-sage-700">
                    <CalendarDays className="h-5 w-5" />
                  </span>
                </div>
                <div className="mt-6 grid grid-cols-5 gap-2">
                  {[
                    { d: 'Lun', n: 15, busy: false },
                    { d: 'Mar', n: 16, busy: true },
                    { d: 'Mié', n: 17, busy: true },
                    { d: 'Jue', n: 18, busy: false },
                    { d: 'Vie', n: 19, busy: true },
                  ].map((day) => (
                    <div
                      key={day.d}
                      className={`rounded-2xl border px-2 py-3 text-center ${
                        day.busy ? 'border-sage-200 bg-sage-50' : 'border-ink/[0.06] bg-mist/60'
                      }`}
                    >
                      <p className="text-[11px] font-medium text-ink-mute">{day.d}</p>
                      <p className="mt-1 text-lg font-semibold">{day.n}</p>
                      <div className={`mx-auto mt-1.5 h-1.5 w-1.5 rounded-full ${day.busy ? 'bg-sage-500' : 'bg-ink/10'}`} />
                    </div>
                  ))}
                </div>
                <div className="mt-5 space-y-2.5">
                  <div className="flex items-center justify-between rounded-2xl bg-sage-50 px-4 py-3">
                    <div>
                      <p className="text-sm font-medium">Camila Rojas</p>
                      <p className="text-xs text-ink-mute">Terapia individual · 10:00 h</p>
                    </div>
                    <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-sage-700">Confirmada</span>
                  </div>
                  <div className="flex items-center justify-between rounded-2xl bg-sand-50 px-4 py-3">
                    <div>
                      <p className="text-sm font-medium">Matías Fuentes</p>
                      <p className="text-xs text-ink-mute">Primera consulta · 11:00 h</p>
                    </div>
                    <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-ink-soft">Recordatorio enviado</span>
                  </div>
                </div>
              </div>
              <div className="card absolute -bottom-7 -left-4 z-20 flex items-center gap-3 px-4 py-3 sm:-left-10">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sage-100 text-sage-700">
                  <CalendarCheck className="h-4.5 w-4.5" />
                </span>
                <div>
                  <p className="text-xs font-medium">Google Calendar</p>
                  <p className="text-xs text-ink-mute">Sincronizado hace 2 min</p>
                </div>
              </div>
              <div className="pointer-events-none absolute -right-8 -top-6 -z-0 h-40 w-40 rounded-full border border-sage-300/60" aria-hidden />
            </div>
          </div>
        </section>

        {/* Franja de confianza */}
        <section className="border-y border-ink/[0.06] bg-white/60">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-10 gap-y-3 px-5 py-5 text-sm text-ink-soft">
            <span className="inline-flex items-center gap-2"><Globe className="h-4 w-4 text-sage-600" /> Hecho para consultas en Chile</span>
            <span className="inline-flex items-center gap-2"><Clock className="h-4 w-4 text-sage-600" /> Horarios en zona America/Santiago</span>
            <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-sage-600" /> Datos protegidos y confidenciales</span>
            <span className="inline-flex items-center gap-2"><CreditCard className="h-4 w-4 text-sage-600" /> Montos en CLP</span>
          </div>
        </section>

        {/* Cómo funciona */}
        <section id="como-funciona" className="mx-auto max-w-6xl px-5 py-20">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-widest text-sage-600">Así de simple</p>
            <h2 className="mt-3 text-4xl text-ink sm:text-5xl">Tres pasos y tu agenda empieza a trabajar.</h2>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {[
              {
                n: '01',
                title: 'Arma tu perfil',
                text: 'Tu especialidad, cómo trabajas y tus servicios con duración y valor referencial. En minutos tienes tu página lista.',
                icon: Sparkles,
              },
              {
                n: '02',
                title: 'Define tus horas',
                text: 'Elige tus días y ventanas de atención. Conecta Google Calendar para que los eventos externos también bloqueen cupos.',
                icon: CalendarDays,
              },
              {
                n: '03',
                title: 'Recibe reservas',
                text: 'Tus pacientes eligen un cupo libre, completan sus datos y reciben confirmación y recordatorio por correo.',
                icon: CalendarCheck,
              },
            ].map((step) => (
              <div key={step.n} className="card p-7">
                <div className="flex items-center justify-between">
                  <span className="font-display text-3xl text-sage-300">{step.n}</span>
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sage-50 text-sage-700">
                    <step.icon className="h-5 w-5" />
                  </span>
                </div>
                <h3 className="mt-6 text-2xl">{step.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-ink-soft">{step.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Funciones */}
        <section id="funciones" className="bg-sage-900 py-20 text-sage-50">
          <div className="mx-auto max-w-6xl px-5">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold uppercase tracking-widest text-sage-300">Todo lo que necesitas</p>
              <h2 className="mt-3 text-4xl text-white sm:text-5xl">Menos ida y vuelta por WhatsApp. Más tiempo para lo importante.</h2>
            </div>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  title: 'Página pública de reservas',
                  text: 'Un enlace propio (agendapsi.cl/tu-nombre) con tu perfil, servicios y cupos disponibles.',
                  icon: Globe,
                },
                {
                  title: 'Agenda y citas claras',
                  text: 'Ve tus próximas sesiones, cancela, marca asistencia y bloquea horas por vacaciones o trámites.',
                  icon: CalendarDays,
                },
                {
                  title: 'Google Calendar',
                  text: 'Sincroniza tus reservas y evita choques con eventos que ya tienes en tu calendario.',
                  icon: CalendarCheck,
                },
                {
                  title: 'Correos automáticos',
                  text: 'Confirmación al reservar, aviso para ti y recordatorio 24 horas antes para tu paciente.',
                  icon: Mail,
                },
                {
                  title: 'Cancelación en línea',
                  text: 'Tu paciente puede cancelar desde su correo hasta 24 horas antes, sin escribirte.',
                  icon: Clock,
                },
                {
                  title: 'Cobro simple por transferencia',
                  text: 'Tú cobras tus sesiones directo. La suscripción de AgendaPsi se paga por transferencia y la activamos manualmente.',
                  icon: CreditCard,
                },
              ].map((f) => (
                <div key={f.title} className="rounded-3xl border border-white/10 bg-white/[0.04] p-6">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 text-sage-100">
                    <f.icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-5 text-xl text-white">{f.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-sage-100/80">{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Precios */}
        <section id="precios" className="mx-auto max-w-6xl px-5 py-20">
          <div className="grid items-center gap-12 lg:grid-cols-[1fr_0.9fr]">
            <div>
              <p className="text-sm font-semibold uppercase tracking-widest text-sage-600">Precio transparente</p>
              <h2 className="mt-3 text-4xl text-ink sm:text-5xl">Un plan simple, sin comisiones.</h2>
              <p className="mt-5 max-w-lg text-lg leading-relaxed text-ink-soft">
                Empieza con {TRIAL_DAYS} días de prueba completos. Cuando termines, activas tu suscripción con una
                transferencia y nosotros confirmamos tu cuenta en menos de 24 horas hábiles.
              </p>
              <ul className="mt-7 space-y-3 text-sm text-ink-soft">
                {[
                  'Página pública de reservas con tu enlace propio',
                  'Citas ilimitadas y servicios ilimitados',
                  'Sincronización con Google Calendar',
                  'Confirmaciones y recordatorios por correo',
                  'Panel de administración y reportes de pago',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-sage-600" /> {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="card relative overflow-hidden p-8">
              <div className="absolute right-0 top-0 h-32 w-32 rounded-bl-full bg-sand-100" aria-hidden />
              <div className="relative">
                <Badge tone="sage">14 días gratis</Badge>
                <div className="mt-6 flex items-end gap-2">
                  <span className="font-display text-5xl text-ink">{formatCLP(SUBSCRIPTION_PRICE_CLP)}</span>
                  <span className="pb-2 text-sm text-ink-mute">CLP / mes</span>
                </div>
                <p className="mt-2 text-sm text-ink-soft">Por psicólogo. Cancela cuando quieras.</p>
                <Link
                  to="/register"
                  className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-full bg-sage-700 px-5 py-3.5 text-base font-medium text-white transition hover:bg-sage-800"
                >
                  Empezar gratis <ArrowRight className="h-4 w-4" />
                </Link>
                <p className="mt-4 text-center text-xs text-ink-mute">
                  Pagas tus sesiones directo a tu paciente. AgendaPsi no intermedia pagos de sesiones.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink/[0.06] bg-white/60">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 text-sm text-ink-mute sm:flex-row">
          <Logo className="scale-90" />
          <p>© {new Date().getFullYear()} AgendaPsi. Agenda online para profesionales de la psicología.</p>
          <div className="flex gap-5">
            <Link to="/legal/terminos" className="hover:text-ink">Términos</Link>
            <Link to="/legal/privacidad" className="hover:text-ink">Privacidad</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

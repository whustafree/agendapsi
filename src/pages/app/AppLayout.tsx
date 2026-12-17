import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Briefcase,
  CalendarDays,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Home,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { Avatar, cx, Logo } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { subscriptionState, trialDaysLeft } from '../../domain/subscription';
import { subscriptionLabel, subscriptionTone } from '../../lib/labels';
import { Badge } from '../../components/ui';

const NAV = [
  { to: '/app', label: 'Resumen', icon: Home, end: true },
  { to: '/app/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/app/servicios', label: 'Servicios', icon: Briefcase },
  { to: '/app/horarios', label: 'Horarios', icon: Clock },
  { to: '/app/calendario', label: 'Calendario', icon: RefreshCw },
  { to: '/app/suscripcion', label: 'Suscripción', icon: CreditCard },
];

export default function AppLayout() {
  const { profile, signOut } = useApp();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  if (!profile) return null;
  const state = subscriptionState(profile, new Date());
  const daysLeft = trialDaysLeft(profile, new Date());
  const publicPath = `/${profile.slug}`;
  const publicUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}${publicPath}`;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate('/login', { replace: true });
  }

  const navLinks = (
    <nav className="flex flex-col gap-1" aria-label="Navegación principal">
      {NAV.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            cx(
              'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition',
              isActive ? 'bg-sage-50 text-sage-800' : 'text-ink-soft hover:bg-ink/[0.04] hover:text-ink',
            )
          }
        >
          <item.icon className="h-4 w-4" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-mist">
      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-ink/[0.06] bg-white lg:flex">
        <div className="px-5 py-5">
          <Link to="/"><Logo /></Link>
        </div>
        <div className="flex-1 px-3 py-2">{navLinks}</div>
        <div className="border-t border-ink/[0.06] p-4">
          <a
            href={publicPath}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-xl bg-mist px-3 py-2.5 text-xs font-medium text-ink-soft hover:text-ink"
          >
            <span className="truncate">agendapsi.cl{publicPath}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </a>
          <div className="mt-4 flex items-center gap-3">
            <Avatar name={profile.fullName} src={profile.photoUrl} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{profile.fullName}</p>
              <p className="truncate text-xs text-ink-mute">{profile.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full px-3 py-2 text-xs font-medium text-ink-soft hover:bg-ink/[0.05]"
          >
            <LogOut className="h-3.5 w-3.5" /> Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Topbar mobile */}
      <header className="sticky top-0 z-30 border-b border-ink/[0.06] bg-white/95 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between px-5 py-3">
          <Link to="/"><Logo /></Link>
          <button type="button" onClick={() => void handleSignOut()} className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-soft">
            <LogOut className="h-3.5 w-3.5" /> Salir
          </button>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2" aria-label="Navegación principal móvil">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cx(
                  'whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium',
                  isActive ? 'bg-sage-100 text-sage-800' : 'text-ink-soft',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <div className="lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          {/* Estado de prueba / suscripción */}
          {state === 'trial' && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sage-200 bg-sage-50 px-4 py-3 text-sm">
              <span className="flex items-center gap-2 text-sage-900">
                <Badge tone="sage">{subscriptionLabel(state)}</Badge>
                {daysLeft === 1 ? 'Te queda 1 día de prueba.' : `Te quedan ${daysLeft} días de prueba.`}
              </span>
              <Link to="/app/suscripcion" className="text-xs font-semibold text-sage-800 hover:underline">
                Ver suscripción
              </Link>
            </div>
          )}
          {state !== 'trial' && state !== 'active' && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <span className="flex items-center gap-2">
                <Badge tone={subscriptionTone(state)}>{subscriptionLabel(state)}</Badge>
                Tu página pública no está aceptando reservas nuevas.
              </span>
              <Link to="/app/suscripcion" className="text-xs font-semibold underline">
                Revisar suscripción
              </Link>
            </div>
          )}

          <Outlet />

          <footer className="mt-12 flex flex-wrap items-center justify-between gap-2 border-t border-ink/[0.06] pt-5 text-xs text-ink-mute">
            <span>AgendaPsi · Panel del profesional</span>
            <span className="flex items-center gap-3">
              <button type="button" onClick={() => void handleCopy()} className="inline-flex items-center gap-1 hover:text-ink">
                <Copy className="h-3 w-3" /> {copied ? 'Enlace copiado' : 'Copiar enlace público'}
              </button>
              <Link to="/legal/terminos" className="hover:text-ink">Términos</Link>
              <Link to="/legal/privacidad" className="hover:text-ink">Privacidad</Link>
            </span>
          </footer>
        </div>
      </div>
    </div>
  );
}

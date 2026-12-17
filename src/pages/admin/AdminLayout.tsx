import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { CreditCard, LogOut, Settings, Users } from 'lucide-react';
import { Avatar, cx, Logo } from '../../components/ui';
import { useApp } from '../../context/AppContext';

const NAV = [
  { to: '/admin', label: 'Psicólogos', icon: Users, end: true },
  { to: '/admin/pagos', label: 'Pagos', icon: CreditCard, end: false },
  { to: '/admin/ajustes', label: 'Ajustes', icon: Settings, end: false },
];

export default function AdminLayout() {
  const { profile, signOut } = useApp();
  const navigate = useNavigate();
  if (!profile) return null;

  async function handleSignOut() {
    await signOut();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-mist">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-ink/[0.06] bg-white lg:flex">
        <div className="px-5 py-5">
          <Link to="/admin"><Logo /></Link>
          <p className="mt-2 text-xs font-medium uppercase tracking-wider text-ink-mute">Administración</p>
        </div>
        <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Navegación de administración">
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
              <item.icon className="h-4 w-4" /> {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-ink/[0.06] p-4">
          <div className="flex items-center gap-3">
            <Avatar name={profile.fullName} size="sm" />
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

      <header className="sticky top-0 z-30 border-b border-ink/[0.06] bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center justify-between">
          <Link to="/admin"><Logo /></Link>
          <button type="button" onClick={() => void handleSignOut()} className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-soft">
            <LogOut className="h-3.5 w-3.5" /> Salir
          </button>
        </div>
        <nav className="mt-2 flex gap-2 overflow-x-auto" aria-label="Navegación de administración móvil">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cx('whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium', isActive ? 'bg-sage-100 text-sage-800' : 'text-ink-soft')
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <div className="lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <div className="mb-6">
            <p className="text-sm text-ink-mute">Panel interno</p>
            <h1 className="mt-1 text-3xl text-ink sm:text-4xl">Administración</h1>
            <p className="mt-2 text-sm text-ink-soft">Gestiona psicólogos, suscripciones por transferencia y datos de pago.</p>
          </div>
          <Outlet />
        </div>
      </div>
    </div>
  );
}

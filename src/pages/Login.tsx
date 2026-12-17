import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, LockKeyhole } from 'lucide-react';
import { Alert, Button, Field, Input, Logo } from '../components/ui';
import { useApp } from '../context/AppContext';
import { isDemoMode } from '../data';

export default function Login() {
  const { signIn, session, loading } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const demo = isDemoMode();

  if (!loading && session) {
    return <Navigate to={session.role === 'admin' ? '/admin' : '/app'} replace />;
  }

  async function doLogin(mail: string, pass: string) {
    setError('');
    setBusy(true);
    try {
      const { session: s, profile } = await signIn(mail, pass);
      if (s.role === 'admin') navigate('/admin', { replace: true });
      else if (profile && !profile.onboarded) navigate('/onboarding', { replace: true });
      else navigate('/app', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo iniciar sesión.');
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void doLogin(email, password);
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[0.9fr_1.1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-sage-900 p-10 text-sage-50 lg:flex">
        <div className="pointer-events-none absolute -right-20 top-20 h-72 w-72 rounded-full bg-sage-700/60 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -left-16 bottom-10 h-64 w-64 rounded-full bg-sage-800/80 blur-3xl" aria-hidden />
        <Link to="/" className="relative inline-flex items-center gap-2 text-sm text-sage-100/80 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Volver al inicio
        </Link>
        <div className="relative max-w-md">
          <p className="font-display text-4xl leading-snug text-white">
            “Un espacio cuidado para acompañar también empieza por una agenda tranquila.”
          </p>
          <p className="mt-6 text-sm text-sage-200/80">AgendaPsi · Agenda online para psicólogos</p>
        </div>
        <div className="relative flex items-center gap-2 text-sm text-sage-200/80">
          <LockKeyhole className="h-4 w-4" /> Tus datos y los de tus pacientes se mantienen privados.
        </div>
      </aside>

      <main className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-md">
          <div className="mb-10 flex items-center justify-between lg:hidden">
            <Logo />
            <Link to="/" className="text-sm text-ink-mute hover:text-ink">Inicio</Link>
          </div>
          <div className="hidden lg:block">
            <Logo />
          </div>
          <h1 className="mt-10 text-4xl text-ink">Ingresa a tu agenda</h1>
          <p className="mt-2 text-ink-soft">Gestiona tus horas, citas y suscripción.</p>

          <form onSubmit={onSubmit} className="mt-8 space-y-5">
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Correo electrónico" htmlFor="login-email">
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.cl"
              />
            </Field>
            <Field label="Contraseña" htmlFor="login-password">
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </Field>
            <Button type="submit" loading={busy} className="w-full" size="lg">
              Ingresar
            </Button>
          </form>

          {demo && (
            <div className="mt-8 rounded-2xl border border-dashed border-sage-300 bg-sage-50/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-sage-700">Modo demostración</p>
              <p className="mt-1 text-xs text-ink-soft">Prueba la app con datos de ejemplo, sin configurar Supabase.</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Button variant="secondary" size="sm" className="flex-1" loading={busy} onClick={() => void doLogin('ana@agendapsi.cl', 'demo1234')}>
                  Entrar como psicóloga
                </Button>
                <Button variant="outline" size="sm" className="flex-1" loading={busy} onClick={() => void doLogin('admin@agendapsi.cl', 'admin1234')}>
                  Entrar como admin
                </Button>
              </div>
            </div>
          )}

          <p className="mt-8 text-center text-sm text-ink-soft">
            ¿Aún no tienes cuenta?{' '}
            <Link to="/register" className="font-medium text-sage-700 hover:underline">
              Crea tu agenda gratis
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

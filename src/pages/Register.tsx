import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import { Alert, Button, Field, Input, Logo } from '../components/ui';
import { useApp } from '../context/AppContext';

export default function Register() {
  const { signUp, session, loading } = useApp();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && session) {
    return <Navigate to={session.role === 'admin' ? '/admin' : '/app'} replace />;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signUp({ email, password, fullName });
      navigate('/onboarding', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la cuenta.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
      <main className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-md">
          <div className="mb-10 flex items-center justify-between">
            <Logo />
            <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-ink-mute hover:text-ink">
              <ArrowLeft className="h-4 w-4" /> Inicio
            </Link>
          </div>
          <h1 className="text-4xl text-ink">Crea tu agenda</h1>
          <p className="mt-2 text-ink-soft">14 días gratis, sin tarjeta. Después decides.</p>

          <form onSubmit={onSubmit} className="mt-8 space-y-5">
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Nombre completo" htmlFor="register-name" hint="Aparecerá en tu página pública.">
              <Input
                id="register-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Dra. Ana Pérez"
              />
            </Field>
            <Field label="Correo electrónico" htmlFor="register-email">
              <Input
                id="register-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.cl"
              />
            </Field>
            <Field label="Contraseña" htmlFor="register-password" hint="Mínimo 8 caracteres.">
              <Input
                id="register-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </Field>
            <Button type="submit" loading={busy} className="w-full" size="lg">
              Crear cuenta
            </Button>
            <p className="text-center text-xs text-ink-mute">
              Al crear tu cuenta aceptas los{' '}
              <Link to="/legal/terminos" className="underline hover:text-ink">Términos</Link> y la{' '}
              <Link to="/legal/privacidad" className="underline hover:text-ink">Política de Privacidad</Link>.
            </p>
          </form>

          <p className="mt-8 text-center text-sm text-ink-soft">
            ¿Ya tienes cuenta?{' '}
            <Link to="/login" className="font-medium text-sage-700 hover:underline">
              Ingresa aquí
            </Link>
          </p>
        </div>
      </main>

      <aside className="relative hidden flex-col justify-between overflow-hidden bg-sand-100 p-10 lg:flex">
        <div className="pointer-events-none absolute -right-16 -top-10 h-64 w-64 rounded-full bg-sage-200/60 blur-3xl" aria-hidden />
        <div className="relative">
          <p className="text-sm font-semibold uppercase tracking-widest text-sage-700">Lo que tendrás listo hoy</p>
          <h2 className="mt-4 max-w-md text-4xl leading-tight text-ink">Una agenda que te devuelve tiempo.</h2>
          <ul className="mt-8 space-y-4 text-sm text-ink-soft">
            {[
              'Tu página pública de reservas con enlace propio',
              'Servicios con duración y precio referencial',
              'Cupos calculados automáticamente según tu disponibilidad',
              'Confirmación y recordatorio por correo para tus pacientes',
              'Conexión opcional con Google Calendar',
            ].map((item) => (
              <li key={item} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sage-700 text-white">
                  <Check className="h-3 w-3" />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-ink-mute">
          Las sesiones las pagas tú directamente a tu paciente. AgendaPsi solo pone la tecnología.
        </p>
      </aside>
    </div>
  );
}

import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { PageLoader } from './components/ui';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import Onboarding from './pages/Onboarding';
import Legal from './pages/Legal';
import PublicBooking from './pages/PublicBooking';
import CancelAppointment from './pages/CancelAppointment';

function ProtectedRoute({
  role,
  requireOnboarded,
  children,
}: {
  role?: 'psychologist' | 'admin';
  requireOnboarded?: boolean;
  children: ReactNode;
}) {
  const { session, profile, loading } = useApp();
  if (loading) return <PageLoader />;
  if (!session) return <Navigate to="/login" replace />;
  if (role && session.role !== role) return <Navigate to={session.role === 'admin' ? '/admin' : '/app'} replace />;
  if (requireOnboarded && session.role === 'psychologist') {
    if (!profile) return <PageLoader />;
    if (!profile.onboarded) return <Navigate to="/onboarding" replace />;
  }
  return <>{children}</>;
}

function DashboardPlaceholder() {
  const { profile, signOut } = useApp();
  const names = (profile?.fullName ?? '').split(' ').slice(0, 2).join(' ');
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-4xl">Hola, {names}</h1>
      <p className="text-ink-soft">Tu panel estará disponible en la próxima etapa.</p>
      <button type="button" onClick={() => void signOut()} className="text-sm text-sage-700 underline">Cerrar sesión</button>
    </div>
  );
}

function AdminPlaceholder() {
  const { signOut } = useApp();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-4xl">Administración</h1>
      <p className="text-ink-soft">Panel de suscripciones de AgendaPsi.</p>
      <button type="button" onClick={() => void signOut()} className="text-sm text-sage-700 underline">Cerrar sesión</button>
    </div>
  );
}

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <p className="font-display text-6xl text-sage-300">404</p>
      <h1 className="text-3xl">No encontramos esta página</h1>
      <Link to="/" className="text-sm font-medium text-sage-700 hover:underline">Volver al inicio</Link>
    </div>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/legal/:doc" element={<Legal />} />
      <Route
        path="/onboarding"
        element={
          <ProtectedRoute>
            <Onboarding />
          </ProtectedRoute>
        }
      />
      <Route
        path="/app"
        element={
          <ProtectedRoute role="psychologist" requireOnboarded>
            <DashboardPlaceholder />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute role="admin">
            <AdminPlaceholder />
          </ProtectedRoute>
        }
      />
      <Route path="/cancelar/:token" element={<CancelAppointment />} />
      <Route path="/:slug" element={<PublicBooking />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  );
}

import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from '../context/AppContext';
import { AppRoutes } from '../App';
import { createDemoSource } from '../data/demo';
import type { DataSource } from '../data/types';

function makeSource(): DataSource {
  return createDemoSource({ storageKey: `agendapsi-auth-test-${crypto.randomUUID()}` });
}

function renderAt(path: string, source: DataSource) {
  return render(
    <AppProvider source={source}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProvider>,
  );
}

describe('landing', () => {
  it('muestra la propuesta, el precio y los CTA', async () => {
    renderAt('/', makeSource());
    expect(await screen.findByRole('heading', { name: /tu agenda llena/i })).toBeInTheDocument();
    expect(screen.getAllByText(/\$9\.900/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /crear mi agenda|empezar gratis|probar 14 días/i }).length).toBeGreaterThan(0);
  });
});

describe('login', () => {
  it('ingresa como psicóloga y redirige al panel', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    renderAt('/login', source);
    await user.type(await screen.findByLabelText(/correo/i), 'ana@agendapsi.cl');
    await user.type(screen.getByLabelText(/contraseña/i), 'demo1234');
    await user.click(screen.getByRole('button', { name: /ingresar/i }));

    await waitFor(() => expect(screen.getByText(/hola, dra\. ana/i)).toBeInTheDocument());
    const session = await source.auth.getSession();
    expect(session?.email).toBe('ana@agendapsi.cl');
  });

  it('ingresa como admin y redirige al panel de administración', async () => {
    const user = userEvent.setup();
    renderAt('/login', makeSource());
    await user.type(await screen.findByLabelText(/correo/i), 'admin@agendapsi.cl');
    await user.type(screen.getByLabelText(/contraseña/i), 'admin1234');
    await user.click(screen.getByRole('button', { name: /ingresar/i }));
    await waitFor(() => expect(screen.getByRole('heading', { name: /administración/i })).toBeInTheDocument());
  });

  it('muestra error con credenciales inválidas', async () => {
    const user = userEvent.setup();
    renderAt('/login', makeSource());
    await user.type(await screen.findByLabelText(/correo/i), 'ana@agendapsi.cl');
    await user.type(screen.getByLabelText(/contraseña/i), 'mala-clave');
    await user.click(screen.getByRole('button', { name: /ingresar/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/correo o contraseña/i);
  });
});

describe('registro y onboarding', () => {
  it('registra una cuenta nueva y completa el onboarding en 3 pasos', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    renderAt('/register', source);

    await user.type(await screen.findByLabelText(/nombre completo/i), 'Dr. Juan Soto');
    await user.type(screen.getByLabelText(/correo/i), 'juan@example.com');
    await user.type(screen.getByLabelText(/contraseña/i), 'secreta123');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));

    await waitFor(() => expect(screen.getByRole('heading', { name: /perfil profesional/i })).toBeInTheDocument());

    const slugInput = screen.getByLabelText(/enlace público/i);
    expect(slugInput).toHaveValue('dr-juan-soto');
    await user.clear(slugInput);
    await user.type(slugInput, 'Dr. Juan Soto');
    await user.type(screen.getByLabelText(/especialidad/i), 'Psicólogo clínico');
    await user.type(screen.getByLabelText(/ciudad/i), 'Rancagua');
    await user.type(screen.getByLabelText(/sobre ti/i), 'Acompaño procesos de ansiedad y estrés.');
    await user.click(screen.getByRole('button', { name: /continuar/i }));

    await waitFor(() => expect(screen.getByRole('heading', { name: /servicios/i })).toBeInTheDocument());
    const serviceName = screen.getByLabelText(/nombre del servicio/i);
    await user.clear(serviceName);
    await user.type(serviceName, 'Terapia individual');
    await user.click(screen.getByRole('button', { name: /continuar/i }));

    await waitFor(() => expect(screen.getByRole('heading', { name: /disponibilidad/i })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /crear mi agenda/i }));

    await waitFor(() => expect(screen.getByText(/hola, dr\. juan/i)).toBeInTheDocument());

    const session = await source.auth.getSession();
    const profile = await source.getProfile(session!.userId);
    expect(profile?.slug).toBe('dr-juan-soto');
    expect(profile?.onboarded).toBe(true);
    expect(profile?.specialty).toBe('Psicólogo clínico');
    const services = await source.listServices(profile!.id);
    expect(services).toHaveLength(1);
    expect(services[0].name).toBe('Terapia individual');
    const availability = await source.listAvailability(profile!.id);
    expect(availability.length).toBeGreaterThan(0);
  });

  it('no publica el perfil como onboarded si falla la creación de servicios', async () => {
    const user = userEvent.setup();
    const base = makeSource();
    const failing = new Proxy(base, {
      get(target, prop, receiver) {
        if (prop === 'createService') {
          return async () => {
            throw new Error('Fallo simulado al crear servicio');
          };
        }
        const value = Reflect.get(target, prop, receiver);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    }) as DataSource;
    renderAt('/register', failing);

    await user.type(await screen.findByLabelText(/nombre completo/i), 'Dra. Falla Prueba');
    await user.type(screen.getByLabelText(/correo/i), 'falla@example.com');
    await user.type(screen.getByLabelText(/contraseña/i), 'secreta123');
    await user.click(screen.getByRole('button', { name: /crear cuenta/i }));
    await waitFor(() => expect(screen.getByRole('heading', { name: /perfil profesional/i })).toBeInTheDocument());
    await user.type(screen.getByLabelText(/especialidad/i), 'Psicóloga');
    await user.click(screen.getByRole('button', { name: /continuar/i }));
    await waitFor(() => expect(screen.getByRole('heading', { name: /^servicios$/i })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /continuar/i }));
    await waitFor(() => expect(screen.getByRole('heading', { name: /disponibilidad/i })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /crear mi agenda/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/fallo simulado/i);
    const session = await base.auth.getSession();
    const profile = await base.getProfile(session!.userId);
    expect(profile?.onboarded).toBe(false);
  });

  it('rechaza un slug reservado durante el onboarding', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    await source.auth.signUp({ email: 'test@example.com', password: 'secreta123', fullName: 'Test User' });
    renderAt('/onboarding', source);

    const slugInput = await screen.findByLabelText(/enlace público/i);
    await user.clear(slugInput);
    await user.type(slugInput, 'admin');
    await user.type(screen.getByLabelText(/especialidad/i), 'Psicólogo');
    await user.click(screen.getByRole('button', { name: /continuar/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/enlace público/i);
    expect(screen.getByRole('heading', { name: /perfil profesional/i })).toBeInTheDocument();
  });
});

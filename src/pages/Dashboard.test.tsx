import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from '../context/AppContext';
import { AppRoutes } from '../App';
import { createDemoSource } from '../data/demo';
import type { DataSource } from '../data/types';
import { formatCLP } from '../lib/format';

function makeSource(): DataSource {
  return createDemoSource({ storageKey: `agendapsi-dashboard-test-${crypto.randomUUID()}` });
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

describe('panel: servicios', () => {
  it('crea, edita y elimina un servicio validando el formulario', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    await source.auth.signIn('ana@agendapsi.cl', 'demo1234');
    renderAt('/app/servicios', source);

    expect(await screen.findByRole('heading', { name: /^servicios$/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /nuevo servicio/i }));

    // Validación: nombre vacío
    await user.click(screen.getByRole('button', { name: /guardar servicio/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/nombre/i);

    await user.type(screen.getByLabelText(/nombre del servicio/i), 'Terapia familiar');
    const duration = screen.getByLabelText(/duración/i);
    await user.clear(duration);
    await user.type(duration, '60');
    const price = screen.getByLabelText(/precio referencial/i);
    await user.clear(price);
    await user.type(price, '48000');
    await user.click(screen.getByRole('button', { name: /guardar servicio/i }));

    expect(await screen.findByText('Terapia familiar')).toBeInTheDocument();
    expect(screen.getByText(formatCLP(48000))).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /editar terapia familiar/i }));
    const price2 = screen.getByLabelText(/precio referencial/i);
    await user.clear(price2);
    await user.type(price2, '50000');
    await user.click(screen.getByRole('button', { name: /guardar servicio/i }));
    await waitFor(() => expect(screen.getByText(formatCLP(50000))).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: /eliminar terapia familiar/i }));
    await user.click(screen.getByRole('button', { name: /^eliminar$/i }));
    await waitFor(() => expect(screen.queryByText('Terapia familiar')).not.toBeInTheDocument());
  });

  it('muestra modo solo lectura y oculta el alta cuando la cuenta está suspendida', async () => {
    const source = makeSource();
    const profile = (await source.getProfileBySlug('dra-ana-perez'))!;
    await source.auth.signIn('admin@agendapsi.cl', 'admin1234');
    await source.adminSetStatus(profile.id, 'suspended');
    await source.auth.signOut();
    await source.auth.signIn('ana@agendapsi.cl', 'demo1234');
    renderAt('/app/servicios', source);

    expect(await screen.findByRole('heading', { name: /^servicios$/i })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/solo lectura/i);
    expect(screen.queryByRole('button', { name: /nuevo servicio/i })).not.toBeInTheDocument();
  });
});

describe('panel: agenda', () => {
  it('muestra las citas y permite cancelar una cita confirmada', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    await source.auth.signIn('ana@agendapsi.cl', 'demo1234');
    renderAt('/app/agenda', source);

    expect(await screen.findByRole('heading', { name: /^agenda$/i })).toBeInTheDocument();
    expect(await screen.findByText(/camila rojas/i)).toBeInTheDocument();
    expect(screen.getByText(/matías fuentes/i)).toBeInTheDocument();

    const cancelButtons = screen.getAllByRole('button', { name: /cancelar cita/i });
    await user.click(cancelButtons[0]);

    await waitFor(async () => {
      const profile = (await source.getProfileBySlug('dra-ana-perez'))!;
      const appts = await source.listAppointments(profile.id);
      const cancelled = appts.filter((a) => a.status === 'cancelled');
      expect(cancelled.length).toBeGreaterThanOrEqual(1);
    });
    expect(await screen.findByText('Cancelada')).toBeInTheDocument();
  });

  it('en modo solo lectura oculta bloqueo y reprogramación pero permite gestionar citas existentes', async () => {
    const source = makeSource();
    const profile = (await source.getProfileBySlug('dra-ana-perez'))!;
    await source.auth.signIn('admin@agendapsi.cl', 'admin1234');
    await source.adminSetStatus(profile.id, 'suspended');
    await source.auth.signOut();
    await source.auth.signIn('ana@agendapsi.cl', 'demo1234');
    renderAt('/app/agenda', source);

    await screen.findByRole('heading', { name: /^agenda$/i });
    expect(await screen.findByText(/camila rojas/i)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/solo lectura/i);
    expect(screen.queryByRole('button', { name: /bloquear horario/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reprogramar/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /cancelar cita/i }).length).toBeGreaterThan(0);
  });

  it('permite bloquear un horario y lo muestra en la lista', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    await source.auth.signIn('ana@agendapsi.cl', 'demo1234');
    renderAt('/app/agenda', source);

    await screen.findByRole('heading', { name: /^agenda$/i });
    await user.click(screen.getByRole('button', { name: /bloquear horario/i }));
    const start = screen.getByLabelText(/inicio/i);
    const end = screen.getByLabelText(/fin/i);
    await user.clear(start);
    await user.type(start, '2026-12-28T10:00');
    await user.clear(end);
    await user.type(end, '2026-12-28T12:00');
    await user.type(screen.getByLabelText(/motivo/i), 'Vacaciones');
    await user.click(screen.getByRole('button', { name: /guardar bloqueo/i }));

    expect(await screen.findByText('Vacaciones')).toBeInTheDocument();
    const profile = (await source.getProfileBySlug('dra-ana-perez'))!;
    const timeOff = await source.listTimeOff(profile.id);
    expect(timeOff.some((t) => t.reason === 'Vacaciones')).toBe(true);
  });
});

describe('panel: suscripción', () => {
  it('muestra los días de prueba restantes y envía el aviso de transferencia', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    await source.auth.signIn('ana@agendapsi.cl', 'demo1234');
    renderAt('/app/suscripcion', source);

    expect(await screen.findByRole('heading', { name: /^suscripción$/i })).toBeInTheDocument();
    expect(screen.getAllByText(/te quedan 10 días/i).length).toBeGreaterThan(0);
    expect(await screen.findByText(/banco de chile/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /ya transferí/i }));
    await user.type(screen.getByLabelText(/nota para el equipo/i), 'Transferí desde Banco Estado');
    await user.click(screen.getByRole('button', { name: /enviar aviso/i }));

    expect(await screen.findByText(/recibimos tu aviso/i)).toBeInTheDocument();
    const profile = (await source.getProfileBySlug('dra-ana-perez'))!;
    // getProfileBySlug es público; verificamos con la sesión de Ana
    const session = await source.auth.getSession();
    const own = await source.getProfile(session!.userId);
    expect(own?.transferNote).toContain('Banco Estado');
    expect(profile.id).toBe(own?.id);
  });
});

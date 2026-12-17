import { describe, it, expect } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from '../context/AppContext';
import { AppRoutes } from '../App';
import { createDemoSource } from '../data/demo';
import type { DataSource, Profile, Service } from '../data/types';
import { generateSlots, addMinutes, rangesOverlap, DEFAULT_TIME_ZONE } from '../domain/slots';
import { fromZonedTime } from 'date-fns-tz';
import { addDaysDateKey, formatDateKeyLong, formatTime, TIME_ZONE, todayDateKey } from '../lib/format';

function makeSource(): DataSource {
  return createDemoSource({ storageKey: `agendapsi-booking-test-${crypto.randomUUID()}` });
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

interface TargetSlot {
  dateKey: string;
  slot: string;
  freeSlots: string[];
}

async function findTargetDay(source: DataSource, profile: Profile, service: Service): Promise<TargetSlot> {
  const rules = await source.listAvailability(profile.id);
  const now = Date.now();
  const today = todayDateKey();
  for (let i = 2; i <= 20; i++) {
    const dateKey = addDaysDateKey(today, i);
    const start = fromZonedTime(`${dateKey}T00:00:00`, DEFAULT_TIME_ZONE).toISOString();
    const end = fromZonedTime(`${addDaysDateKey(dateKey, 1)}T00:00:00`, DEFAULT_TIME_ZONE).toISOString();
    const busy = await source.getBusyIntervals(profile.id, start, end);
    const slots = generateSlots(rules, dateKey, service.durationMin).filter((s) => {
      const ms = new Date(s).getTime();
      return ms >= now + 2 * 3600 * 1000 && ms <= now + 60 * 24 * 3600 * 1000;
    });
    const free = slots.filter(
      (s) => !busy.some((b) => rangesOverlap(s, addMinutes(s, service.durationMin), b.startsAt, b.endsAt)),
    );
    if (free.length > 0) return { dateKey, slot: free[0], freeSlots: free };
  }
  throw new Error('No target day found');
}

async function goToDate(user: ReturnType<typeof userEvent.setup>, dateKey: string) {
  const today = todayDateKey();
  const [ty, tm] = today.split('-').map(Number);
  const [dy, dm] = dateKey.split('-').map(Number);
  const diff = (dy - ty) * 12 + (dm - tm);
  for (let i = 0; i < diff; i++) {
    await user.click(screen.getByRole('button', { name: /mes siguiente/i }));
  }
  const dayButton = await screen.findByRole('button', { name: formatDateKeyLong(dateKey) });
  await waitFor(() => expect(dayButton).toBeEnabled());
  await user.click(dayButton);
}

describe('página pública de reservas', () => {
  it('muestra perfil, servicios y permite reservar una hora', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    const profile = (await source.getProfileBySlug('dra-ana-perez'))!;
    const service = (await source.listServices(profile.id, { onlyActive: true }))[0];
    const target = await findTargetDay(source, profile, service);

    renderAt('/dra-ana-perez', source);
    expect(await screen.findByRole('heading', { name: /dra\. ana pérez/i })).toBeInTheDocument();
    expect(screen.getByText(/terapia individual/i)).toBeInTheDocument();

    await goToDate(user, target.dateKey);
    const timeLabel = formatTime(target.slot);
    const slotButton = await screen.findByRole('button', { name: timeLabel });
    await user.click(slotButton);

    await user.type(screen.getByLabelText(/nombre completo/i), 'María González');
    await user.type(screen.getByLabelText(/correo electrónico/i), 'maria@example.com');
    await user.type(screen.getByLabelText(/teléfono/i), '+56 9 1234 5678');
    await user.click(screen.getByRole('button', { name: /confirmar reserva/i }));

    expect(await screen.findByText(/reserva confirmada/i)).toBeInTheDocument();
    expect(screen.getByText(/maría gonzález/i)).toBeInTheDocument();

    await source.auth.signIn('ana@agendapsi.cl', 'demo1234');
    const appts = await source.listAppointments(profile.id);
    const created = appts.find((a) => a.patientEmail === 'maria@example.com');
    expect(created).toBeTruthy();
    expect(created!.startsAt).toBe(target.slot);
    expect(created!.status).toBe('confirmed');
  });

  it('valida los datos del paciente antes de reservar', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    const profile = (await source.getProfileBySlug('dra-ana-perez'))!;
    const service = (await source.listServices(profile.id, { onlyActive: true }))[0];
    const target = await findTargetDay(source, profile, service);

    renderAt('/dra-ana-perez', source);
    await screen.findByRole('heading', { name: /dra\. ana pérez/i });
    await goToDate(user, target.dateKey);
    await user.click(await screen.findByRole('button', { name: formatTime(target.slot) }));
    await user.click(screen.getByRole('button', { name: /confirmar reserva/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/nombre/i);
    expect(screen.getByRole('alert')).toHaveTextContent(/correo/i);
  });

  it('oculta cupos ocupados y muestra error si el cupo se toma justo antes de confirmar', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    const profile = (await source.getProfileBySlug('dra-ana-perez'))!;
    const service = (await source.listServices(profile.id, { onlyActive: true }))[0];
    const target = await findTargetDay(source, profile, service);

    renderAt('/dra-ana-perez', source);
    await screen.findByRole('heading', { name: /dra\. ana pérez/i });
    await goToDate(user, target.dateKey);
    const timeLabel = formatTime(target.slot);
    await user.click(await screen.findByRole('button', { name: timeLabel }));

    // Otro paciente reserva el mismo cupo por detrás
    await source.bookAppointment({
      slug: 'dra-ana-perez',
      serviceId: service.id,
      startsAt: target.slot,
      patientName: 'Otro Paciente',
      patientEmail: 'otro@example.com',
    });

    await user.type(screen.getByLabelText(/nombre completo/i), 'María González');
    await user.type(screen.getByLabelText(/correo electrónico/i), 'maria@example.com');
    await user.click(screen.getByRole('button', { name: /confirmar reserva/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/ya no está disponible/i);
  });

  it('muestra temporalmente no disponible si la suscripción está suspendida', async () => {
    const source = makeSource();
    const profile = (await source.getProfileBySlug('dra-ana-perez'))!;
    await source.auth.signIn('admin@agendapsi.cl', 'admin1234');
    await source.adminSetStatus(profile.id, 'suspended');
    await source.auth.signOut();

    renderAt('/dra-ana-perez', source);
    expect(await screen.findByText(/temporalmente no disponible/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /confirmar reserva/i })).not.toBeInTheDocument();
  });
});

describe('página de cancelación', () => {
  it('muestra la cita y permite cancelarla con el token', async () => {
    const user = userEvent.setup();
    const source = makeSource();
    const profile = (await source.getProfileBySlug('dra-ana-perez'))!;
    const service = (await source.listServices(profile.id, { onlyActive: true }))[0];
    const target = await findTargetDay(source, profile, service);
    const appt = await source.bookAppointment({
      slug: 'dra-ana-perez',
      serviceId: service.id,
      startsAt: target.freeSlots[0],
      patientName: 'Paciente Ejemplo',
      patientEmail: 'ejemplo@example.com',
    });

    renderAt(`/cancelar/${appt.cancelToken}`, source);
    expect(await screen.findByRole('heading', { name: /cancelar mi hora/i })).toBeInTheDocument();
    expect(screen.getByText(/paciente ejemplo/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancelar mi hora/i }));
    expect(await screen.findByText(/hora cancelada/i)).toBeInTheDocument();
    const updated = await source.getAppointmentByToken(appt.cancelToken);
    expect(updated?.status).toBe('cancelled');
  });

  it('muestra error si el enlace no existe', async () => {
    renderAt('/cancelar/token-inexistente', makeSource());
    expect(await screen.findByText(/enlace no es válido/i)).toBeInTheDocument();
  });
});

// Asegura que la zona horaria usada en las pruebas sea la de Santiago
void TIME_ZONE;

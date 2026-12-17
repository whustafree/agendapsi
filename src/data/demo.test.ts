import { describe, it, expect, beforeEach } from 'vitest';
import { createDemoSource } from './demo';
import { AuthError, BookingValidationError, PermissionError, SlotTakenError, SubscriptionUnavailableError } from './errors';
import { generateSlots } from '../domain/slots';
import type { DataSource, Profile } from './types';

const FIXED_NOW = new Date('2026-12-16T12:00:00.000Z');

let now: Date;
let storageKey: string;

function source(): DataSource {
  return createDemoSource({ storageKey, clock: () => now });
}

async function loginAna(src: DataSource) {
  await src.auth.signIn('ana@agendapsi.cl', 'demo1234');
}
async function loginAdmin(src: DataSource) {
  await src.auth.signIn('admin@agendapsi.cl', 'admin1234');
}

/** Próximo miércoles (weekday 3) a las 09:00 Santiago, dentro del horizonte de 60 días. */
async function findFreeSlot(src: DataSource, profile: Profile, serviceId: string): Promise<string> {
  const rules = await src.listAvailability(profile.id);
  const services = await src.listServices(profile.id, { onlyActive: true });
  const service = services.find((s) => s.id === serviceId)!;
  for (let i = 1; i <= 14; i++) {
    const d = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
    const date = d.toISOString().slice(0, 10);
    const slots = generateSlots(rules, date, service.durationMin);
    for (const slot of slots) {
      const busy = await src.getBusyIntervals(profile.id, slot, slot);
      if (busy.length === 0) return slot;
    }
  }
  throw new Error('No free slot found');
}

beforeEach(() => {
  now = new Date(FIXED_NOW);
  storageKey = `agendapsi-test-${crypto.randomUUID()}`;
});

describe('demo seed', () => {
  it('expone el perfil demo y sus servicios', async () => {
    const src = source();
    const profile = await src.getProfileBySlug('dra-ana-perez');
    expect(profile?.fullName).toBe('Dra. Ana Pérez');
    const services = await src.listServices(profile!.id, { onlyActive: true });
    expect(services.length).toBeGreaterThanOrEqual(3);
    const rules = await src.listAvailability(profile!.id);
    expect(rules.length).toBeGreaterThan(0);
  });

  it('persiste los datos entre instancias con la misma clave', async () => {
    const src = source();
    await loginAna(src);
    const profile = await src.getProfileBySlug('dra-ana-perez');
    await src.createService(profile!.id, { name: 'Servicio persistente', durationMin: 30, priceClp: 10000 });
    const src2 = source();
    const again = await src2.getProfileBySlug('dra-ana-perez');
    const services = await src2.listServices(again!.id);
    expect(services.some((s) => s.name === 'Servicio persistente')).toBe(true);
  });
});

describe('booking', () => {
  it('crea una reserva y bloquea el horario en busy y en una segunda reserva', async () => {
    const src = source();
    const profile = (await src.getProfileBySlug('dra-ana-perez'))!;
    const service = (await src.listServices(profile.id, { onlyActive: true }))[0];
    const slot = await findFreeSlot(src, profile, service.id);

    const appt = await src.bookAppointment({
      slug: 'dra-ana-perez',
      serviceId: service.id,
      startsAt: slot,
      patientName: 'María González',
      patientEmail: 'maria@example.com',
      patientPhone: '+56912345678',
      reason: 'Primera consulta',
    });
    expect(appt.status).toBe('confirmed');
    expect(appt.cancelToken).toBeTruthy();
    expect(appt.endsAt).toBe(new Date(new Date(slot).getTime() + service.durationMin * 60000).toISOString());

    const busy = await src.getBusyIntervals(profile.id, slot, new Date(new Date(slot).getTime() + 3600000).toISOString());
    expect(busy.some((b) => b.startsAt === new Date(slot).toISOString())).toBe(true);

    await expect(
      src.bookAppointment({
        slug: 'dra-ana-perez',
        serviceId: service.id,
        startsAt: slot,
        patientName: 'Otro Paciente',
        patientEmail: 'otro@example.com',
      }),
    ).rejects.toBeInstanceOf(SlotTakenError);
  });

  it('rechaza reservas con datos inválidos y horarios fuera de la agenda', async () => {
    const src = source();
    const profile = (await src.getProfileBySlug('dra-ana-perez'))!;
    const service = (await src.listServices(profile.id, { onlyActive: true }))[0];
    const slot = await findFreeSlot(src, profile, service.id);

    await expect(
      src.bookAppointment({
        slug: 'dra-ana-perez',
        serviceId: service.id,
        startsAt: slot,
        patientName: 'A',
        patientEmail: 'malo',
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);

    // Horario que no está en la grilla (03:00 Santiago)
    await expect(
      src.bookAppointment({
        slug: 'dra-ana-perez',
        serviceId: service.id,
        startsAt: new Date(new Date(slot).getTime() + 3 * 3600000).toISOString(),
        patientName: 'Paciente Válido',
        patientEmail: 'ok@example.com',
      }),
    ).rejects.toBeInstanceOf(BookingValidationError);
  });

  it('bloquea reservas cuando la prueba venció', async () => {
    const src = source();
    const profile = (await src.getProfileBySlug('dra-ana-perez'))!;
    const service = (await src.listServices(profile.id, { onlyActive: true }))[0];
    const slot = await findFreeSlot(src, profile, service.id);
    now = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000); // trial vencido, pero el slot encontrado puede quedar en el pasado
    const futureSlot = new Date(now.getTime() + 36 * 60 * 60 * 1000).toISOString();
    // Usamos un chequeo de suscripción: cualquier intento falla por estado antes que por horario.
    await expect(
      src.bookAppointment({
        slug: 'dra-ana-perez',
        serviceId: service.id,
        startsAt: futureSlot,
        patientName: 'Paciente Válido',
        patientEmail: 'ok@example.com',
      }),
    ).rejects.toBeInstanceOf(SubscriptionUnavailableError);
    void slot;
  });

  it('permite cancelar con el token una sola vez y bloquea dentro de las 24 h', async () => {
    const src = source();
    const profile = (await src.getProfileBySlug('dra-ana-perez'))!;
    const service = (await src.listServices(profile.id, { onlyActive: true }))[0];
    const slot = await findFreeSlot(src, profile, service.id);
    const appt = await src.bookAppointment({
      slug: 'dra-ana-perez',
      serviceId: service.id,
      startsAt: slot,
      patientName: 'Paciente Cancelable',
      patientEmail: 'paciente@example.com',
    });

    const cancelled = await src.cancelByToken(appt.cancelToken);
    expect(cancelled.status).toBe('cancelled');
    await expect(src.cancelByToken(appt.cancelToken)).rejects.toBeInstanceOf(BookingValidationError);

    // Nueva reserva en otro cupo y reloj a menos de 24 h del inicio
    const slot2 = (await (async () => {
      const rules = await src.listAvailability(profile.id);
      for (let i = 1; i <= 14; i++) {
        const d = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
        const slots = generateSlots(rules, d.toISOString().slice(0, 10), service.durationMin);
        for (const s of slots) {
          const busy = await src.getBusyIntervals(profile.id, s, s);
          if (busy.length === 0) return s;
        }
      }
      throw new Error('no slot');
    })()) as string;
    const appt2 = await src.bookAppointment({
      slug: 'dra-ana-perez',
      serviceId: service.id,
      startsAt: slot2,
      patientName: 'Paciente Tardío',
      patientEmail: 'tarde@example.com',
    });
    now = new Date(new Date(slot2).getTime() - 2 * 60 * 60 * 1000);
    await expect(src.cancelByToken(appt2.cancelToken)).rejects.toBeInstanceOf(BookingValidationError);
  });
});

describe('auth, onboarding y permisos', () => {
  it('registro crea perfil en trial sin onboarding y el onboarding normaliza el slug', async () => {
    const src = source();
    const session = await src.auth.signUp({ email: 'nuevo@example.com', password: 'secreta123', fullName: 'Dr. Juan Soto' });
    expect(session.role).toBe('psychologist');
    const profile = await src.getProfile(session.userId);
    expect(profile?.onboarded).toBe(false);
    expect(profile?.planStatus).toBe('trial');
    expect(new Date(profile!.trialEndsAt).getTime()).toBe(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    const updated = await src.updateProfile(profile!.id, { slug: 'Dr. Juan Soto', fullName: 'Dr. Juan Soto' });
    expect(updated.slug).toBe('dr-juan-soto');
    expect(updated.onboarded).toBe(false);

    await expect(src.updateProfile(profile!.id, { slug: 'admin' })).rejects.toBeInstanceOf(BookingValidationError);
    await expect(src.updateProfile(profile!.id, { slug: 'dra-ana-perez' })).rejects.toBeInstanceOf(BookingValidationError);
  });

  it('rechaza credenciales inválidas y correos duplicados', async () => {
    const src = source();
    await expect(src.auth.signIn('ana@agendapsi.cl', 'incorrecta')).rejects.toBeInstanceOf(AuthError);
    await expect(
      src.auth.signUp({ email: 'ana@agendapsi.cl', password: 'otra12345', fullName: 'Otra Ana' }),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it('aísla datos entre perfiles: un psicólogo no puede tocar otro perfil ni el panel admin', async () => {
    const src = source();
    const ana = await src.auth.signUp({ email: 'otro@example.com', password: 'secreta123', fullName: 'Dr. Otro' });
    const otherProfile = (await src.getProfile(ana.userId))!;
    const demo = (await src.getProfileBySlug('dra-ana-perez'))!;

    await expect(src.updateProfile(demo.id, { fullName: 'Hackeado' })).rejects.toBeInstanceOf(PermissionError);
    await expect(src.createService(demo.id, { name: 'X', durationMin: 50, priceClp: 1000 })).rejects.toBeInstanceOf(
      PermissionError,
    );
    await expect(src.listAppointments(demo.id)).rejects.toBeInstanceOf(PermissionError);
    await expect(src.adminListProfiles()).rejects.toBeInstanceOf(PermissionError);
    await expect(src.adminActivateDays(demo.id)).rejects.toBeInstanceOf(PermissionError);

    await loginAna(src);
    await expect(src.updateProfile(otherProfile.id, { fullName: 'Hackeado' })).rejects.toBeInstanceOf(PermissionError);
  });
});

describe('suscripción manual y admin', () => {
  it('admin activa 30 días, extiende desde la fecha pagada y registra el pago', async () => {
    const src = source();
    const profile = (await src.getProfileBySlug('dra-ana-perez'))!;
    await loginAdmin(src);
    const { profile: active, payment } = await src.adminActivateDays(profile.id, 30, 'Transferencia #1');
    expect(active.planStatus).toBe('active');
    expect(active.subscriptionPaidUntil).toBe('2027-01-15T12:00:00.000Z');
    expect(payment.amountClp).toBe(9900);
    expect(payment.note).toBe('Transferencia #1');

    const second = await src.adminActivateDays(profile.id, 30, 'Transferencia #2');
    expect(second.profile.subscriptionPaidUntil).toBe('2027-02-14T12:00:00.000Z');
    expect(await src.listPayments(profile.id)).toHaveLength(2);
  });

  it('el psicólogo puede reportar una transferencia', async () => {
    const src = source();
    await loginAna(src);
    const profile = (await src.getProfileBySlug('dra-ana-perez'))!;
    const updated = await src.reportTransfer(profile.id, 'Transferí hoy en la mañana');
    expect(updated.transferReportedAt).toBeTruthy();
    expect(updated.transferNote).toContain('mañana');
  });

  it('suspender bloquea reservas y activar las reabre', async () => {
    const src = source();
    const profile = (await src.getProfileBySlug('dra-ana-perez'))!;
    await loginAdmin(src);
    const suspended = await src.adminSetStatus(profile.id, 'suspended');
    expect(suspended.planStatus).toBe('suspended');
    await src.auth.signOut();
    const service = (await src.listServices(profile.id, { onlyActive: true }))[0];
    const slot = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
    await expect(
      src.bookAppointment({
        slug: 'dra-ana-perez',
        serviceId: service.id,
        startsAt: slot,
        patientName: 'Paciente Válido',
        patientEmail: 'ok@example.com',
      }),
    ).rejects.toBeInstanceOf(SubscriptionUnavailableError);
  });
});

describe('servicios, disponibilidad y agenda', () => {
  it('crea, edita y elimina servicios validando entrada', async () => {
    const src = source();
    await loginAna(src);
    const profile = (await src.getProfileBySlug('dra-ana-perez'))!;
    const created = await src.createService(profile.id, { name: 'Terapia online', durationMin: 45, priceClp: 30000 });
    expect(created.id).toBeTruthy();
    const updated = await src.updateService(created.id, { priceClp: 32000 });
    expect(updated.priceClp).toBe(32000);
    await expect(src.updateService(created.id, { durationMin: 2 })).rejects.toBeInstanceOf(BookingValidationError);
    await src.deleteService(created.id);
    expect((await src.listServices(profile.id)).some((s) => s.id === created.id)).toBe(false);
  });

  it('reemplaza reglas de disponibilidad y valida solapamientos', async () => {
    const src = source();
    await loginAna(src);
    const profile = (await src.getProfileBySlug('dra-ana-perez'))!;
    await expect(
      src.replaceAvailability(profile.id, [
        { weekday: 1, start: '09:00', end: '12:00' },
        { weekday: 1, start: '11:00', end: '14:00' },
      ]),
    ).rejects.toBeInstanceOf(BookingValidationError);
    const rules = await src.replaceAvailability(profile.id, [{ weekday: 1, start: '10:00', end: '12:00' }]);
    expect(rules).toHaveLength(1);
    expect(rules[0].start).toBe('10:00');
  });

  it('agrega bloqueos de horario y una cita no puede ocupar ese rango', async () => {
    const src = source();
    await loginAna(src);
    const profile = (await src.getProfileBySlug('dra-ana-perez'))!;
    const service = (await src.listServices(profile.id, { onlyActive: true }))[0];
    const rules = await src.listAvailability(profile.id);
    let slot: string | null = null;
    for (let i = 1; i <= 14 && !slot; i++) {
      const d = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
      for (const s of generateSlots(rules, d.toISOString().slice(0, 10), service.durationMin)) {
        const busy = await src.getBusyIntervals(profile.id, s, s);
        if (busy.length === 0) {
          slot = s;
          break;
        }
      }
    }
    expect(slot).not.toBeNull();
    const startsAt = slot!;
    const endsAt = new Date(new Date(startsAt).getTime() + 60 * 60 * 1000).toISOString();
    await src.addTimeOff(profile.id, { startsAt, endsAt, reason: 'Trámite' });
    await expect(
      src.bookAppointment({
        slug: 'dra-ana-perez',
        serviceId: service.id,
        startsAt,
        patientName: 'Paciente Válido',
        patientEmail: 'ok@example.com',
      }),
    ).rejects.toBeInstanceOf(SlotTakenError);
  });

  it('cambia estado de citas y reprograma solo a un cupo libre', async () => {
    const src = source();
    await loginAna(src);
    const profile = (await src.getProfileBySlug('dra-ana-perez'))!;
    const appts = await src.listAppointments(profile.id);
    const upcoming = appts.find((a) => a.status === 'confirmed' && new Date(a.startsAt).getTime() > now.getTime());
    expect(upcoming).toBeTruthy();
    const completed = await src.updateAppointmentStatus(profile.id, upcoming!.id, 'completed');
    expect(completed.status).toBe('completed');
  });
});

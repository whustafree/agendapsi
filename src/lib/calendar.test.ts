import { describe, it, expect } from 'vitest';
import { buildGoogleEventPayload, selectReminderCandidates, selectSyncJobBatch, shouldRetryGoogle } from './calendar';
import type { Appointment, Profile, SyncJob } from '../data/types';

const profile: Profile = {
  id: 'p1',
  email: 'ana@example.com',
  role: 'psychologist',
  slug: 'ana',
  fullName: 'Dra. Ana Pérez',
  specialty: 'Psicóloga clínica',
  bio: '',
  city: 'Santiago',
  modality: 'Sesiones online',
  onboarded: true,
  planStatus: 'trial',
  trialEndsAt: '2026-12-30T12:00:00.000Z',
  subscriptionPaidUntil: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

function appt(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: 'a1',
    profileId: 'p1',
    serviceId: 's1',
    serviceName: 'Terapia individual',
    durationMin: 50,
    priceClp: 35000,
    startsAt: '2026-12-17T12:00:00.000Z',
    endsAt: '2026-12-17T12:50:00.000Z',
    patientName: 'María González',
    patientEmail: 'maria@example.com',
    patientPhone: '+56912345678',
    reason: 'Ansiedad laboral',
    status: 'confirmed',
    cancelToken: 'tok',
    reminderSentAt: null,
    createdAt: '2026-12-16T12:00:00.000Z',
    ...overrides,
  };
}

describe('buildGoogleEventPayload', () => {
  it('construye un evento con inicio/fin ISO, zona horaria de Santiago y recordatorio', () => {
    const payload = buildGoogleEventPayload(appt(), profile);
    expect(payload.summary).toContain('María González');
    expect(payload.start).toEqual({ dateTime: '2026-12-17T12:00:00.000Z', timeZone: 'America/Santiago' });
    expect(payload.end).toEqual({ dateTime: '2026-12-17T12:50:00.000Z', timeZone: 'America/Santiago' });
    expect(payload.description).toContain('Terapia individual');
    expect(payload.description).toContain('Ansiedad laboral');
    expect(payload.description).toContain('maria@example.com');
    expect(payload.reminders.overrides[0]).toEqual({ method: 'email', minutes: 1440 });
    expect(payload.transparency).toBe('opaque');
  });

  it('no incluye el motivo si está vacío', () => {
    const payload = buildGoogleEventPayload(appt({ reason: undefined }), profile);
    expect(payload.description).not.toContain('Motivo');
  });
});

describe('selectReminderCandidates', () => {
  const now = new Date('2026-12-16T12:00:00.000Z');
  it('selecciona citas confirmadas dentro de las próximas 24 h sin recordatorio', () => {
    const candidates = selectReminderCandidates(
      [
        appt({ id: 'soon', startsAt: '2026-12-17T11:00:00.000Z' }),
        appt({ id: 'tooFar', startsAt: '2026-12-18T15:00:00.000Z' }),
        appt({ id: 'past', startsAt: '2026-12-16T10:00:00.000Z' }),
        appt({ id: 'cancelled', status: 'cancelled', startsAt: '2026-12-17T11:00:00.000Z' }),
        appt({ id: 'already', reminderSentAt: '2026-12-16T11:00:00.000Z', startsAt: '2026-12-17T11:00:00.000Z' }),
      ],
      now,
    );
    expect(candidates.map((c) => c.id)).toEqual(['soon']);
  });
});

describe('selectSyncJobBatch / shouldRetryGoogle', () => {
  const now = new Date('2026-12-16T12:00:00.000Z');
  const job = (overrides: Partial<SyncJob> = {}): SyncJob => ({
    id: 'j1',
    profileId: 'p1',
    appointmentId: 'a1',
    action: 'create',
    attempts: 0,
    lastError: null,
    runAfter: '2026-12-16T11:00:00.000Z',
    doneAt: null,
    ...overrides,
  });

  it('toma trabajos pendientes cuya hora de ejecución ya pasó, ordenados', () => {
    const batch = selectSyncJobBatch(
      [
        job({ id: 'later', runAfter: '2026-12-16T13:00:00.000Z' }),
        job({ id: 'done', doneAt: '2026-12-16T11:30:00.000Z' }),
        job({ id: 'b', runAfter: '2026-12-16T10:00:00.000Z' }),
        job({ id: 'a', runAfter: '2026-12-16T09:00:00.000Z' }),
      ],
      now,
      10,
    );
    expect(batch.map((j) => j.id)).toEqual(['a', 'b']);
  });

  it('reintenta hasta 5 intentos por trabajo', () => {
    expect(shouldRetryGoogle(0)).toBe(true);
    expect(shouldRetryGoogle(4)).toBe(true);
    expect(shouldRetryGoogle(5)).toBe(false);
  });
});

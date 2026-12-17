import { describe, it, expect } from 'vitest';
import { canPatientCancel, validateBookingRequest } from './booking';

const now = new Date('2026-12-16T12:00:00.000Z');

function input(overrides: Partial<Parameters<typeof validateBookingRequest>[0]> = {}) {
  return {
    slug: 'dra-ana-perez',
    serviceId: 's1',
    startsAt: '2026-12-17T12:00:00.000Z',
    patientName: 'María González',
    patientEmail: 'maria@example.com',
    ...overrides,
  };
}

describe('validateBookingRequest', () => {
  it('acepta una reserva válida', () => {
    expect(validateBookingRequest(input(), now)).toEqual({ ok: true, errors: [] });
  });

  it('rechaza nombre vacío o demasiado corto', () => {
    expect(validateBookingRequest(input({ patientName: ' ' }), now).ok).toBe(false);
    expect(validateBookingRequest(input({ patientName: 'A' }), now).ok).toBe(false);
  });

  it('rechaza email inválido', () => {
    expect(validateBookingRequest(input({ patientEmail: 'sin-arroba' }), now).ok).toBe(false);
    expect(validateBookingRequest(input({ patientEmail: 'a@b' }), now).ok).toBe(false);
  });

  it('rechaza horarios con menos de 2 horas de anticipación', () => {
    expect(validateBookingRequest(input({ startsAt: '2026-12-16T13:30:00.000Z' }), now).ok).toBe(false);
    expect(validateBookingRequest(input({ startsAt: '2026-12-16T14:00:00.000Z' }), now).ok).toBe(true);
  });

  it('rechaza horarios a más de 60 días', () => {
    expect(validateBookingRequest(input({ startsAt: '2027-02-20T12:00:00.000Z' }), now).ok).toBe(false);
  });

  it('rechaza fecha inválida', () => {
    expect(validateBookingRequest(input({ startsAt: 'invalida' }), now).ok).toBe(false);
  });

  it('rechaza un motivo demasiado largo', () => {
    expect(validateBookingRequest(input({ reason: 'x'.repeat(301) }), now).ok).toBe(false);
  });
});

describe('canPatientCancel', () => {
  it('permite cancelar con 24 horas o más de anticipación', () => {
    expect(canPatientCancel('2026-12-17T12:00:00.000Z', now)).toBe(true);
  });
  it('bloquea cancelar con menos de 24 horas', () => {
    expect(canPatientCancel('2026-12-17T11:59:00.000Z', now)).toBe(false);
  });
  it('bloquea con fecha inválida', () => {
    expect(canPatientCancel('x', now)).toBe(false);
  });
});

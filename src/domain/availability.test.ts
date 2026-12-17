import { describe, it, expect } from 'vitest';
import { validateAvailabilityRules, validateServiceInput, validateTimeOffRange } from './availability';

describe('validateServiceInput', () => {
  it('acepta un servicio válido', () => {
    expect(validateServiceInput({ name: 'Terapia individual', durationMin: 50, priceClp: 35000 })).toEqual({ ok: true, errors: [] });
  });

  it('rechaza nombre vacío', () => {
    const r = validateServiceInput({ name: '  ', durationMin: 50, priceClp: 35000 });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/nombre/i);
  });

  it('rechaza duración fuera de rango o no entera', () => {
    expect(validateServiceInput({ name: 'X', durationMin: 5, priceClp: 1000 }).ok).toBe(false);
    expect(validateServiceInput({ name: 'X', durationMin: 241, priceClp: 1000 }).ok).toBe(false);
    expect(validateServiceInput({ name: 'X', durationMin: 50.5, priceClp: 1000 }).ok).toBe(false);
  });

  it('rechaza precio negativo', () => {
    expect(validateServiceInput({ name: 'X', durationMin: 50, priceClp: -1 }).ok).toBe(false);
  });
});

describe('validateAvailabilityRules', () => {
  it('acepta reglas válidas', () => {
    const r = validateAvailabilityRules([
      { weekday: 1, start: '09:00', end: '13:00' },
      { weekday: 1, start: '15:00', end: '19:00' },
    ]);
    expect(r).toEqual({ ok: true, errors: [] });
  });

  it('rechaza weekday inválido', () => {
    expect(validateAvailabilityRules([{ weekday: 7, start: '09:00', end: '10:00' }]).ok).toBe(false);
  });

  it('rechaza formato de hora inválido', () => {
    expect(validateAvailabilityRules([{ weekday: 1, start: '9:00', end: '10:00' }]).ok).toBe(false);
    expect(validateAvailabilityRules([{ weekday: 1, start: '09:00', end: '25:00' }]).ok).toBe(false);
  });

  it('rechaza una ventana donde el fin no es posterior al inicio', () => {
    expect(validateAvailabilityRules([{ weekday: 1, start: '10:00', end: '10:00' }]).ok).toBe(false);
    expect(validateAvailabilityRules([{ weekday: 1, start: '11:00', end: '10:00' }]).ok).toBe(false);
  });

  it('rechaza ventanas solapadas el mismo día', () => {
    const r = validateAvailabilityRules([
      { weekday: 2, start: '09:00', end: '12:00' },
      { weekday: 2, start: '11:00', end: '14:00' },
    ]);
    expect(r.ok).toBe(false);
  });
});

describe('validateTimeOffRange', () => {
  const now = new Date('2026-12-16T12:00:00.000Z');
  it('acepta un bloqueo futuro con fin posterior al inicio', () => {
    expect(validateTimeOffRange('2026-12-17T12:00:00.000Z', '2026-12-17T14:00:00.000Z', now).ok).toBe(true);
  });
  it('rechaza fin anterior o igual al inicio', () => {
    expect(validateTimeOffRange('2026-12-17T14:00:00.000Z', '2026-12-17T14:00:00.000Z', now).ok).toBe(false);
  });
  it('rechaza fechas inválidas o en el pasado', () => {
    expect(validateTimeOffRange('no-es-fecha', '2026-12-17T14:00:00.000Z', now).ok).toBe(false);
    expect(validateTimeOffRange('2026-12-15T12:00:00.000Z', '2026-12-15T14:00:00.000Z', now).ok).toBe(false);
  });
});

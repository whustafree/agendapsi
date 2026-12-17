import { describe, it, expect } from 'vitest';
import { generateSlots, isSlotFree, rangesOverlap, slotMatchesAvailability } from './slots';
import type { AvailabilityRule } from './types';

function rule(weekday: number, start: string, end: string): AvailabilityRule {
  return { id: `r-${weekday}-${start}`, profileId: 'p1', weekday, start, end };
}

// 2026-12-16 es miércoles (weekday 3), 2026-12-20 es domingo (weekday 0).
describe('generateSlots', () => {
  it('genera cupos en grilla desde el inicio de la ventana', () => {
    const rules = [rule(3, '09:00', '11:00')];
    const slots = generateSlots(rules, '2026-12-16', 50);
    expect(slots).toHaveLength(2);
    // 09:00 y 09:50 hora de Santiago (UTC-3 en diciembre)
    expect(slots[0]).toBe('2026-12-16T12:00:00.000Z');
    expect(slots[1]).toBe('2026-12-16T12:50:00.000Z');
  });

  it('descarta cupos que terminarían después del cierre', () => {
    const rules = [rule(3, '09:00', '10:30')];
    const slots = generateSlots(rules, '2026-12-16', 60);
    expect(slots).toEqual(['2026-12-16T12:00:00.000Z']);
  });

  it('ignora días sin reglas', () => {
    const rules = [rule(3, '09:00', '11:00')];
    expect(generateSlots(rules, '2026-12-20', 50)).toEqual([]);
  });

  it('soporta varias ventanas el mismo día sin duplicar y ordenado', () => {
    const rules = [rule(3, '15:00', '17:00'), rule(3, '09:00', '11:00')];
    const slots = generateSlots(rules, '2026-12-16', 60);
    expect(slots.map((s) => new Date(s).toISOString())).toEqual([
      '2026-12-16T12:00:00.000Z',
      '2026-12-16T13:00:00.000Z',
      '2026-12-16T18:00:00.000Z',
      '2026-12-16T19:00:00.000Z',
    ]);
  });

  it('mantiene la hora local 09:00 en Santiago durante horario de invierno (UTC-4)', () => {
    // 2026-07-01 es miércoles; en invierno Chile es UTC-4.
    const rules = [rule(3, '09:00', '10:00')];
    const slots = generateSlots(rules, '2026-07-01', 60);
    expect(slots).toEqual(['2026-07-01T13:00:00.000Z']);
  });
});

describe('rangesOverlap / isSlotFree', () => {
  const a = { startsAt: '2026-12-16T12:00:00.000Z', endsAt: '2026-12-16T12:50:00.000Z' };

  it('detecta solapamiento parcial', () => {
    expect(rangesOverlap(a.startsAt, a.endsAt, '2026-12-16T12:30:00.000Z', '2026-12-16T13:20:00.000Z')).toBe(true);
  });

  it('no considera solapamiento si una cita empieza justo al terminar la otra', () => {
    expect(rangesOverlap(a.startsAt, a.endsAt, '2026-12-16T12:50:00.000Z', '2026-12-16T13:40:00.000Z')).toBe(false);
  });

  it('isSlotFree devuelve false si choca con un bloqueo', () => {
    const busy = [{ startsAt: '2026-12-16T12:30:00.000Z', endsAt: '2026-12-16T13:00:00.000Z', source: 'google' as const }];
    expect(isSlotFree(a.startsAt, 50, busy)).toBe(false);
  });

  it('isSlotFree devuelve true sin colisiones', () => {
    expect(isSlotFree(a.startsAt, 50, [])).toBe(true);
  });
});

describe('slotMatchesAvailability', () => {
  const rules = [rule(3, '09:00', '11:00')];

  it('acepta un cupo real de la grilla', () => {
    expect(slotMatchesAvailability('2026-12-16T12:50:00.000Z', 50, rules)).toBe(true);
  });

  it('rechaza un horario fuera de la ventana', () => {
    expect(slotMatchesAvailability('2026-12-16T11:30:00.000Z', 50, rules)).toBe(false);
  });

  it('rechaza un horario dentro de la ventana pero desalineado de la grilla', () => {
    expect(slotMatchesAvailability('2026-12-16T12:25:00.000Z', 50, rules)).toBe(false);
  });
});

import type { ServiceInput, TimeOffInput, ValidationResult } from './types';
import { timeToMinutes } from './slots';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateServiceInput(input: ServiceInput): ValidationResult {
  const errors: string[] = [];
  const name = (input.name ?? '').trim();
  if (name.length < 2) errors.push('El nombre del servicio es obligatorio.');
  if (name.length > 80) errors.push('El nombre no puede superar los 80 caracteres.');
  if (!Number.isInteger(input.durationMin) || input.durationMin < 10 || input.durationMin > 240) {
    errors.push('La duración debe ser un número entero entre 10 y 240 minutos.');
  }
  if (!Number.isInteger(input.priceClp) || input.priceClp < 0 || input.priceClp > 1_000_000) {
    errors.push('El precio debe ser un número entero entre 0 y 1.000.000 CLP.');
  }
  return { ok: errors.length === 0, errors };
}

export function validateAvailabilityRules(
  rules: Pick<{ weekday: number; start: string; end: string }, 'weekday' | 'start' | 'end'>[],
): ValidationResult {
  const errors: string[] = [];
  if (rules.length > 40) errors.push('Demasiadas ventanas de disponibilidad.');
  rules.forEach((rule, index) => {
    const label = `Ventana ${index + 1}`;
    if (!Number.isInteger(rule.weekday) || rule.weekday < 0 || rule.weekday > 6) {
      errors.push(`${label}: día de la semana inválido.`);
    }
    if (!TIME_RE.test(rule.start) || !TIME_RE.test(rule.end)) {
      errors.push(`${label}: usa el formato HH:mm (por ejemplo 09:00).`);
      return;
    }
    if (timeToMinutes(rule.end) <= timeToMinutes(rule.start)) {
      errors.push(`${label}: la hora de término debe ser posterior al inicio.`);
    }
  });
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const a = rules[i];
      const b = rules[j];
      if (a.weekday !== b.weekday) continue;
      if (!TIME_RE.test(a.start) || !TIME_RE.test(a.end) || !TIME_RE.test(b.start) || !TIME_RE.test(b.end)) continue;
      if (timeToMinutes(a.start) < timeToMinutes(b.end) && timeToMinutes(b.start) < timeToMinutes(a.end)) {
        errors.push(`Las ventanas ${i + 1} y ${j + 1} se solapan el mismo día.`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

export function validateTimeOffRange(startsAt: string, endsAt: string, now: Date, input?: TimeOffInput): ValidationResult {
  void input;
  const errors: string[] = [];
  const s = new Date(startsAt).getTime();
  const e = new Date(endsAt).getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) {
    errors.push('Ingresa fecha y hora válidas.');
  } else {
    if (e <= s) errors.push('La hora de término debe ser posterior al inicio.');
    if (s < now.getTime()) errors.push('El bloqueo debe comenzar en el futuro.');
  }
  return { ok: errors.length === 0, errors };
}

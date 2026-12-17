import type { BookingInput, ValidationResult } from './types';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_NOTICE_MS = 2 * 60 * 60 * 1000;
export const MAX_ADVANCE_MS = 60 * 24 * 60 * 60 * 1000;
export const PATIENT_CANCEL_WINDOW_MS = 24 * 60 * 60 * 1000;

export function validateBookingRequest(
  input: BookingInput,
  now: Date,
  timeZone: string = 'America/Santiago',
): ValidationResult {
  void timeZone;
  const errors: string[] = [];
  const nowMs = now.getTime();

  const name = (input.patientName ?? '').trim();
  if (name.length < 2) errors.push('Ingresa tu nombre completo.');
  if (name.length > 100) errors.push('El nombre es demasiado largo.');

  const email = (input.patientEmail ?? '').trim();
  if (!EMAIL_RE.test(email)) errors.push('Ingresa un correo electrónico válido.');

  const startsMs = new Date(input.startsAt).getTime();
  if (!input.startsAt || Number.isNaN(startsMs)) {
    errors.push('Selecciona un horario válido.');
  } else {
    if (startsMs < nowMs + MIN_NOTICE_MS) errors.push('Debes reservar con al menos 2 horas de anticipación.');
    if (startsMs > nowMs + MAX_ADVANCE_MS) errors.push('Solo se puede reservar con hasta 60 días de anticipación.');
  }

  if (input.patientPhone && input.patientPhone.length > 30) errors.push('El teléfono es demasiado largo.');
  if (input.reason && input.reason.length > 300) errors.push('El motivo no puede superar los 300 caracteres.');

  return { ok: errors.length === 0, errors };
}

export function canPatientCancel(startsAt: string, now: Date): boolean {
  const startsMs = new Date(startsAt).getTime();
  if (Number.isNaN(startsMs)) return false;
  return startsMs - now.getTime() >= PATIENT_CANCEL_WINDOW_MS;
}

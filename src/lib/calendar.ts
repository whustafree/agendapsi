import type { Appointment, Profile, SyncJob } from '../data/types';
import { TIME_ZONE } from './format';

export interface GoogleEventPayload {
  summary: string;
  description: string;
  location?: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  reminders: { useDefault: false; overrides: { method: 'email'; minutes: number }[] };
  transparency: 'opaque' | 'transparent';
}

export function buildGoogleEventPayload(appointment: Appointment, profile: Profile): GoogleEventPayload {
  const lines = [
    `Sesión de psicología — ${appointment.serviceName} (${appointment.durationMin} min)`,
    `Paciente: ${appointment.patientName} (${appointment.patientEmail}${appointment.patientPhone ? ` · ${appointment.patientPhone}` : ''})`,
    `Profesional: ${profile.fullName}`,
  ];
  if (profile.modality) lines.push(`Modalidad: ${profile.modality}`);
  if (appointment.reason) lines.push(`Motivo: ${appointment.reason}`);
  lines.push('Reserva gestionada con AgendaPsi');

  const payload: GoogleEventPayload = {
    summary: `Sesión de psicología — ${appointment.patientName}`,
    description: lines.join('\n'),
    start: { dateTime: appointment.startsAt, timeZone: TIME_ZONE },
    end: { dateTime: appointment.endsAt, timeZone: TIME_ZONE },
    reminders: { useDefault: false, overrides: [{ method: 'email', minutes: 1440 }] },
    transparency: 'opaque',
  };
  if (profile.modality) payload.location = profile.modality;
  return payload;
}

export function selectReminderCandidates(appointments: Appointment[], now: Date): Appointment[] {
  const nowMs = now.getTime();
  const windowEnd = nowMs + 24 * 60 * 60 * 1000;
  return appointments.filter((a) => {
    if (a.status !== 'confirmed' || a.reminderSentAt) return false;
    const startsMs = new Date(a.startsAt).getTime();
    return startsMs > nowMs && startsMs <= windowEnd;
  });
}

export function selectSyncJobBatch(jobs: SyncJob[], now: Date, limit = 20): SyncJob[] {
  const nowMs = now.getTime();
  return jobs
    .filter((j) => !j.doneAt && new Date(j.runAfter).getTime() <= nowMs)
    .sort((a, b) => new Date(a.runAfter).getTime() - new Date(b.runAfter).getTime())
    .slice(0, limit);
}

export function shouldRetryGoogle(attempts: number): boolean {
  return attempts < 5;
}

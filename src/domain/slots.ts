import { fromZonedTime, formatInTimeZone } from 'date-fns-tz';
import type { AvailabilityRule, BusyInterval } from './types';

export const DEFAULT_TIME_ZONE = 'America/Santiago';

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Weekday (0=domingo..6=sábado) de una fecha de calendario YYYY-MM-DD, independiente de zona horaria. */
export function weekdayOfDate(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
}

function localDateTimeToUtc(date: string, time: string, timeZone: string): Date {
  return fromZonedTime(`${date}T${time}:00`, timeZone);
}

export function generateSlots(
  rules: AvailabilityRule[],
  date: string,
  durationMin: number,
  timeZone: string = DEFAULT_TIME_ZONE,
): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(durationMin) || durationMin <= 0) return [];
  const weekday = weekdayOfDate(date);
  const seen = new Set<string>();

  for (const rule of rules) {
    if (rule.weekday !== weekday) continue;
    const start = timeToMinutes(rule.start);
    const end = timeToMinutes(rule.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    for (let t = start; t + durationMin <= end; t += durationMin) {
      const iso = localDateTimeToUtc(date, minutesToTime(t), timeZone).toISOString();
      seen.add(iso);
    }
  }

  return [...seen].sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
}

export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  const aS = new Date(aStart).getTime();
  const aE = new Date(aEnd).getTime();
  const bS = new Date(bStart).getTime();
  const bE = new Date(bEnd).getTime();
  if ([aS, aE, bS, bE].some((n) => Number.isNaN(n))) return false;
  return aS < bE && aE > bS;
}

export function isSlotFree(slotStartISO: string, durationMin: number, busy: BusyInterval[]): boolean {
  const startMs = new Date(slotStartISO).getTime();
  if (Number.isNaN(startMs)) return false;
  const endISO = new Date(startMs + durationMin * 60_000).toISOString();
  return !busy.some((b) => rangesOverlap(slotStartISO, endISO, b.startsAt, b.endsAt));
}

/**
 * Verifica que un instante ISO corresponda exactamente a un cupo generado por las reglas
 * (misma fecha local, alineado a la grilla y dentro de la ventana).
 */
export function slotMatchesAvailability(
  slotStartISO: string,
  durationMin: number,
  rules: AvailabilityRule[],
  timeZone: string = DEFAULT_TIME_ZONE,
): boolean {
  const startMs = new Date(slotStartISO).getTime();
  if (Number.isNaN(startMs)) return false;
  const localDate = formatInTimeZone(new Date(startMs), timeZone, 'yyyy-MM-dd');
  const slots = generateSlots(rules, localDate, durationMin, timeZone);
  return slots.includes(new Date(startMs).toISOString());
}

export function addMinutes(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
}

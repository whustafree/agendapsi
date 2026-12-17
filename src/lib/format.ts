import { formatInTimeZone } from 'date-fns-tz';
import { weekdayOfDate } from '../domain/slots';

export const TIME_ZONE = 'America/Santiago';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const WEEKDAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function currentYearInSantiago(): number {
  return Number(formatInTimeZone(new Date(), TIME_ZONE, 'yyyy'));
}

export function formatCLP(value: number): string {
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(value);
}

export function toDateKey(iso: string): string {
  return formatInTimeZone(new Date(iso), TIME_ZONE, 'yyyy-MM-dd');
}

export function todayDateKey(now: Date = new Date()): string {
  return formatInTimeZone(now, TIME_ZONE, 'yyyy-MM-dd');
}

export function formatTime(iso: string): string {
  return formatInTimeZone(new Date(iso), TIME_ZONE, 'HH:mm');
}

export function formatLongDate(iso: string): string {
  const key = toDateKey(iso);
  const [y, m, d] = key.split('-').map(Number);
  const wd = weekdayOfDate(key);
  return `${WEEKDAYS[wd]} ${d} de ${MONTHS[m - 1]}${y !== currentYearInSantiago() ? ` de ${y}` : ''}`;
}

export function formatDateKeyLong(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const wd = weekdayOfDate(dateKey);
  return `${WEEKDAYS[wd]} ${d} de ${MONTHS[m - 1]}${y !== currentYearInSantiago() ? ` de ${y}` : ''}`;
}

export function formatDateKeyShort(dateKey: string): string {
  const [, m, d] = dateKey.split('-').map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]}`;
}

export function formatShortDate(iso: string): string {
  return formatDateKeyShort(toDateKey(iso));
}

export function formatDateTime(iso: string): string {
  return `${formatLongDate(iso)} · ${formatTime(iso)} h`;
}

export function formatDateKeyNumber(dateKey: string): string {
  return dateKey.split('-')[2];
}

export function monthLabel(dateKey: string): string {
  const [y, m] = dateKey.split('-').map(Number);
  const label = `${MONTHS[m - 1]} ${y}`;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function weekdayShort(weekday: number): string {
  return WEEKDAYS_SHORT[weekday] ?? '';
}

export function weekdayLong(weekday: number): string {
  const label = WEEKDAYS[weekday] ?? '';
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function addDaysDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10);
}

export function addMonthsToDateKey(dateKey: string, months: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1, 12));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0, 12)).getUTCDate();
  const day = Math.min(d, lastDay);
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), day, 12)).toISOString().slice(0, 10);
}

export interface MonthDayCell {
  dateKey: string;
  day: number;
  inMonth: boolean;
}

/** Grilla de mes comenzando en lunes (6 semanas). */
export function buildMonthGrid(dateKey: string): MonthDayCell[] {
  const [y, m] = dateKey.split('-').map(Number);
  const firstKey = `${y}-${String(m).padStart(2, '0')}-01`;
  const firstWeekday = weekdayOfDate(firstKey); // 0 dom .. 6 sab
  const offset = (firstWeekday + 6) % 7; // lunes = 0
  const startKey = addDaysDateKey(firstKey, -offset);
  const cells: MonthDayCell[] = [];
  const currentMonth = m;
  for (let i = 0; i < 42; i++) {
    const key = addDaysDateKey(startKey, i);
    const [cy, cm, cd] = key.split('-').map(Number);
    cells.push({ dateKey: key, day: cd, inMonth: cy === y && cm === currentMonth });
  }
  return cells;
}

export function initials(name: string): string {
  const parts = name
    .replace(/^(dra?\.|sr\.|sra\.)\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AP';
  const first = parts[0][0] ?? '';
  const second = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + second).toUpperCase();
}

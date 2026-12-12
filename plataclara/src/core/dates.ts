/**
 * Fechas como strings 'YYYY-MM-DD' (calendario local, sin zona horaria).
 * Todo el cálculo usa UTC internamente para evitar saltos por huso/DST.
 */
export type ISODate = string;
export type MonthKey = string; // 'YYYY-MM'

const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DOW_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toISO(y: number, m: number, d: number): ISODate {
  return `${String(y).padStart(4, '0')}-${pad2(m)}-${pad2(d)}`;
}

export function parseISO(s: ISODate): { y: number; m: number; d: number } {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m, d };
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function isValidISO(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parseISO(s);
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

function toUTC(s: ISODate): number {
  const { y, m, d } = parseISO(s);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms: number): ISODate {
  const dt = new Date(ms);
  return toISO(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(s: ISODate, n: number): ISODate {
  return fromUTC(toUTC(s) + n * 86_400_000);
}

export function addMonths(s: ISODate, n: number): ISODate {
  const { y, m, d } = parseISO(s);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return toISO(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/** b - a en días. */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUTC(b) - toUTC(a)) / 86_400_000);
}

/** 0 = domingo ... 6 = sábado */
export function dayOfWeek(s: ISODate): number {
  return new Date(toUTC(s)).getUTCDay();
}

export function monthKey(s: ISODate): MonthKey {
  return s.slice(0, 7);
}

export function monthStart(k: MonthKey): ISODate {
  return `${k}-01`;
}

export function monthEnd(k: MonthKey): ISODate {
  const [y, m] = k.split('-').map(Number);
  return toISO(y, m, daysInMonth(y, m));
}

export function addMonthsToKey(k: MonthKey, n: number): MonthKey {
  return monthKey(addMonths(monthStart(k), n));
}

export function daysInMonthKey(k: MonthKey): number {
  const [y, m] = k.split('-').map(Number);
  return daysInMonth(y, m);
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Semana ISO 8601: 'YYYY-Www' */
export function isoWeekKey(s: ISODate): string {
  const dt = new Date(toUTC(s));
  const dow = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(dt.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((dt.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${pad2(week)}`;
}

export function isWeekend(s: ISODate): boolean {
  const d = dayOfWeek(s);
  return d === 0 || d === 6;
}

/** Primer día hábil >= s (no fin de semana ni feriado). */
export function nextBusinessDay(s: ISODate, holidays: ReadonlySet<ISODate> = new Set()): ISODate {
  let cur = s;
  for (let i = 0; i < 15; i++) {
    if (!isWeekend(cur) && !holidays.has(cur)) return cur;
    cur = addDays(cur, 1);
  }
  return cur;
}

export function monthName(m: number): string {
  return MONTHS_ES[m - 1];
}

export function monthLabel(k: MonthKey): string {
  const [y, m] = k.split('-').map(Number);
  const name = MONTHS_ES[m - 1];
  return `${name[0].toUpperCase()}${name.slice(1)} ${y}`;
}

/** "martes 20 de enero" */
export function formatLongDate(s: ISODate): string {
  const { m, d } = parseISO(s);
  return `${DOW_ES[dayOfWeek(s)]} ${d} de ${MONTHS_ES[m - 1]}`;
}

/** "20/01/2026" */
export function formatShortDate(s: ISODate): string {
  const { y, m, d } = parseISO(s);
  return `${pad2(d)}/${pad2(m)}/${y}`;
}

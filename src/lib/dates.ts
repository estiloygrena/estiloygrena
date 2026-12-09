export const zone = 'America/Monterrey';
export const HOUR = 3_600_000;
export const MINUTE = 60_000;
const civil = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
const offset = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' });
const localTime = new Intl.DateTimeFormat('es-MX', { timeZone: zone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
const localFull = new Intl.DateTimeFormat('es-MX', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const monthLabel = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const mxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

export const dayKey = (date = new Date()) => civil.format(date);
export const timeLabel = (date: Date | string) => localTime.format(new Date(date));
export const dateLabel = (date: Date | string) => localFull.format(new Date(date));
export const formatMonth = (month: string) => monthLabel.format(new Date(`${month}-01T12:00:00Z`));
export const money = (cents: number) => mxn.format(cents / 100);
export const formatMinute = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
export const weekNames = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const overlap = (a: Date, b: Date, c: Date, d: Date) => a < d && c < b;

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function addMonths(month: string, months: number) {
  const date = new Date(`${month}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 7);
}

export function daysInMonth(month: string) {
  return Array.from({ length: Number(addDays(`${addMonths(month, 1)}-01`, -1).slice(-2)) },
    (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

export function validDay(day: string) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day;
}

function offsetMinutes(at: Date) {
  const value = offset.formatToParts(at).find(part => part.type === 'timeZoneName')?.value;
  const match = value?.match(/([+-])(\d{2}):(\d{2})/);
  return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
}

export function atLocal(day: string, minute: number) {
  const wall = Date.parse(`${day}T00:00:00Z`) + minute * MINUTE;
  const first = new Date(wall - offsetMinutes(new Date(wall)) * MINUTE);
  return new Date(wall - offsetMinutes(first) * MINUTE);
}

export function minuteLocal(at: Date) {
  const [hour, minute] = timeLabel(at).split(':').map(Number);
  return hour * 60 + minute;
}

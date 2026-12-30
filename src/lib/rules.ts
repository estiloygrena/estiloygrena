import { atLocal, addDays, dayKey, HOUR, MINUTE, overlap, weekday } from './dates';
import type { PaymentPolicy, AppointmentStatus, TransactionStatus } from '@/generated/prisma/client';

export type Interval = { startMinute: number; endMinute: number };
export type HourRow = Interval & { weekday: number };
export type Period = { startsAt: Date; endsAt: Date; barberId: string | null };
export type SlotRules = { startIntervalMinutes?: number; preparationMinutes?: number; cleanupMinutes?: number };
export type Capacity = Period & { status: AppointmentStatus; expiresAt: Date | null } & Pick<SlotRules, 'preparationMinutes' | 'cleanupMinutes'>;
export type Exception = { date: string; barberId: string | null; intervals: Interval[] };
export type Schedule = { business: HourRow[]; barbers: { id: string; hours: HourRow[]; inheritBusinessHours?: boolean }[]; exceptions: Exception[]; blocked: Period[]; appointments: Capacity[] };

export function isBlocking(appointment: Capacity, now: Date) {
  return appointment.status === 'HELD'
    ? Boolean(appointment.expiresAt && appointment.expiresAt > now)
    : ['CONFIRMED', 'COMPLETED', 'NO_SHOW'].includes(appointment.status);
}

export function mergeIntervals(intervals: Interval[]) {
  const merged: Interval[] = [];
  for (const interval of [...intervals].sort((a, b) => a.startMinute - b.startMinute)) {
    const previous = merged.at(-1);
    if (previous && interval.startMinute <= previous.endMinute) previous.endMinute = Math.max(previous.endMinute, interval.endMinute);
    else merged.push({ ...interval });
  }
  return merged;
}

function hoursFor(day: string, rows: HourRow[], exceptions: Exception[], barberId: string | null) {
  const exception = exceptions.find(item => item.date === day && item.barberId === barberId);
  return mergeIntervals(exception?.intervals ?? rows.filter(row => row.weekday === weekday(day)));
}

export function permittedBarbers(schedule: Schedule, day: string, start: number, duration: number, now: Date, cutoff: Date,
  { startIntervalMinutes = 60, preparationMinutes = 0, cleanupMinutes = 0 }: SlotRules = {}) {
  const from = start - preparationMinutes;
  const through = start + duration + cleanupMinutes;
  if (from < 0 || start % startIntervalMinutes || through > 1440) return [];
  const contains = (hour: Interval) => hour.startMinute <= from && hour.endMinute >= through;
  const business = hoursFor(day, schedule.business, schedule.exceptions, null);
  if (!business.some(contains)) return [];
  const startsAt = atLocal(day, start);
  const endsAt = new Date(startsAt.getTime() + duration * MINUTE);
  if (startsAt < cutoff || endsAt.getTime() !== atLocal(day, start + duration).getTime()) return [];
  const occupiedStart = new Date(+startsAt - preparationMinutes * MINUTE);
  const occupiedEnd = new Date(+endsAt + cleanupMinutes * MINUTE);
  if (+occupiedStart !== +atLocal(day, from) || +occupiedEnd !== +atLocal(day, through)) return [];
  const relevant = (period: Period & Pick<SlotRules, 'preparationMinutes' | 'cleanupMinutes'>, id: string) =>
    (period.barberId === null || period.barberId === id) && overlap(occupiedStart, occupiedEnd,
      new Date(+period.startsAt - (period.preparationMinutes ?? 0) * MINUTE),
      new Date(+period.endsAt + (period.cleanupMinutes ?? 0) * MINUTE));

  return schedule.barbers.filter(barber =>
    (barber.inheritBusinessHours
      ? mergeIntervals(schedule.exceptions.find(item => item.date === day && item.barberId === barber.id)?.intervals ?? business)
      : hoursFor(day, barber.hours, schedule.exceptions, barber.id)).some(contains) &&
    !schedule.blocked.some(period => relevant(period, barber.id)) &&
    !schedule.appointments.some(appointment => isBlocking(appointment, now) && relevant(appointment, barber.id))
  ).map(barber => barber.id);
}

export type DayStatus = 'open' | 'closed' | 'full' | 'past' | 'outside';
export function showDay(schedule: Schedule, day: string, duration: number, now: Date, minimum: number, horizon: number, rules: SlotRules = {}) {
  const today = dayKey(now);
  const times: number[] = [];
  if (day < today) return { day, status: 'past' as DayStatus, times };
  if (day > addDays(today, horizon)) return { day, status: 'outside' as DayStatus, times };
  const cutoff = new Date(now.getTime() + minimum * MINUTE);
  let working = false;
  const regular = { ...schedule, appointments: [], blocked: [] };
  for (let minute = 0; minute < 1440; minute += rules.startIntervalMinutes ?? 60) {
    if (!working) working = Boolean(permittedBarbers(regular, day, minute, duration, now, new Date(0), rules).length);
    if (permittedBarbers(schedule, day, minute, duration, now, cutoff, rules).length) times.push(minute);
  }
  const status: DayStatus = times.length ? 'open' : working ? 'full' : 'closed';
  return { day, status, times };
}

export function paymentAmount(price: number, policy: PaymentPolicy, fixed: number, percent: number) {
  if (policy === 'IN_SHOP') return 0;
  if (policy === 'FULL') return price;
  if (policy === 'FIXED') return Math.min(fixed, price);
  return Math.floor((price * percent + 50) / 100);
}

export function customerWindow(startsAt: Date, now: Date, minutes: number) {
  return startsAt > now && startsAt.getTime() - now.getTime() >= minutes * MINUTE;
}

export const canMove = (status: AppointmentStatus) => status === 'CONFIRMED';

export const transitions: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  HELD: ['CONFIRMED', 'CANCELLED', 'EXPIRED'],
  CONFIRMED: ['CANCELLED', 'COMPLETED', 'NO_SHOW'],
  COMPLETED: [], NO_SHOW: [], CANCELLED: [], EXPIRED: [],
};

export type LedgerLine = { disputed?: boolean; amountCents: number; refundedCents: number; status: TransactionStatus };
export function ledger(lines: LedgerLine[], price: number, held: boolean) {
  const captured = lines.filter(line => line.status === 'CAPTURED' || line.status === 'CHARGEBACK');
  const received = captured.reduce((sum, line) => sum + line.amountCents, 0);
  const refunds = captured.reduce((sum, line) => sum + line.refundedCents, 0);
  const reversed = captured.filter(line => line.status === 'CHARGEBACK').reduce((sum, line) => sum + line.amountCents - line.refundedCents, 0);
  const disputed = lines.filter(line => line.disputed && line.status !== 'CHARGEBACK')
    .reduce((sum,line) => sum + line.amountCents - line.refundedCents, 0);
  const paid = received - refunds - reversed;
  let status: 'UNPAID' | 'PENDING' | 'PARTIALLY_PAID' | 'PAID' | 'FAILED' | 'PARTIALLY_REFUNDED' | 'REFUNDED' | 'CHARGEBACK' = 'UNPAID';
  if (captured.some(line => line.status === 'CHARGEBACK')) status = 'CHARGEBACK';
  else if (refunds) status = paid === 0 ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
  else if (paid >= price && received > 0) status = 'PAID';
  else if (paid > 0) status = 'PARTIALLY_PAID';
  else if (lines.some(line => line.status === 'PENDING')) status = 'PENDING';
  else if (lines.some(line => line.status === 'FAILED')) status = 'FAILED';
  else if (held) status = 'PENDING';
  return { received, refunds, reversed, disputed, paid, balance: Math.max(0, price - paid), status };
}

export function intervalEnd(day: string, minute: number, duration: number) {
  return new Date(atLocal(day, minute).getTime() + duration / 60 * HOUR);
}

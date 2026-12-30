import { z } from 'zod';
import type { Db } from './db';
import { addDays, atLocal, dayKey, daysInMonth, minuteLocal, MINUTE, validDay } from './dates';
import { permittedBarbers, showDay, type Schedule, type SlotRules } from './rules';
import { Problem } from './problem';

export const dayInput = z.string().refine(validDay);
export const monthInput = z.string().refine(value => /^20\d{2}-\d{2}$/.test(value) && validDay(`${value}-01`));
export const intervalSchema = z.object({
  startMinute: z.number().int().min(0).max(1439),
  endMinute: z.number().int().min(1).max(1440),
}).refine(interval => interval.startMinute < interval.endMinute);
export const hourInput = z.union([z.number(), z.string().regex(/^\d{1,4}$/).transform(Number)])
  .pipe(z.number().int().min(0).max(1425).multipleOf(15));

export async function scheduleFor(tx: Db, start: string, end: string, search: { serviceId?: string; barberId?: string; exclude?: string } = {}): Promise<Schedule> {
  const from = atLocal(start, 0);
  const through = atLocal(addDays(end, 1), 0);
  const range = { startsAt: { lt: through }, endsAt: { gt: from } };
  const bookingRange = { startsAt: { lt: new Date(+through + 120 * MINUTE) }, endsAt: { gt: new Date(+from - 120 * MINUTE) } };
  const business = await tx.businessHours.findMany();
  const barbers = await tx.barber.findMany({
      where: { active: true, id: search.barberId, services: search.serviceId ? { some: { serviceId: search.serviceId } } : undefined },
      select: { id: true, hours: true, inheritBusinessHours: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  const blocked = await tx.blockedPeriod.findMany({ where: range, select: { startsAt: true, endsAt: true, barberId: true } });
  const appointments = await tx.appointment.findMany({
      where: { ...bookingRange, id: search.exclude ? { not: search.exclude } : undefined, status: { in: ['HELD', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'] } },
      select: { startsAt: true, endsAt: true, barberId: true, status: true, expiresAt: true, preparationMinutes: true, cleanupMinutes: true },
  });
  const rows = await tx.scheduleException.findMany({ where: { date: { gte: start, lte: end } } });
  return { business, barbers, blocked, appointments, exceptions: rows.map(row => ({
    date: row.date, barberId: row.barberId, intervals: z.array(intervalSchema).parse(row.intervals),
  })) };
}

export async function monthAvailability(tx: Db, now: Date, month: string, serviceId: string, barberId: string | undefined,
  plan: { minimumNoticeMinutes: number; bookingHorizon: number; durationMinutes: number } & SlotRules, exclude?: string) {
  const days = daysInMonth(month);
  const today = dayKey(now);
  if (month < today.slice(0, 7) || month > addDays(today, plan.bookingHorizon).slice(0, 7)) {
    throw new Problem('El mes está fuera del periodo de reservación.');
  }
  const schedule = await scheduleFor(tx, days[0], days.at(-1)!, { serviceId, barberId, exclude });
  return { today, lastDay: addDays(today, plan.bookingHorizon), days: days.map(day =>
    showDay(schedule, day, plan.durationMinutes, now, plan.minimumNoticeMinutes, plan.bookingHorizon, plan)) };
}

export async function expireHolds(tx: Db, now: Date) {
  // Keep the financial record intact while a submitted order is unresolved.
  const where = { status: 'HELD' as const, expiresAt: { lte: now } };
  const released = await tx.appointment.updateMany({
    where: { ...where, transactions: { none: {} }, attempt: { orders: { none: {} } } },
    data: { status: 'EXPIRED', paymentStatus: 'UNPAID' },
  });
  const remaining = await tx.appointment.updateMany({ where, data: { status: 'EXPIRED' } });
  return { count: released.count + remaining.count };
}

export async function canHonorHold(tx: Db, appointment: {
  id: string; serviceId: string; barberId: string; startsAt: Date; durationMinutes: number;
} & SlotRules, now: Date) {
  const day = dayKey(appointment.startsAt);
  const schedule = await scheduleFor(tx, day, day, {
    serviceId: appointment.serviceId, barberId: appointment.barberId, exclude: appointment.id,
  });
  return permittedBarbers(schedule, day, minuteLocal(appointment.startsAt), appointment.durationMinutes, now, now,
    { ...appointment, startIntervalMinutes: 15 })
    .includes(appointment.barberId);
}

export async function assignSlot(tx: Db, input: { day: string; minute: number; duration: number; serviceId: string; barberId?: string; exclude?: string },
  clock: { now: Date; minimum: number; horizon: number; mode: 'PUBLIC' | 'ADMIN' | 'WALK_IN' } & SlotRules) {
  const today = dayKey(clock.now);
  const startsAt = atLocal(input.day, input.minute);
  const endsAt = new Date(startsAt.getTime() + input.duration * MINUTE);
  let cutoff = new Date(clock.now.getTime() + clock.minimum * MINUTE);
  if (clock.mode === 'WALK_IN' && input.day === today && endsAt > clock.now) cutoff = atLocal(today, 0);
  const horizon = clock.mode === 'PUBLIC' ? clock.horizon : 366;
  if (input.day < today || input.day > addDays(today, horizon)) throw new Problem('La fecha está fuera del periodo disponible.', 409);
  await expireHolds(tx, clock.now);
  const schedule = await scheduleFor(tx, input.day, input.day, input);
  const [barberId] = permittedBarbers(schedule, input.day, input.minute, input.duration, clock.now, cutoff, clock);
  if (!barberId) throw new Problem('Ese horario ya no está disponible. Elige otro horario.', 409, 'slot-unavailable');
  return { barberId, startsAt, endsAt };
}

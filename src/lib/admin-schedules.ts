import { z } from 'zod';
import { audit } from './bookings';
import { serialized, type Db } from './db';
import { atLocal, addDays, dayKey, minuteLocal, MINUTE, validDay } from './dates';
import { intervalSchema, scheduleFor, expireHolds } from './schedule';
import { permittedBarbers } from './rules';
import { Problem } from './problem';

const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/);
export function parseTime(raw: string) {
  const [hour, minute] = time.parse(raw).split(':').map(Number);
  return hour * 60 + minute;
}

export function parseIntervals(value: string) {
  return value.trim() ? value.trim().split(/[,\n]+/).filter(text => text.trim()).map(row => {
    const [start, end, extra] = row.trim().split(/\s*[-–]\s*/);
    if (!start || !end || extra) throw new Problem('Usa intervalos como 10:00–14:00, 15:00–19:00.');
    return intervalSchema.parse({ startMinute: parseTime(start), endMinute: parseTime(end) });
  }) : [];
}

export const weeklyHours = (data: FormData) =>
  Array.from({ length: 7 }, (_, weekday) => parseIntervals(String(data.get(`hours${weekday}`) ?? ''))
    .map(interval => ({ ...interval, weekday }))).flat();

async function scheduleConflicts(tx: Db, now: Date, barberId?: string | null, from?: Date, through?: Date) {
  const bookings = await tx.appointment.findMany({ where: {
    barberId: barberId || undefined, status: { in: ['CONFIRMED','HELD'] },
    endsAt: { gt: from ? new Date(+from - 120 * MINUTE) : now },
    startsAt: through ? { lt: new Date(+through + 120 * MINUTE) } : undefined,
  }, select: { id: true, reference: true, barberId: true, startsAt: true, durationMinutes: true, preparationMinutes: true, cleanupMinutes: true },
  orderBy: { startsAt: 'asc' } });
  if (!bookings.length) return [];
  const days = bookings.map(booking => dayKey(booking.startsAt)).sort();
  const schedule = await scheduleFor(tx, days[0], days.at(-1)!, { barberId: barberId || undefined });
  schedule.appointments = [];
  return bookings.filter(booking => !permittedBarbers(schedule, dayKey(booking.startsAt), minuteLocal(booking.startsAt),
    booking.durationMinutes, now, new Date(0), { ...booking, startIntervalMinutes: 15 }).includes(booking.barberId));
}

export async function changeSchedule(data: FormData, actor: string) {
  const kind = z.enum(['weekly', 'exception', 'block', 'deleteBlock', 'deleteException']).parse(data.get('operation'));
  const barberId = z.uuid().nullish().parse(data.get('barberId') || null);
  return serialized(async (tx, now) => {
    await expireHolds(tx, now);
    const before = new Set(kind === 'weekly' ? (await scheduleConflicts(tx, now, barberId)).map(booking => booking.id) : []);
    let from: Date | undefined;
    let through: Date | undefined;
    let target = barberId || undefined;
    if (kind === 'weekly') {
      const values = weeklyHours(data);
      const unique = Array.from(new Map(values.map(row => [`${row.weekday}:${row.startMinute}:${row.endMinute}`, row])).values());
      if (barberId) {
        await tx.barber.update({ where: { id: barberId }, data: { inheritBusinessHours: data.get('inheritBusinessHours') === 'on' } });
        await tx.barberWorkingHours.deleteMany({ where: { barberId } });
        await tx.barberWorkingHours.createMany({ data: unique.map(row => ({ ...row, barberId })) });
      } else {
        await tx.businessHours.deleteMany();
        await tx.businessHours.createMany({ data: unique });
      }
    } else if (kind === 'exception') {
      const date = z.string().refine(validDay).parse(data.get('date'));
      const intervals = parseIntervals(String(data.get('intervals') ?? ''));
      const label = z.string().trim().max(100).parse(data.get('label'));
      const scope = barberId ?? 'business';
      const row = await tx.scheduleException.upsert({ where: { scope_date: { scope, date } }, create: { scope, date, barberId, intervals, label }, update: { intervals, label } });
      from = atLocal(date, 0); through = atLocal(addDays(date, 1), 0); target = row.id;
    } else if (kind === 'block') {
      const startDay = z.string().refine(validDay).parse(data.get('startDay'));
      const endDay = z.string().refine(validDay).parse(data.get('endDay'));
      from = atLocal(startDay, parseTime(String(data.get('startTime'))));
      through = atLocal(endDay, parseTime(String(data.get('endTime'))));
      if (from >= through || through <= now) throw new Problem('El bloqueo debe terminar después del inicio y seguir vigente.');
      const row = await tx.blockedPeriod.create({ data: {
        barberId, startsAt: from, endsAt: through,
        kind: z.enum(['BREAK','HOLIDAY','VACATION','DAY_OFF','MANUAL']).parse(data.get('kind')),
        label: z.string().trim().max(100).parse(data.get('label')),
      } });
      target = row.id;
    } else if (kind === 'deleteBlock') {
      target = z.uuid().parse(data.get('id'));
      await tx.blockedPeriod.deleteMany({ where: { id: target } });
    } else {
      target = z.uuid().parse(data.get('id'));
      const prior = await tx.scheduleException.findUnique({ where: { id: target } });
      if (prior) {
        from = atLocal(prior.date, 0); through = atLocal(addDays(prior.date, 1), 0);
        await tx.scheduleException.delete({ where: { id: target } });
      }
    }
    await audit(tx, actor, `schedule.${kind}`, target);
    if (kind === 'deleteBlock') return [];
    return (await scheduleConflicts(tx, now, barberId, from, through))
      .filter(booking => !before.has(booking.id)).map(({ id, reference }) => ({ id, reference }));
  });
}

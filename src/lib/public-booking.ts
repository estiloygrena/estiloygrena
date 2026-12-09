import type { Service } from '@/generated/prisma/client';
import { offer } from './bookings';
import { paymentAvailable } from './config';
import { addDays, dayKey } from './dates';
import { db } from './db';
import { dayInput, hourInput, monthAvailability } from './schedule';
import type { publicContent } from './settings';

type BookingSettings = Awaited<ReturnType<typeof publicContent>>['settings'];
type BarberChoice = { id: string; name: string };
export type BookingOption = { id: string; name: string; description: string; price: number; duration: number;
  online: boolean; shop: boolean; due: number; barbers: BarberChoice[] };
export type BookingPreset = { serviceId?: string; barberId?: string; slot?: { day: string; minute?: number }; changed?: boolean };

type BookableService = Service & { barbers: { barber: BarberChoice }[] };

export function bookingOptions(services: BookableService[], settings: BookingSettings): BookingOption[] {
  if (!settings.bookingEnabled) return [];
  const online = settings.onlineEnabled && paymentAvailable();
  return services.flatMap(service => {
    if (!service.active || service.consultationOnly || service.priceCents === null || !service.barbers.length) return [];
    const methods = offer(service, settings, online);
    if (!methods.shop && !methods.online) return [];
    return [{ id: service.id, name: service.name, description: service.description, price: service.priceCents,
      duration: service.durationMinutes, ...methods, barbers: service.barbers.map(row => row.barber) }];
  });
}

export async function readBookingOptions(settings: BookingSettings) {
  if (!process.env.DATABASE_URL || !settings.bookingEnabled) return [];
  try {
    const services = await db().service.findMany({
      where: { active: true, consultationOnly: false, priceCents: { not: null }, barbers: { some: { barber: { active: true } } } },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      include: { barbers: { where: { barber: { active: true } }, select: { barber: { select: { id: true, name: true } } }, orderBy: { barber: { name: 'asc' } } } },
    });
    return bookingOptions(services, settings);
  } catch {
    console.error('Booking catalog temporarily unavailable');
    return [];
  }
}

export async function bookingPreset(query: Record<string, string | string[] | undefined>, options: BookingOption[], settings: BookingSettings): Promise<BookingPreset> {
  const service = options.find(option => option.id === query.servicio);
  if (!service) return {};
  const barberId = service.barbers.find(barber => barber.id === query.barbero)?.id;
  const selection = { serviceId: service.id, barberId };
  if (query.fecha === undefined && query.hora === undefined) return selection;

  const day = dayInput.safeParse(query.fecha);
  const minute = hourInput.safeParse(query.hora);
  const now = new Date();
  const today = dayKey(now);
  if (!day.success || day.data < today || day.data > addDays(today, settings.bookingHorizon)) return { ...selection, changed: true };
  if (!minute.success || (query.barbero && !barberId)) return { ...selection, slot: { day: day.data }, changed: true };
  try {
    const month = await db().$transaction(tx => monthAvailability(tx, now, day.data.slice(0, 7), service.id, barberId,
      { ...settings, durationMinutes: service.duration }), { isolationLevel: 'RepeatableRead', timeout: 8_000 });
    if (month.days.some(entry => entry.day === day.data && entry.times.includes(minute.data))) {
      return { ...selection, slot: { day: day.data, minute: minute.data } };
    }
  } catch { /* The reservation calendar can retry the authoritative availability read. */ }
  return { ...selection, slot: { day: day.data }, changed: true };
}

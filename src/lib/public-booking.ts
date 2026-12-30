import type { Service } from '@/generated/prisma/client';
import { cache } from 'react';
import { connection } from 'next/server';
import { offer } from './bookings';
import { paymentAvailable, securitySecret } from './config';
import { addDays, dayKey } from './dates';
import { db } from './db';
import { demoMode } from './demo-config';
import { reportOperation } from './operations';
import { dayInput, hourInput, monthAvailability } from './schedule';
import { operationalSettings } from './settings';

type BookingSettings = Awaited<ReturnType<typeof operationalSettings>>;
type BarberChoice = { id: string; name: string };
export type BookingOption = { id: string; name: string; description: string; price: number; duration: number;
  online: boolean; full: boolean; shop: boolean; due: number; barbers: BarberChoice[] };
export type BookingPreset = { serviceId?: string; barberId?: string; slot?: { day: string; minute?: number }; changed?: boolean };

type BookableService = Service & { barbers: { barber: BarberChoice }[] };

function bookingOptions(services: BookableService[], settings: BookingSettings): BookingOption[] {
  if (!settings.bookingEnabled) return [];
  const online = settings.onlineEnabled && paymentAvailable();
  return services.flatMap(service => {
    if (!service.active || service.consultationOnly || service.priceCents === null || !service.barbers.length) return [];
    const methods = offer(service, settings, online);
    if (!methods.shop && !methods.online && !methods.full) return [];
    return [{ id: service.id, name: service.name, description: service.description, price: service.priceCents,
      duration: service.durationMinutes, online: methods.online, full: methods.full, due: methods.due, shop: methods.shop, barbers: service.barbers.map(row => row.barber) }];
  });
}

export const bookingNotice = {
  paused: 'Por ahora no aceptamos citas en línea.',
  empty: 'No hay servicios disponibles para reservar en línea.',
  unavailable: 'No se pudieron cargar los horarios. Intenta de nuevo más tarde.',
  demo: 'La agenda de prueba requiere la base de datos local.',
} as const;

type PublicBooking = { status: 'open'; settings: BookingSettings; options: BookingOption[] }
  | { status: keyof typeof bookingNotice; options: [] };

export const publicBooking = cache(async (): Promise<PublicBooking> => {
  await connection();
  if (!process.env.DATABASE_URL && demoMode()) return { status: 'demo', options: [] };
  try {
    const settings = await operationalSettings();
    if (!settings.bookingEnabled) return { status: 'paused', options: [] };
    securitySecret();
    const services = await db().service.findMany({
      where: { active: true, consultationOnly: false, priceCents: { not: null }, barbers: { some: { barber: { active: true } } } },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      include: { barbers: { where: { barber: { active: true } }, select: { barber: { select: { id: true, name: true } } }, orderBy: { barber: { name: 'asc' } } } },
    });
    const options = bookingOptions(services, settings);
    return options.length ? { status: 'open', settings, options } : { status: 'empty', options: [] };
  } catch (error) {
    reportOperation('booking.read', error);
    return { status: 'unavailable', options: [] };
  }
});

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
  } catch (error) {
    reportOperation('booking.preset', error);
  }
  return { ...selection, slot: { day: day.data }, changed: true };
}

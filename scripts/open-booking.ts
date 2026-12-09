import './load-env.mjs';
import { configuredSchema, runtimeDatabaseUrl } from '../src/lib/database-config';
import { db, serialized } from '../src/lib/db';
import { audit, offer } from '../src/lib/bookings';
import { securitySecret } from '../src/lib/config';

let connected = false;
async function openBooking() {
  if (configuredSchema() !== 'estilo' || !new URL(runtimeDatabaseUrl()).hostname.endsWith('.neon.tech')) {
    throw new Error('This operation requires the operational Neon schema estilo.');
  }
  securitySecret();
  connected = true;
  return serialized(async tx => {
    if (await tx.adminAuditLog.findFirst({ where: { action: 'settings.open-booking.bootstrap' }, select: { id: true } })) {
      return 'Booking was already initialized. The current settings were kept.';
    }
    const config = await tx.businessSettings.findUniqueOrThrow({ where: { id: 1 } });
    const hours = await tx.businessHours.findMany();
    const services = (await tx.service.findMany({ where: { active: true, consultationOnly: false, priceCents: { not: null } },
      include: { barbers: { where: { barber: { active: true, hours: { some: {} } } }, select: { barberId: true } } } }))
      .filter(service => offer(service, { ...config, allowInShop: true }, false).shop);
    if (!hours.length || !services.length) throw Error('Verified opening hours and a bookable in-person service are required.');
    if (await tx.barber.count() === 0) {
      await tx.barber.create({ data: {
        name: config.name, active: true, inheritBusinessHours: true,
        hours: { createMany: { data: hours.map(({ weekday, startMinute, endMinute }) => ({ weekday, startMinute, endMinute })) } },
        services: { createMany: { data: services.map(({ id }) => ({ serviceId: id })) } },
      } });
    } else if (!services.some(service => service.barbers.length)) {
      throw Error('Existing staff profiles need an eligible service and schedule.');
    }
    await tx.businessSettings.update({ where: { id: 1 }, data: { bookingEnabled: true, allowInShop: true, onlineEnabled: false, startIntervalMinutes: 30 } });
    await audit(tx, 'initialization', 'settings.open-booking.bootstrap', '1');
    return `Public booking is open for ${services.length} eligible in-person services.`;
  });
}

openBooking().then(console.log).catch(error => {
  console.error('Booking initialization failed:', error instanceof Error && !('clientVersion' in error) ? error.message : 'database operation');
  process.exitCode = 1;
}).finally(() => connected ? db().$disconnect() : undefined);

import { randomBytes, randomUUID } from 'node:crypto';
import { requireDemoDatabase } from '../src/lib/demo-config';
import { brand, businessHours, initialPhotos, specialties } from '../src/lib/brand';
import { slugFromName } from '../src/lib/catalog-slug';
import { demoBarbers, demoHaircuts, demoServices } from '../src/lib/demo-fixtures';
import { addDays, atLocal, dayKey, weekday } from '../src/lib/dates';
import { serialized, db } from '../src/lib/db';
import { defaults } from '../src/lib/settings';
import { sha256 } from '../src/lib/security';

async function seed() {
  requireDemoDatabase(process.env.DATABASE_URL);
  await serialized(async (tx, now) => {
    if (!await tx.businessSettings.findUnique({ where: { id: 1 } })) {
      await tx.businessSettings.create({ data: { ...defaults, address: brand.address, bookingEnabled: true, onlineEnabled: true,
        allowInShop: true, minimumNoticeMinutes: 60, cancellationMinutes: 0, rescheduleMinutes: 0,
        paidCancellation: 'El importe mostrado es parte de una simulación.' } });
      for (const [position, photo] of initialPhotos.entries()) {
        await tx.galleryImage.upsert({ where: { localPath: photo.src }, update: {}, create: {
          localPath: photo.src, alt: photo.alt, focalX: photo.x, focalY: photo.y, position,
        } });
      }
      for (const barber of demoBarbers) {
        await tx.barber.create({ data: { ...barber, active: true, hours: { createMany: { data: businessHours } } } });
      }
      for (const service of demoServices) {
        const { id, name, slug, description, details, preparation, priceCents, policy, depositCents, allowShopAlternative, featured, position, barbers } = service;
        await tx.service.create({ data: { id, name, slug, description, details, preparation, priceCents, policy, depositCents, allowShopAlternative,
          featured, position, active: true, barbers: { createMany: { data: barbers.map(({ barber }) => ({ barberId: barber.id })) } } } });
      }
      const styles = await tx.haircutStyle.findMany({ where: { slug: { in: specialties.map(slugFromName) } }, 
        orderBy: { position: 'asc' }, include: { cover: { include: { asset: true } }, gallery: { include: { image: { include: { asset: true } } } }, services: true, related: true } });
      for (const style of demoHaircuts(styles)) {
        await tx.haircutStyle.update({ where: { id: style.id }, data: { description: style.description, featured: style.featured,
          services: { createMany: { data: style.services, skipDuplicates: true } } } });
      }
    }

    // Keep sample appointments in the future without changing existing appointments or an edited schedule.
    const first = demoServices[0];
    const service = await tx.service.findUnique({ where: { id: first.id }, include: { barbers: { include: { barber: { include: { hours: true } } } } } });
    if (!service?.active || service.priceCents === null || service.durationMinutes !== 60) return;
    const today = dayKey(now);
    const hours = await tx.businessHours.findMany();
    for (const [index, { barber }] of service.barbers.entries()) {
      if (!barber.active) continue;
      const day = addDays(today, index + 2);
      const startMinute = 660;
      const fits = (row: typeof hours[number]) => row.weekday === weekday(day) && row.startMinute <= startMinute && row.endMinute >= startMinute + 60;
      if (!hours.some(fits) || !barber.hours.some(fits)) continue;
      const startsAt = atLocal(day, startMinute);
      const endsAt = atLocal(day, startMinute + 60);
      const idempotencyHash = sha256(`demo-fixture:${barber.id}:${day}`);
      if (await tx.appointment.findFirst({ where: { OR: [{ idempotencyHash }, { barberId: barber.id, startsAt: { lt: endsAt },
        endsAt: { gt: startsAt }, status: { in: ['HELD','CONFIRMED','COMPLETED','NO_SHOW'] } }] } })) continue;
      if (await tx.blockedPeriod.findFirst({ where: { OR: [{ barberId: null }, { barberId: barber.id }],
        startsAt: { lt: endsAt }, endsAt: { gt: startsAt } } })) continue;
      await tx.appointment.create({ data: { source: 'ADMIN', status: 'CONFIRMED', paymentStatus: 'UNPAID', startsAt, endsAt,
        idempotencyHash, requestHash: sha256(randomUUID()), tokenHash: sha256(randomBytes(32)), reference: `DEMO-${day}-${index + 1}`,
        barberId: barber.id, serviceId: service.id, serviceName: service.name, durationMinutes: 60,
        priceCents: service.priceCents, requiredCents: 0, customerName: index ? 'Marisol (ejemplo)' : 'Ángel (ejemplo)', phone: '8110000000' } });
    }
  });
  console.log('Local demo catalog and appointments are ready.');
}

seed().catch(error => { console.error(error.message); process.exitCode = 1; })
  .finally(() => { if (!process.exitCode) return db().$disconnect(); });

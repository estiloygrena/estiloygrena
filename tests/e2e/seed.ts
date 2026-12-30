import { db } from '../../src/lib/db';
import { initialPhotos } from '../../src/lib/brand';
import { defaults } from '../../src/lib/settings';

const url = process.env.DATABASE_URL;
if (!url || !/^\/estilo_e2e(?:[-_]\w+)?$/.test(new URL(url).pathname)) throw Error('Use a dedicated estilo_e2e database.');
const barberId = 'db443208-6686-4c77-bc89-2b733d8e8a7d';
const shopId = 'cde829d1-46b4-492a-b311-4ce61d3d6fdf';
const onlineId = '340cf8b7-b372-4c49-ae86-12700feeae99';
const hours = Array.from({ length: 7 }, (_, weekday) => ({ weekday, startMinute: 540, endMinute: 1200 }));

async function seed() {
  const business = { customerWhatsApp: true, bookingEnabled: true, allowInShop: true, onlineEnabled: true, cancellationMinutes: 0, rescheduleMinutes: 0 };
  await db().businessSettings.upsert({ where: { id: 1 }, create: { ...defaults, ...business }, update: business });
  // The initial migration also installs the regular salon hours. Use one consistent test interval.
  await db().businessHours.updateMany({ where: { startMinute: { in: [660,720] } }, data: { startMinute: 540, endMinute: 1200 } });
  await db().businessHours.createMany({ data: hours, skipDuplicates: true });
  for (const [position, photo] of initialPhotos.entries()) {
    await db().galleryImage.upsert({ where: { localPath: photo.src }, update: { alt: photo.alt, active: true, portfolio: true }, create: {
      localPath: photo.src, alt: photo.alt, focalX: photo.x, focalY: photo.y, position,
    } });
  }
  for (const [id, slug, name, policy, depositCents] of [
    [shopId, 'corte-de-prueba', 'Corte de prueba', 'IN_SHOP', null], [onlineId, 'servicio-con-anticipo', 'Servicio con anticipo', 'PERCENT', null],
  ] as const) {
    const values = { slug, name, policy, allowFullAlternative: id === onlineId, allowShopAlternative: id === onlineId, depositCents, depositPercent: id === onlineId ? 30 : null, active: true, priceCents: id === onlineId ? 35000 : 42000, durationMinutes: 60,
      description: '', details: '', preparation: '', coverGalleryId: null, featured: false };
    await db().service.upsert({ where: { id }, update: values, create: { id, ...values } });
  }
  await db().barber.upsert({ where: { id: barberId }, update: { active: true }, create: { id: barberId, name: 'Barbero de prueba', active: true } });
  await db().barberWorkingHours.createMany({ data: hours.map(row => ({ ...row, barberId })), skipDuplicates: true });
  await db().barberService.createMany({ data: [shopId, onlineId].map(serviceId => ({ serviceId, barberId })), skipDuplicates: true });
}
seed().finally(() => db().$disconnect()).catch(error => { console.error(error instanceof Error ? error.name : 'Seed failed'); process.exitCode = 1; });

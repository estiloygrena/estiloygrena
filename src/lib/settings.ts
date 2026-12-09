import { unstable_cache } from 'next/cache';
import { connection } from 'next/server';
import { cache } from 'react';
import { brand, businessHours, collageOrder, initialPhotos, specialties } from './brand';
import { db, type Db } from './db';
import { sha256 } from './security';
import { catalogOrder, haircutCatalog, photoFromGallery, serviceCatalog, type CatalogHaircut, type CatalogService } from './catalog';
import { slugFromName } from './catalog-slug';
import { demoMode } from './demo-config';
import { demoHaircuts, demoServices } from './demo-fixtures';
import { configuredSchema } from './database-config';
import { ConfigurationError, reportOperation } from './operations';

export const defaults = {
  ...brand, id: 1, logoId: null, bookingEnabled: false, allowInShop: false, onlineEnabled: false,
  defaultPolicy: 'IN_SHOP' as const, depositCents: 0, depositPercent: 0, bookingHorizon: 30,
  startIntervalMinutes: 60, preparationMinutes: 0, cleanupMinutes: 0,
  minimumNoticeMinutes: 120, holdMinutes: 15, cancellationMinutes: 1440, rescheduleMinutes: 1440,
  allowReschedule: true, paidCancellation: 'El equipo de la barbería revisará si corresponde un reembolso.',
};

export async function settings(tx: Db = db()) {
  return await tx.businessSettings.findUnique({ where: { id: 1 } }) ?? defaults;
}

export async function operationalSettings(tx: Db = db()) {
  const config = await tx.businessSettings.findUnique({ where: { id: 1 } });
  if (!config) throw new ConfigurationError('BusinessSettings', 'Initialize the business settings in the application schema.');
  return config;
}

const originals = collageOrder.map(id => initialPhotos[id - 1]);
const baseline = { settings: { ...defaults, logo: null }, hours: businessHours, services: [] as CatalogService[],
  haircuts: [] as CatalogHaircut[], photos: initialPhotos, collage: originals };
const standaloneHaircuts: CatalogHaircut[] = specialties.map((name, position) => ({
  id: slugFromName(name), slug: slugFromName(name), name, position, active: true, featured: false,
  description: '', details: '', coverId: null, cover: null, gallery: [], services: [], related: [],
  createdAt: new Date(0), updatedAt: new Date(0),
}));
async function readPublicContent() {
  const [configured, hours, services, haircuts, gallery] = await Promise.all([
    db().businessSettings.findUnique({ where: { id: 1 }, include: { logo: true } }),
    db().businessHours.findMany({ orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }] }),
    db().service.findMany({ where: { active: true }, orderBy: [...catalogOrder], include: serviceCatalog }),
    db().haircutStyle.findMany({ where: { active: true }, orderBy: [...catalogOrder], include: haircutCatalog }),
    db().galleryImage.findMany({ orderBy: [{ featured: 'desc' }, { position: 'asc' }, { id: 'asc' }], include: { asset: true } }),
  ]);
  const photos = gallery.length ? gallery.flatMap(row => photoFromGallery(row) ?? []) : initialPhotos;
  const collage = originals.map(photo => {
    const focal = gallery.find(item => item.localPath === photo.src && item.active && item.collage);
    return focal ? { ...photo, x: focal.focalX, y: focal.focalY } : photo;
  });
  const extraPhotos = photos.filter(photo => photo.collage && !photo.fallback && !photo.src.startsWith('/images/'));
  return { settings: configured ?? baseline.settings, hours, services, haircuts, photos, collage: [...collage, ...extraPhotos] };
}

export const publicContent = cache(async () => {
  await connection();
  if (!process.env.DATABASE_URL) return demoMode()
    ? { ...baseline, services: demoServices, haircuts: demoHaircuts(standaloneHaircuts) }
    : { ...baseline, haircuts: standaloneHaircuts };
  try {
    return await unstable_cache(readPublicContent, ['eg-public-content-v8', configuredSchema(), sha256(process.env.DATABASE_URL)],
      { tags: ['public-content'], revalidate: 60 })();
  } catch (error) {
    reportOperation('catalog.read', error);
    return baseline;
  }
});

import './load-env.mjs';
import { initialPhotos } from '../src/lib/brand';
import { db } from '../src/lib/db';
import { defaults } from '../src/lib/settings';

async function initialize() {
  await db().businessSettings.upsert({ where: { id: 1 }, create: defaults, update: {} });
  for (const [position, photo] of initialPhotos.entries()) {
    await db().galleryImage.upsert({ where: { localPath: photo.src }, update: {}, create: {
      localPath: photo.src, alt: photo.alt, focalX: photo.x, focalY: photo.y, position, collage: false,
    } });
  }
}
initialize().then(() => console.log('Business settings and local photos initialized.')).catch(error => {
  console.error('Initialization failed:', error instanceof Error ? error.name : 'Unknown');
  process.exitCode = 1;
}).finally(() => db().$disconnect());

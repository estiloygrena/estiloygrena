import './load-env.mjs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { db } from '../src/lib/db';
import { initialPhotos } from '../src/lib/brand';
import { uploadBuffer } from '../src/lib/media';
import { sha256 } from '../src/lib/security';

async function run() {
  for (const [position, photo] of initialPhotos.entries()) {
    const existing = await db().galleryImage.findUnique({ where: { localPath: photo.src }, select: { assetId: true, active: true } });
    if (existing && (existing.assetId || !existing.active)) continue;
    const buffer = await readFile(join(process.cwd(), 'public', photo.src.slice(1)));
    const asset = await uploadBuffer(buffer, sha256(buffer));
    await db().galleryImage.upsert({ where: { localPath: photo.src }, create: {
      localPath: photo.src, assetId: asset.id, alt: photo.alt, focalX: photo.x, focalY: photo.y, position,
    }, update: {} });
    await db().galleryImage.updateMany({
      where: { localPath: photo.src, assetId: null, active: true },
      data: { assetId: asset.id },
    });
  }
}
run().then(() => console.log('Initial photos available in R2. Existing gallery choices and local files were kept.')).catch(error => {
  console.error('Migration failed:', error instanceof Error ? error.name : 'Unknown');
  process.exitCode = 1;
}).finally(() => db().$disconnect());

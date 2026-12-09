import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { mediaAvailable } from './config';
import { db } from './db';
import { Problem } from './problem';
import { demoMode, requireDemoDatabase } from './demo-config';
import { deleteR2Object, putR2Webp, r2Storage } from './r2';

const maxBytes = 3_700_000;
const dimensions = 7000;
const pixels = 28_000_000;
const grace = 24 * 3_600_000;

export async function prepareImage(buffer: Buffer) {
  if (!buffer.length || buffer.length > maxBytes) throw new Problem('La foto debe pesar menos de 3.7 MB.');
  const jpeg = buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const png = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]));
  const webp = buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (!jpeg && !png && !webp) throw new Problem('Sube una foto JPEG, PNG o WebP.');
  try {
    const image = sharp(buffer, { limitInputPixels: pixels, failOn: 'warning' });
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height || metadata.width > dimensions || metadata.height > dimensions ||
      (metadata.pages ?? 1) > 1 || !['jpeg','png','webp'].includes(metadata.format)) {
      throw new Problem('La foto excede las dimensiones permitidas o contiene animación.');
    }
    return image.rotate().resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true })
      .grayscale().webp({ quality: 82 }).toBuffer({ resolveWithObject: true }).catch(() => {
        throw new Problem('No pudimos leer la foto.');
      });
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem('No pudimos leer la foto.');
  }
}

export async function upload(file: File, deterministicKey?: string) {
  if (!file.size || file.size > maxBytes) throw new Problem('La foto debe pesar menos de 3.7 MB.');
  return uploadBuffer(Buffer.from(await file.arrayBuffer()), deterministicKey);
}

export async function uploadBuffer(buffer: Buffer, deterministicKey?: string) {
  if (demoMode()) {
    requireDemoDatabase(process.env.DATABASE_URL);
    const { data, info } = await prepareImage(buffer);
    const id = randomUUID();
    return db().mediaAsset.upsert({ where: { objectKey: `demo/${deterministicKey || id}.webp` }, update: {}, create: {
      id, objectKey: `demo/${deterministicKey || id}.webp`, url: `/api/demo/media/${id}`, width: info.width, height: info.height,
      ready: true, demo: { create: { data } },
    } });
  }
  const { publicBase } = r2Storage();
  const { data, info } = await prepareImage(buffer);
  const objectKey = `media/${deterministicKey || randomUUID()}.webp`;
  const url = `${publicBase}/${objectKey}`;
  const asset = await db().mediaAsset.upsert({ where: { objectKey }, create: {
    objectKey, url, width: info.width, height: info.height,
  }, update: {} });
  if (asset.ready) return asset;
  await putR2Webp(objectKey, data, asset.id);
  return db().mediaAsset.update({ where: { id: asset.id }, data: { ready: true, url } });
}

export async function cleanOrphans(limit = 25) {
  if (!mediaAvailable()) return 0;
  const where = { createdAt: { lt: new Date(Date.now() - grace) }, gallery: { none: {} }, services: { none: {} },
    barbers: { none: {} }, logos: { none: {} } };
  if (demoMode()) {
    const local = { ...where, demo: { isNot: null } };
    const rows = await db().mediaAsset.findMany({ where: local, select: { id: true }, take: limit });
    return (await db().mediaAsset.deleteMany({ where: { ...local, id: { in: rows.map(item => item.id) } } })).count;
  }
  const managed = { ...where, objectKey: { startsWith: 'media/' } };
  const rows = await db().mediaAsset.findMany({ where: managed, select: { id: true, objectKey: true }, take: limit });
  let removed = 0;
  for (const row of rows) {
    await db().$transaction(async tx => {
      const deleted = await tx.mediaAsset.deleteMany({ where: { ...managed, id: row.id } });
      if (!deleted.count) return;
      await deleteR2Object(row.objectKey);
      removed += 1;
    }, { timeout: 6500 });
  }
  return removed;
}

import './load-env.mjs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { configuredSchema, migrationDatabaseUrl } from '../src/lib/database-config';
import { initialPhotos } from '../src/lib/brand';
import { defaults } from '../src/lib/settings';
import { mediaConfig } from '../src/lib/config';

const knownHistory = [
  '20260923000000_init:a208033353b6159a100ee3f6689c885748b5004a798ceac9a0b082a01946bae0',
  '20260924000000_service_quote_pricing:bb557ea213547bc791bf7e0be02f10114ce97ea5bb86d5fde42eafea8d9ac494',
  '20260926000000_update_business_address:27acc089a50b105e9eb8e4b2510ff78002bf5d91623d635370a004381f12ecd0',
];
type OldService = { name: string; slug: string; description: string; priceCents: number | null; durationMinutes: number;
  isActive: boolean; displayOrder: number; imageKey: string | null; imageUrl: string | null;
  pricingType: 'FIXED' | 'QUOTE'; quoteLabel: string | null };
type OldImage = { objectKey: string; url: string; alt: string | null; width: number; height: number; isActive: boolean; displayOrder: number };

function safeUrl(value: string | undefined, fallback: string, hosts: string[]) {
  const url = URL.parse(value || '');
  return url && url.protocol === 'https:' && hosts.includes(url.hostname) && !url.username && !url.password && !url.port
    ? url.href : fallback;
}

async function run() {
  const connectionString = migrationDatabaseUrl();
  const storage = mediaConfig();
  if (!connectionString || configuredSchema() !== 'estilo' || !storage ||
      !new URL(connectionString).hostname.endsWith('.neon.tech')) {
    throw Error('Requires the configured Neon target schema estilo and R2.');
  }
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 1 }, { schema: 'estilo' }) });
  try {
    const report = await client.$transaction(async tx => {
      await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(321681)`;
      if (await tx.adminAuditLog.findFirst({ where: { actor: 'migration', action: 'legacy.catalog.import' }, select: { id: true } })) {
        return 'Legacy catalog already imported.';
      }
      const history = await tx.$queryRaw<{ signature: string }[]>`
        SELECT migration_name || ':' || checksum AS signature FROM public."_prisma_migrations"
        WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY started_at
      `;
      if (history.map(row => row.signature).join() !== knownHistory.join()) throw Error('Unexpected legacy migration history.');
      const [historical] = await tx.$queryRaw<{ n: number }[]>`
        SELECT ((SELECT count(*) FROM public."Appointment") + (SELECT count(*) FROM public."PaymentEvent") +
        (SELECT count(*) FROM public."ScheduleException") + (SELECT count(*) FROM public."BlockedPeriod"))::int AS n
      `;
      if (historical.n !== 0) throw Error('Legacy booking or financial records require a separate mapping.');
      if (await tx.service.count() || await tx.galleryImage.count() || await tx.businessSettings.count()) {
        throw Error('Target content already exists. Import stopped to preserve it.');
      }

      const services = await tx.$queryRaw<OldService[]>`SELECT name, slug, description, "priceCents", "durationMinutes",
        "isActive", "displayOrder", "imageKey", "imageUrl", "pricingType", "quoteLabel" FROM public."Service" ORDER BY "displayOrder", id`;
      const pictures = await tx.$queryRaw<OldImage[]>`SELECT "objectKey", url, alt, width, height, "isActive", "displayOrder"
        FROM public."GalleryImage" ORDER BY "displayOrder", id`;
      const metadata = new Map((await tx.$queryRaw<{ key: string; value: string }[]>`
        SELECT key, value FROM public."SiteSetting"`).map(row => [row.key, row.value]));

      if (pictures.length !== initialPhotos.length) throw Error('Legacy gallery does not match the bundled portfolio.');
      const assets = new Map<string, { id: string; url: string }>();
      for (const picture of pictures) {
        const photo = initialPhotos.find(item => picture.objectKey === `gallery/${item.src.slice('/images/'.length)}`);
        if (!photo || picture.url !== `${storage.publicBase}/${picture.objectKey}` || picture.width < 1 || picture.height < 1) {
          throw Error('Legacy image reference did not match the verified R2 gallery.');
        }
        const asset = await tx.mediaAsset.create({ data: { objectKey: picture.objectKey, url: picture.url,
          width: picture.width, height: picture.height, ready: true } });
        assets.set(picture.objectKey, asset);
        await tx.galleryImage.create({ data: { assetId: asset.id, localPath: photo.src, alt: picture.alt?.trim() || photo.alt,
          focalX: photo.x, focalY: photo.y, position: picture.displayOrder, active: picture.isActive, portfolio: true } });
      }

      for (const row of services) {
        const image = row.imageKey ? assets.get(row.imageKey) : null;
        if ((row.imageKey || row.imageUrl) && (!image || row.imageUrl !== image.url)) throw Error('Unexpected legacy service image.');
        await tx.service.create({ data: { name: row.name, slug: row.slug, description: row.description, priceCents: row.priceCents,
          durationMinutes: row.durationMinutes, position: row.displayOrder, active: row.isActive, policy: 'IN_SHOP',
          consultationOnly: row.pricingType === 'QUOTE', details: row.quoteLabel || '', imageId: image?.id } });
      }
      const rawPhone = metadata.get('whatsappNumber')?.replace(/\D/g, '') ?? '';
      const phone = /^(?:521?)?\d{10}$/.test(rawPhone) ? `+52${rawPhone.slice(-10)}` : defaults.phone;
      await tx.businessSettings.create({ data: { ...defaults, allowInShop: true,
        name: metadata.get('salonName')?.trim() || defaults.name,
        description: metadata.get('tagline')?.trim() || defaults.description, phone,
        instagram: safeUrl(metadata.get('instagramUrl'), defaults.instagram, ['www.instagram.com', 'instagram.com']),
        directions: safeUrl(metadata.get('googleMapsUrl'), defaults.directions, ['www.google.com', 'maps.google.com', 'maps.app.goo.gl']),
      } });
      await tx.adminAuditLog.create({ data: { actor: 'migration', action: 'legacy.catalog.import' } });
      return `Imported ${services.length} services and linked ${pictures.length} existing photographs. Legacy tables remain in public.`;
    }, { isolationLevel: 'RepeatableRead', timeout: 45000 });
    console.log(report);
  } finally { await client.$disconnect(); }
}
run().catch(error => {
  console.error('Legacy import failed:', error instanceof Error && !('clientVersion' in error) ? error.message : 'database operation');
  process.exitCode = 1;
});

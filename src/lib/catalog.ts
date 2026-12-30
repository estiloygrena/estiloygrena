import type { Prisma } from '@/generated/prisma/client';
import type { Photo } from './brand';

export const catalogOrder = [{ featured: 'desc' }, { position: 'asc' }, { name: 'asc' }] as const;
const media = { include: { asset: true } } as const;
export const serviceCatalog = {
  image: true,
  coverGallery: media,
  gallery: { include: { image: media }, orderBy: { position: 'asc' } },
  haircuts: { select: { haircutId: true } },
  barbers: { where: { barber: { active: true } }, select: { barber: { select: { id: true, name: true } } }, orderBy: { barber: { name: 'asc' } } },
} satisfies Prisma.ServiceInclude;

export const haircutCatalog = {
  cover: media,
  gallery: { include: { image: media }, orderBy: { position: 'asc' } },
  services: { select: { serviceId: true } },
  related: { select: { relatedId: true } },
} satisfies Prisma.HaircutStyleInclude;

export type CatalogService = Prisma.ServiceGetPayload<{ include: typeof serviceCatalog }>;
export type CatalogHaircut = Prisma.HaircutStyleGetPayload<{ include: typeof haircutCatalog }>;
type GalleryMedia = NonNullable<CatalogHaircut['cover']>;

export function photoFromGallery(row: GalleryMedia | null): Photo | undefined {
  if (!row?.active) return;
  const src = row.asset?.ready ? row.asset.url : row.localPath;
  if (!src) return;
  return { id: row.id, src, width: row.asset?.width, height: row.asset?.height, fallback: row.localPath ?? undefined, alt: row.alt, caption: row.caption, featured: row.featured,
    x: row.focalX, y: row.focalY, portfolio: row.portfolio, collage: row.collage };
}

export function haircutCover(style: CatalogHaircut) {
  return photoFromGallery(style.cover);
}

export function serviceCover(service: CatalogService): Photo | undefined {
  return photoFromGallery(service.coverGallery) ?? (service.image?.ready
    ? { id: service.image.id, src: service.image.url, width: service.image.width, height: service.image.height, alt: service.name, x: 50, y: 44, portfolio: false, collage: false }
    : undefined);
}

export function catalogPhotos(cover: Photo | undefined, gallery: { image: GalleryMedia }[]) {
  const photos = [cover, ...gallery.map(row => photoFromGallery(row.image))].filter((photo): photo is Photo => Boolean(photo));
  return [...new Map(photos.map(photo => [photo.src, photo])).values()];
}

export function featuredItems<T extends { featured: boolean }>(items: T[], limit: number) {
  const featured = items.filter(item => item.featured);
  return (featured.length ? featured : items).slice(0, limit);
}

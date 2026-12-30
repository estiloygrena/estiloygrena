import type { MetadataRoute } from 'next';
import { canonicalUrl } from '@/lib/app-url';
import { publicContent } from '@/lib/settings';
import { demoMode } from '@/lib/demo-config';

export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (demoMode() || process.env.VERCEL_ENV === 'preview') return [];
  const { haircuts, services } = await publicContent();
  const paths = ['/', '/cortes', '/servicios', '/ubicacion', '/calendario', '/privacidad', '/terminos',
    ...haircuts.filter(h => h.description || h.details || h.cover || h.gallery.length).map(style => `/cortes/${style.slug}` as const), ...services.map(service => `/servicios/${service.slug}` as const)] as const;
  return paths.map(path => ({ url: canonicalUrl(path) }));
}

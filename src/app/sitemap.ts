import type { MetadataRoute } from 'next';
import { appOrigin } from '@/lib/config';
import { publicContent } from '@/lib/settings';
import { demoMode } from '@/lib/demo-config';

export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (demoMode()) return [];
  const { haircuts, services } = await publicContent();
  return ['/', '/cortes', '/servicios', '/ubicacion', '/calendario', '/reservar', '/privacidad', '/terminos',
    ...haircuts.map(style => `/cortes/${style.slug}`), ...services.map(service => `/servicios/${service.slug}`)]
    .map(path => ({ url: `${appOrigin()}${path}` }));
}

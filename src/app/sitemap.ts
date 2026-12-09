import type { MetadataRoute } from 'next';
import { appUrl } from '@/lib/app-url';
import { publicContent } from '@/lib/settings';
import { demoMode } from '@/lib/demo-config';

export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (demoMode()) return [];
  const { haircuts, services } = await publicContent();
  const paths = ['/', '/cortes', '/servicios', '/ubicacion', '/calendario', '/reservar', '/privacidad', '/terminos',
    ...haircuts.map(style => `/cortes/${style.slug}` as const), ...services.map(service => `/servicios/${service.slug}` as const)] as const;
  return paths.map(path => ({ url: appUrl(path) }));
}

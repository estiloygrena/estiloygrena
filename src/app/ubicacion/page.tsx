import { publicContent } from '@/lib/settings';
import { pageMetadata } from '@/lib/public-metadata';
import { LocationContent } from '@/components/location-content';
import { PageHeading, SitePage } from '@/components/site-page';

export async function generateMetadata() {
  const { settings } = await publicContent();
  return pageMetadata('Ubicación y horarios', `Consulta los horarios y cómo llegar a ${settings.name} en ${settings.address}`, '/ubicacion');
}

export default async function Location() {
  const { settings, hours } = await publicContent();
  return <SitePage><PageHeading title="Ubicación y horarios"/><LocationContent settings={settings} hours={hours}/></SitePage>;
}

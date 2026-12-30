import { SalonSchema } from '@/components/structured-data';
import { publicContent } from '@/lib/settings';
import { pageMetadata } from '@/lib/public-metadata';
import { LocationContent } from '@/components/location-content';
import { PageHeading, SitePage } from '@/components/site-page';

export async function generateMetadata() {
  const { settings } = await publicContent();
  return pageMetadata('Ubicación y horarios', `Visita ${settings.name} en ${settings.address} Consulta horarios y cómo llegar.`, '/ubicacion');
}

export default async function Location() {
  const { settings, hours } = await publicContent();
  return <SitePage><SalonSchema settings={settings} hours={hours} services={[]}/><PageHeading title="Ubicación y horarios"/><LocationContent settings={settings} hours={hours}/></SitePage>;
}

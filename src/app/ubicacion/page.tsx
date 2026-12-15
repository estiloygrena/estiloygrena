import { publicContent } from '@/lib/settings';
import { pageMetadata } from '@/lib/public-metadata';
import { LocationContent } from '@/components/location-content';
import { PageHeading, SitePage } from '@/components/site-page';

export const metadata = pageMetadata('Ubicación y horarios', 'Dirección, horario de atención y contacto de Estilo y Greña en Guadalupe, Nuevo León.', '/ubicacion');

export default async function Location() {
  const { settings, hours } = await publicContent();
  return <SitePage><PageHeading title="Ubicación y horarios"/><LocationContent settings={settings} hours={hours}/></SitePage>;
}

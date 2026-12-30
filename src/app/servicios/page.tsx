import { SalonSchema } from '@/components/structured-data';
import { publicContent } from '@/lib/settings';
import { pageMetadata } from '@/lib/public-metadata';
import { ServiceMenu } from '@/components/catalog-content';
import { PageHeading, SitePage } from '@/components/site-page';

export const metadata = pageMetadata('Servicios y precios', 'Compara precios y duración de cortes, diseños y flecos en Guadalupe, Nuevo León. Consulta qué servicios de color requieren cotización.', '/servicios');

export default async function Services() {
  const { services, settings, hours } = await publicContent();
  return <SitePage><SalonSchema services={services} settings={settings} hours={hours}/>
    {services.length ? <div className="catalog-section"><ServiceMenu services={services}/></div> : <>
      <PageHeading title="Servicios y precios"/>
      <div className="site-width catalog-section catalog-empty">
        <p>El catálogo no está disponible por el momento.</p>
      </div>
    </>}
  </SitePage>;
}

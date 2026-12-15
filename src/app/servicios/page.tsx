import { publicContent } from '@/lib/settings';
import { pageMetadata } from '@/lib/public-metadata';
import { ServiceMenu } from '@/components/catalog-content';
import { PageHeading, SitePage } from '@/components/site-page';

export const metadata = pageMetadata('Servicios y precios', 'Consulta precios, duración y servicios con cotización en Estilo y Greña.', '/servicios');

export default async function Services() {
  const { services } = await publicContent();
  return <SitePage>
    {services.length ? <div className="catalog-section"><ServiceMenu services={services}/></div> : <>
      <PageHeading title="Servicios y precios"/>
      <div className="site-width catalog-section catalog-empty">
        <p>El catálogo no está disponible por el momento.</p>
      </div>
    </>}
  </SitePage>;
}

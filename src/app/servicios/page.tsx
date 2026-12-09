import { publicContent } from '@/lib/settings';
import { pageMetadata } from '@/lib/public-metadata';
import { ServiceList } from '@/components/catalog-content';
import { PageHeading, SitePage } from '@/components/site-page';

export const metadata = pageMetadata('Servicios', 'Consulta los servicios, precios y tiempos configurados en Estilo y Greña.', '/servicios');

export default async function Services() {
  const { services } = await publicContent();
  return <SitePage>
    <PageHeading title="Servicios" description="Cortes de cabello, coloración y diseños rapados."/>
    <div className="site-width catalog-section">
      {services.length ? <ServiceList services={services} level="h2"/> : <div className="catalog-empty">
        <p>Por ahora no hay servicios publicados.</p>
      </div>}
    </div>
  </SitePage>;
}

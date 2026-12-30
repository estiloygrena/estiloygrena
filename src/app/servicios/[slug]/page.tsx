import { Breadcrumbs, SalonSchema } from '@/components/structured-data';
import { notFound } from 'next/navigation';
import { publicContent } from '@/lib/settings';
import { pageMetadata } from '@/lib/public-metadata';
import { money } from '@/lib/dates';
import { serviceCover } from '@/lib/catalog';
import { ServiceDetail } from '@/components/catalog-content';
import { SitePage } from '@/components/site-page';
import { Availability } from '@/components/availability';
import { publicBooking } from '@/lib/public-booking';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const { services } = await publicContent();
  const service = services.find(item => item.slug === slug);
  if (!service) return { title: 'Servicio no publicado', robots: { index: false, follow: false } };
  const facts = service.consultationOnly || service.priceCents === null
    ? 'Pide una cotización y consulta las opciones con la barbería.'
    : `${money(service.priceCents)} MXN · ${service.durationMinutes} minutos. Consulta horarios y disponibilidad.`;
  return pageMetadata(service.name, service.description || `${service.name} en Guadalupe, Nuevo León. ${facts}`,
    `/servicios/${service.slug}`, serviceCover(service));
}

export default async function Service({ params }: Props) {
  const { slug } = await params;
  const catalog = await publicContent();
  const { settings, services, haircuts } = catalog;
  const service = services.find(item => item.slug === slug);
  if (!service) notFound();
  const styles = haircuts.filter(style => service.haircuts.some(link => link.haircutId === style.id));
  const canBook = (await publicBooking()).options.some(option => option.id === service.id);
  return <SitePage><Breadcrumbs section="servicios" slug={slug} name={service.name}/>
    <SalonSchema settings={settings} hours={catalog.hours} services={[service]}/><ServiceDetail service={service} styles={styles} phone={settings.phone} canBook={canBook}/>
    {canBook && <section className="site-width catalog-availability"><h2>Horarios para citas</h2><Availability serviceId={service.id}/></section>}
  </SitePage>;
}

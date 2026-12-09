import Link from 'next/link';
import { notFound } from 'next/navigation';
import { publicContent } from '@/lib/settings';
import { pageMetadata } from '@/lib/public-metadata';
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
  return pageMetadata(service.name, service.description || `Consulta el servicio ${service.name} en Estilo y Greña.`,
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
  return <SitePage><ServiceDetail service={service} styles={styles} phone={settings.phone} canBook={canBook}/>
    {canBook && <section className="site-width catalog-availability"><h2>Disponibilidad</h2><Availability serviceId={service.id}/></section>}
    {services.length > 1 && <div className="site-width catalog-related"><Link className="text-link" href="/servicios">Consultar otros servicios</Link></div>}
  </SitePage>;
}

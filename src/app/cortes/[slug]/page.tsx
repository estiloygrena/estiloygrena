import { Breadcrumbs } from '@/components/structured-data';
import { notFound } from 'next/navigation';
import { publicContent } from '@/lib/settings';
import { pageMetadata } from '@/lib/public-metadata';
import { haircutCover } from '@/lib/catalog';
import { HaircutDetail } from '@/components/catalog-content';
import { SitePage } from '@/components/site-page';
import { Availability } from '@/components/availability';
import { publicBooking } from '@/lib/public-booking';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const { haircuts } = await publicContent();
  const style = haircuts.find(item => item.slug === slug);
  if (!style) return { title: 'Corte no publicado', robots: { index: false, follow: false } };
  const useful = style.description || style.details || style.cover || style.gallery.length;
  return { ...pageMetadata(style.name, style.description || style.details.slice(0,155) || `Corte ${style.name} en Estilo y Greña, Guadalupe, Nuevo León.`,
    `/cortes/${style.slug}`, haircutCover(style)), ...(!useful ? { robots: { index: false, follow: true } } : {}) };
}

export default async function Haircut({ params }: Props) {
  const { slug } = await params;
  const catalog = await publicContent();
  const { haircuts, services } = catalog;
  const style = haircuts.find(item => item.slug === slug);
  if (!style) notFound();
  const associated = services.filter(service => style.services.some(link => link.serviceId === service.id));
  const explicit = haircuts.filter(item => style.related.some(link => link.relatedId === item.id));
  const suggested = haircuts.filter(item => item.id !== style.id && item.services.some(link => style.services.some(share => share.serviceId === link.serviceId)));
  const related = explicit.length ? explicit : suggested.length ? suggested : haircuts.filter(item => item.id !== style.id);
  const bookingService = (await publicBooking()).options.find(option => associated.some(service => service.id === option.id))?.id;
  return <SitePage><Breadcrumbs section="cortes" slug={slug} name={style.name}/><HaircutDetail style={style} services={associated} bookingService={bookingService} related={related.slice(0, 4)}/>
    {bookingService && <section className="site-width catalog-availability"><h2>Horarios para citas</h2><Availability serviceId={bookingService}/></section>}
  </SitePage>;
}

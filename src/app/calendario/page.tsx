import Link from 'next/link';
import { publicContent } from '@/lib/settings';
import { pageMetadata } from '@/lib/public-metadata';
import { Availability } from '@/components/availability';
import { BusinessHours } from '@/components/business-hours';
import { PageHeading, SitePage } from '@/components/site-page';

export const metadata = pageMetadata('Calendario de citas', 'Elige un servicio y consulta qué días y horas puedes reservar en Estilo y Greña.', '/calendario');

export default async function CalendarPage() {
  const catalog = await publicContent();
  return <SitePage>
    <PageHeading title="Calendario de citas"/>
    <div className="site-width calendar-page">
      <p className="muted">Los horarios se muestran en hora de Monterrey. Elige un servicio para ver los espacios disponibles en Guadalupe según su duración. <Link className="underline" href="/servicios">Consultar precios y duración</Link></p>
      <Availability/>
      {catalog.hours.length > 0 && <section className="calendar-hours"><h2>Horario de la barbería</h2><BusinessHours hours={catalog.hours}/></section>}
    </div>
  </SitePage>;
}

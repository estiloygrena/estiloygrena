import Link from 'next/link';
import type { publicContent } from '@/lib/settings';
import { BusinessHours } from './business-hours';
import { SocialLinks } from './social-links';

type Catalog = Awaited<ReturnType<typeof publicContent>>;

export function LocationMap({ settings }: Pick<Catalog, 'settings'>) {
  return <iframe className="location-map" src={settings.mapEmbed} width="600" height="450" loading="lazy"
    title={`Ubicación de ${settings.name}`} allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>;
}

function Directions({ href }: { href: string }) {
  return <a className="button button-outline" href={href} target="_blank" rel="noopener noreferrer">Abrir en Google Maps</a>;
}

export function LocationContent({ settings, hours }: Pick<Catalog, 'settings' | 'hours'>) {
  return <div className="site-width location-detail">
    <div className="location-info">
      <address>{settings.address}</address>
      <div className="actions">
        <Link className="button" href="/reservar">Reservar cita</Link>
        <Directions href={settings.directions}/>
      </div>
    </div>
    <LocationMap settings={settings}/>
    <div className="location-contact">
      <section className="location-hours"><h2>Horario de atención</h2><BusinessHours hours={hours}/></section>
      <section className="location-social"><h2>Contacto</h2><SocialLinks info={settings} labels/></section>
    </div>
  </div>;
}

export function LocationPreview({ settings, hours }: Pick<Catalog, 'settings' | 'hours'>) {
  return <div className="home-location-grid">
    <div className="location-preview">
      <address>{settings.address}</address>
      <div className="actions"><Link className="button" href="/ubicacion">Ver contacto</Link><Directions href={settings.directions}/></div>
    </div>
    <LocationMap settings={settings}/>
    {hours.length > 0 && <section className="location-hours"><h3>Horario de atención</h3><BusinessHours hours={hours}/></section>}
  </div>;
}

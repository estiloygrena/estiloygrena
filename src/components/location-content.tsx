import Link from 'next/link';
import { brand } from '@/lib/brand';
import type { publicContent } from '@/lib/settings';
import { BusinessHours } from './business-hours';
import { SocialLinks } from './social-links';

type Catalog = Awaited<ReturnType<typeof publicContent>>;

export function LocationMap({ settings }: Pick<Catalog, 'settings'>) {
  // The supplied Google listing still points to the previous shop. A replacement embed can display directly.
  const outdatedPin = settings.mapEmbed === brand.mapEmbed && settings.address === brand.address;
  const map = <iframe className="location-map" src={settings.mapEmbed} width="600" height="450" loading="lazy"
    title={`Ubicación de ${settings.name}${outdatedPin ? ' (pin anterior)' : ''}`} allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>;
  return <div className="location-map-panel">
    {outdatedPin ? <>
      <p className="location-note"><strong>Nos mudamos a La Fuente.</strong> La ficha de Google aún muestra el local anterior.
        Para llegar a la nueva dirección, usa el botón «Abrir en Google Maps».</p>
      <details className="control-details">
        <summary>Ver mapa con el pin anterior</summary>
        {map}
      </details>
    </> : map}
  </div>;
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

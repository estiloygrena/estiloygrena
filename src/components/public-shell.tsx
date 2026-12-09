import Link from 'next/link';
import { MediaImage } from './media-image';
import { MobileNav } from './mobile-nav';
import { SocialLinks, WhatsAppIconLink, type SocialInfo } from './social-links';
import { SiteNav } from './site-nav';
import { BusinessHours, type Hours } from './business-hours';
import { dayKey } from '@/lib/dates';

type Info = SocialInfo & { name: string; address: string; description: string; directions: string; logo?: { url: string } | null };

export function Wordmark({ name, logo }: Pick<Info, 'name' | 'logo'>) {
  const wordmark = name === 'Estilo y Greña'
    ? <span className="wordmark">Estilo <span>y Greña</span></span>
    : <span className="wordmark">{name}</span>;
  return logo ? <MediaImage src={logo.url} width={148} height={44} alt={name} className="brand-logo" unavailable={wordmark}/> : wordmark;
}
export function Header({ info }: { info: Info }) {
  return <header className="site-header">
    <div className="site-header-inner">
      <Link href="/" aria-label={`${info.name} · Inicio`} className="brand-link"><Wordmark name={info.name} logo={info.logo}/></Link>
      <SiteNav label="Navegación principal" className="desktop-nav"/>
      <div className="header-actions">
        <div className="header-social"><WhatsAppIconLink phone={info.phone}/></div>
        <Link className="button header-book" href="/reservar">Reservar cita</Link>
        <MobileNav wordmark={<Wordmark name={info.name} logo={info.logo}/>}><SocialLinks info={info}/></MobileNav>
      </div>
    </div>
  </header>;
}
export function Footer({ info, hours }: { info: Info; hours: Hours }) {
  return <footer className="site-footer"><div className="site-width">
    <div className="footer-inner">
      <div className="footer-brand"><Link href="/" className="brand-link"><Wordmark name={info.name} logo={info.logo}/></Link>
        <p>{info.description}</p><SocialLinks info={info}/>
      </div>
      <div><h2>Explora</h2><SiteNav label="Navegación del pie de página" className="footer-links" booking/></div>
      <div><h2>Visítanos</h2><address>{info.address}</address>
        <a className="text-link" href={info.directions} target="_blank" rel="noopener noreferrer">Cómo llegar</a>
      </div>
      <div><h2>Horario</h2><BusinessHours hours={hours}/></div>
    </div>
    <div className="footer-end"><span>© {dayKey().slice(0, 4)} {info.name}</span>
      <nav aria-label="Información legal"><Link href="/privacidad">Aviso de privacidad</Link><Link href="/terminos">Términos de reservación</Link></nav>
    </div>
  </div></footer>;
}

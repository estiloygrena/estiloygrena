import Image from 'next/image';
import Link from 'next/link';
import blackLogo from '../../public/images/logo/logo-black.png';
import whiteLogo from '../../public/images/logo/logo-white.png';
import { MobileNav } from './mobile-nav';
import { SocialLinks, WhatsAppIconLink, type SocialInfo } from './social-links';
import { SiteNav } from './site-nav';
import { BusinessHours, type Hours } from './business-hours';
import { dayKey } from '@/lib/dates';
import { brand } from '@/lib/brand';

type Info = SocialInfo & { name: string; address: string; directions: string };

export function Wordmark({ surface, alt = brand.name, eager = false }: {
  surface: 'light' | 'dark'; alt?: string; eager?: boolean;
}) {
  return <Image src={surface === 'light' ? blackLogo : whiteLogo} alt={alt} className="brand-logo"
    sizes={surface === 'light' ? '64px' : '(max-width: 480px) 108px, 144px'} quality={85} loading={eager ? 'eager' : undefined}/>;
}
export function Header({ info }: { info: Info }) {
  return <header className="site-header">
    <div className="site-header-inner">
      <Link href="/" aria-label={`${brand.name} · Inicio`} className="brand-link"><Wordmark surface="light" alt="" eager/></Link>
      <SiteNav label="Navegación principal" className="desktop-nav"/>
      <div className="header-actions">
        <div className="header-social"><WhatsAppIconLink phone={info.phone}/></div>
        <Link className="button header-book" href="/reservar">Reservar cita</Link>
        <MobileNav wordmark={<Wordmark surface="dark"/>}><SocialLinks info={info}/></MobileNav>
      </div>
    </div>
  </header>;
}
export function Footer({ info, hours }: { info: Info; hours: Hours }) {
  return <footer className="site-footer"><div className="site-width">
    <div className="footer-inner">
      <div className="footer-brand"><Link href="/" className="brand-link"><Wordmark surface="dark"/></Link>
        <SocialLinks info={info}/>
      </div>
      <div><h2>Menú</h2><SiteNav label="Navegación del pie de página" className="footer-links" booking/></div>
      <div><h2>Dirección</h2><address>{info.address}</address>
        <a className="text-link" href={info.directions} target="_blank" rel="noopener noreferrer">Cómo llegar</a>
      </div>
      <div><h2>Horario</h2><BusinessHours hours={hours}/></div>
    </div>
    <div className="footer-end"><span>© {dayKey().slice(0, 4)} {info.name}</span>
      <nav aria-label="Información legal"><Link href="/privacidad">Aviso de privacidad</Link><Link href="/terminos">Términos de reservación</Link></nav>
    </div>
  </div></footer>;
}

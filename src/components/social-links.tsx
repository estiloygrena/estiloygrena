import { SiInstagram, SiTiktok, SiWhatsapp } from 'react-icons/si';
import { whatsapp } from '@/lib/brand';

export type SocialInfo = { instagram: string; tiktok: string; phone: string };

export function SocialLinks({ info, labels = false }: { info: SocialInfo; labels?: boolean }) {
  const links = [
    { name: 'Instagram', href: info.instagram, Icon: SiInstagram, size: 19 },
    { name: 'TikTok', href: info.tiktok, Icon: SiTiktok, size: 18 },
    { name: 'WhatsApp', href: whatsapp(info.phone), Icon: SiWhatsapp, size: 21 },
  ];
  return <ul className={`social-links${labels ? ' social-links-named' : ''}`} aria-label="Redes y contacto">
    {links.map(({ name, href, Icon, size }) => <li key={name}>
      <a className="social-link" href={href} aria-label={name} target="_blank" rel="noopener noreferrer">
        <Icon size={size} aria-hidden="true" focusable="false"/>{labels && <span>{name}</span>}
      </a>
    </li>)}
  </ul>;
}

export function WhatsAppIconLink({ phone }: { phone: string }) {
  return <a className="social-link" href={whatsapp(phone)} aria-label="WhatsApp" target="_blank" rel="noopener noreferrer">
    <SiWhatsapp size={21} aria-hidden="true" focusable="false"/>
  </a>;
}

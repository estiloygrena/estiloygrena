'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export const siteLinks = [
  { name: 'Inicio', href: '/' },
  { name: 'Cortes', href: '/cortes' },
  { name: 'Servicios', href: '/servicios' },
  { name: 'Ubicación', href: '/ubicacion' },
  { name: 'Calendario', href: '/calendario' },
];

export function SiteNav({ className, label, onNavigate, booking = false }: {
  className: string; label: string; onNavigate?: () => void; booking?: boolean;
}) {
  const pathname = usePathname();
  const links = booking ? [...siteLinks, { name: 'Reservar cita', href: '/reservar' }] : siteLinks;
  return <nav className={className} aria-label={label}>
    {links.map(link => {
      const current = pathname === link.href || (link.href !== '/' && pathname.startsWith(`${link.href}/`));
      return <Link href={link.href} key={link.href} aria-current={current ? 'page' : undefined} onNavigate={onNavigate}
        className={link.href === '/reservar' && className === 'menu-links' ? 'mobile-reserve button button-light' : undefined}>{link.name}</Link>;
    })}
  </nav>;
}

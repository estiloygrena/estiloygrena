'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
const links = [['/admin','Resumen'],['/admin/calendario','Calendario'],['/admin/citas','Citas'],['/admin/servicios','Servicios'],
  ['/admin/cortes','Cortes'],['/admin/barberos','Barberos'],['/admin/horarios','Horarios'],['/admin/galeria','Galería'],['/admin/pagos','Pagos'],['/admin/configuracion','Configuración']];
export function AdminNav() {
  const current = usePathname();
  return <nav className="admin-nav" aria-label="Administración">{links.map(([href, name]) => {
    const active = current === href || (href !== '/admin' && current.startsWith(`${href}/`));
    return <Link key={href} href={href} aria-current={active ? 'page' : undefined}>{name}</Link>;
  })}</nav>;
}

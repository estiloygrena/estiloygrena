import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { logout } from '../actions';
import { AdminNav } from '@/components/admin-nav';
import { Wordmark } from '@/components/public-shell';

export default async function PrivateLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <div className="admin-shell">
    <header className="admin-top"><Link href="/admin" className="brand-link"><Wordmark name="Estilo y Greña"/></Link>
      <div className="actions"><Link href="/" className="text-link site-jump">Ver sitio</Link>
        <form action={logout}><button type="submit" className="button button-outline button-small">Cerrar sesión</button></form></div>
    </header>
    <div className="admin-layout"><AdminNav/><main id="contenido" className="admin-main">{children}</main></div>
  </div>;
}

import { publicContent } from '@/lib/settings';
import { Footer, Header } from './public-shell';

export async function SitePage({ children }: { children: React.ReactNode }) {
  const { settings, hours } = await publicContent();
  return <><Header info={settings}/><main id="contenido" className="site-page">{children}</main><Footer info={settings} hours={hours}/></>;
}

export function PageHeading({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return <header className="page-heading">
    <div className="site-width page-heading-inner">
      {children}
      <h1>{title}</h1>
      {description && <p>{description}</p>}
    </div>
  </header>;
}

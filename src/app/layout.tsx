import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { GeistSans } from 'geist/font/sans';
import localFont from 'next/font/local';
import './globals.css';
import './editorial.css';
import { brand } from '@/lib/brand';
import { demoMode } from '@/lib/demo-config';
import { appOrigin } from '@/lib/app-url';

const origin = appOrigin();
const editorial = localFont({
  src: '../../node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2',
  style: 'italic', weight: '400', variable: '--font-editorial', display: 'swap', adjustFontFallback: 'Times New Roman',
});
export const metadata: Metadata = {
  metadataBase: new URL(origin),
  title: { default: 'Estilo y Greña | Barbería en Guadalupe, N.L.', template: '%s · Estilo y Greña' },
  description: brand.description,
  openGraph: { type: 'website', locale: 'es_MX', siteName: brand.name, title: brand.name, description: brand.description },
  twitter: { card: 'summary_large_image', title: brand.name, description: brand.description },
  robots: process.env.VERCEL_ENV === 'preview' || demoMode() ? { index: false, follow: false } : undefined,
};
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await headers(); // Next applies the per-request CSP nonce to bootstrapping scripts.
  return <html lang="es-MX" data-scroll-behavior="smooth" className={`${GeistSans.variable} ${editorial.variable}`}><body>
    <a href="#contenido" className="skip">Ir al contenido</a>
    {demoMode() && <aside className="preview-note">Vista previa local · datos y pagos de prueba</aside>}
    {children}
  </body></html>;
}

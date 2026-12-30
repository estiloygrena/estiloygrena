import type { Metadata } from 'next';
import { brand } from './brand';
import { canonicalUrl, canonicalOrigin } from './app-url';

export const salonId = canonicalOrigin + '/#peluqueria';
export const socialImage = {
  url: canonicalUrl('/images/estilo-y-grena.jpg'), width: 1200, height: 630, type: 'image/jpeg',
  alt: 'Logo blanco de Estilo y Greña entre ocho cortes alternativos de la barbería en Guadalupe, Nuevo León.',
};

export function pageMetadata(title: string, description: string, pathname: string, cover?: { src: string; alt: string; width?: number; height?: number }): Metadata {
  const canonical = canonicalUrl(pathname);
  // Vertical portraits lose the haircut in a landscape preview. Keep an editor's wide cover when available.
  const image = cover?.width && cover.height && cover.width >= 600 && cover.width / cover.height >= 1.5 &&
    cover.width / cover.height <= 2.2 && (cover.src.startsWith('https://') || cover.src.startsWith('/images/'))
    ? { url: canonicalUrl(cover.src), alt: cover.alt, width: cover.width, height: cover.height,
        type: cover.src.endsWith('.webp') ? 'image/webp' : cover.src.endsWith('.png') ? 'image/png' : 'image/jpeg' } : undefined;
  const images = image ? [image, socialImage] : [socialImage];
  return {
    title, description, alternates: { canonical },
    openGraph: { title, description, url: canonical, siteName: brand.name, locale: 'es_MX', type: 'website', images },
    twitter: { card: 'summary_large_image', title, description, images: [image ?? socialImage] },
  };
}

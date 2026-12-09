import type { Metadata } from 'next';
import { brand } from './brand';

export function pageMetadata(title: string, description: string, pathname: string, image?: { src: string; alt: string }): Metadata {
  return {
    title, description, alternates: { canonical: pathname },
    openGraph: { title, description, url: pathname, siteName: brand.name, locale: 'es_MX', type: 'website',
      ...(image ? { images: [{ url: image.src, alt: image.alt }] } : {}) },
  };
}

import type { Metadata } from 'next';
import { brand } from './brand';

export function pageMetadata(title: string, description: string, pathname: string, image = { src: '/opengraph-image', alt: brand.name }): Metadata {
  const images = [{ url: image.src, alt: image.alt }];
  return {
    title, description, alternates: { canonical: pathname },
    openGraph: { title, description, url: pathname, siteName: brand.name, locale: 'es_MX', type: 'website', images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

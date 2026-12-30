import type { MetadataRoute } from 'next';
import { canonicalUrl } from '@/lib/app-url';
import { demoMode } from '@/lib/demo-config';
export default function robots(): MetadataRoute.Robots {
  const preview = process.env.VERCEL_ENV === 'preview' || demoMode();
  return { rules: { userAgent: '*', allow: '/' }, sitemap: preview ? undefined : canonicalUrl('/sitemap.xml') };

}

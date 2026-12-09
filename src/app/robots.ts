import type { MetadataRoute } from 'next';
import { appOrigin } from '@/lib/config';
import { demoMode } from '@/lib/demo-config';
export default function robots(): MetadataRoute.Robots {
  if (process.env.VERCEL_ENV === 'preview' || demoMode()) return { rules: { userAgent: '*', disallow: '/' } };
  return { rules: { userAgent: '*', allow: '/', disallow: ['/admin/', '/api/', '/pago/', '/reservacion/'] }, sitemap: `${appOrigin()}/sitemap.xml` };
}

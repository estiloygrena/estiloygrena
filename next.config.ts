import type { NextConfig } from 'next';
import { demoMode } from './src/lib/demo-config';

const remote = URL.parse(process.env.R2_PUBLIC_BASE_URL ?? '');
const config: NextConfig = {
  ...(demoMode() ? { distDir: process.env.ESTILO_DEMO_TEST === 'true' ? '.next-demo/test-build' : '.next-demo' } : {}),
  async rewrites() {
    return [{ source: '/opengraph-image', destination: '/images/estilo-y-grena.jpg' }];
  },
  async redirects() {
    return [
      { source: '/:path*', has: [{ type: 'host', value: 'estiloygrena\\.com' }],
        destination: 'https://www.estiloygrena.com/:path*', permanent: true },
    ];
  },
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: '4mb' } },
  images: { remotePatterns: remote?.protocol === 'https:' ? ['/media/**', '/gallery/cortes/**'].map(pathname =>
    ({ protocol: 'https' as const, hostname: remote.hostname, port: '', pathname, search: '' })) : [],
    imageSizes: [32, 48, 64, 96, 128, 160, 192, 256, 320, 384, 480, 512],
    qualities: [65, 75, 85], maximumRedirects: 0, maximumResponseBody: 4_000_000 },
  async headers() {
    return [
      { source: '/:path*', headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        // Preserve Origin on native form POSTs before hydration, without disclosing private paths or queries.
        { key: 'Referrer-Policy', value: 'strict-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ...(process.env.VERCEL_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
        ...(process.env.VERCEL_ENV === 'preview' || demoMode() ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] : []),
      ] },
      ...['/admin/:path*', '/reservacion/:path*', '/pago/:path*', '/api/:path*', '/webhooks', '/reservar'].map(source => ({ source, headers: [
        { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        { key: 'Cache-Control', value: 'private, no-store' },
      ] })),
    ];
  },
};
export default config;

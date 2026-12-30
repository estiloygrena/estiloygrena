import { NextResponse, type NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const dev = process.env.NODE_ENV === 'development';
  const payment = request.nextUrl.pathname.startsWith('/reservacion/');
  const mp = payment ? ' https://*.mercadopago.com https://*.mercadopago.com.mx https://*.mercadolibre.com https://*.mlstatic.com' : '';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${mp}`,
    `font-src 'self'${mp}`,
    `connect-src 'self'${mp}${dev ? ' ws: wss:' : ''}`,
    `frame-src https://www.google.com${mp}`,
    "frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'", `form-action 'self'${payment ? ' https://www.mercadopago.com.mx/checkout/' : ''}`,
  ].join('; ');
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: ['/((?!api|webhooks|_next|images|favicon|icon|opengraph-image|robots.txt|sitemap.xml).*)'],
};

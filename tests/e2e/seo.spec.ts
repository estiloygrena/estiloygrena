import { expect, test } from '@playwright/test';
import sharp from 'sharp';

const origin = 'https://www.estiloygrena.com';
const bots = ['WhatsApp/2.24', 'facebookexternalhit/1.1', 'Twitterbot/1.0', 'Discordbot/2.0'];
test('crawls public HTML, social images and private routes without a session', async ({ request, page }) => {
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Sitemap: ' + origin + '/sitemap.xml');
  expect(robots).not.toContain('Disallow: /');
  expect((await request.get('/favicon.ico')).status()).toBe(200);
  for (const [file, size] of [['icon.png', 64], ['apple-icon.png', 180]] as const) {
    const icon = await request.get('/' + file);
    expect(icon.status()).toBe(200);
    expect(await sharp(await icon.body()).metadata()).toMatchObject({ format: 'png', width: size, height: size });
  }
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const urls = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), match => match[1]);
  expect(urls.length).toBeGreaterThanOrEqual(7);
  const titles = new Set(), summaries = new Set();
  for (const url of urls) {
    const { pathname, search, origin: host } = new URL(url);
    expect(host).toBe(origin);
    expect(search).toBe('');
    expect(pathname).not.toMatch(/^\/(admin|pago|api|webhooks|reserva)/);
    for (const agent of bots) {
      const result = await request.get(pathname, { headers: { 'User-Agent': agent }, maxRedirects: 0 });
      expect(result.status(), pathname).toBe(200);
      expect(result.headers()['x-robots-tag']).toBeUndefined();
      expect(result.headers()['referrer-policy']).toBe('strict-origin');
      const doc = await page.evaluate(html => {
        const d = new DOMParser().parseFromString(html, 'text/html');
        const meta = (key: string) => d.head.querySelector('meta[name="' + key + '"],meta[property="' + key + '"]')?.getAttribute('content');
        return { title: d.title, summary: meta('description'), lang: d.documentElement.lang, robots: meta('robots'),
          heading: d.querySelectorAll('h1').length, canonical: d.head.querySelector('link[rel="canonical"]')?.getAttribute('href'),
          og: meta('og:url'), ogTitle: meta('og:title'), description: meta('og:description'), image: meta('og:image'),
          width: meta('og:image:width'), height: meta('og:image:height'), alt: meta('og:image:alt'), type: meta('og:image:type'),
          x: meta('twitter:card'), xImage: meta('twitter:image'), xAlt: meta('twitter:image:alt'),
          schema: Array.from(d.querySelectorAll('script[type="application/ld+json"]'), el => JSON.parse(el.textContent!)),
          text: d.querySelector('main')?.textContent, sdk: d.querySelector('script[src*="mercadopago"]') !== null };
      }, await result.text());
      expect(doc, agent + ' ' + pathname).toMatchObject({ lang: 'es-MX', heading: 1, canonical: url, og: url,
        width: '1200', height: '630', type: 'image/jpeg', x: 'summary_large_image', sdk: false });
      expect(doc.robots ?? '').not.toContain('noindex');
      expect(doc.image).toMatch(/^https:\/\//);
      expect(doc.xImage).toBe(doc.image);
      expect(doc.xAlt).toBeTruthy();
      expect(doc.alt).toBeTruthy();
      expect(doc.ogTitle).toBeTruthy();
      expect(doc.description).toBe(doc.summary);
      expect(doc.summary).toBeTruthy();
      if (agent !== bots[0]) continue;
      expect(titles.has(doc.title)).toBe(false);
      expect(summaries.has(doc.summary)).toBe(false);
      titles.add(doc.title); summaries.add(doc.summary);
      if (pathname === '/' || pathname === '/ubicacion' || pathname.startsWith('/servicios')) {
        const salon = doc.schema.find(x => x['@type'] === 'HairSalon');
        expect(salon['@id']).toBe(origin + '/#peluqueria');
        expect(salon.address.addressLocality).toBe('Guadalupe');
        for (const offer of salon.makesOffer ?? []) {
          expect(doc.text).toContain(offer.itemOffered.name);
          expect(doc.text).toContain('$' + Number(offer.price));
          expect(offer.priceCurrency).toBe('MXN');
        }
      }
      if (pathname.split('/').length === 3) expect(doc.schema.some(x => x['@type'] === 'BreadcrumbList')).toBe(true);
    }
  }
  for (const agent of bots) {
    const image = await request.get('/images/estilo-y-grena.jpg', { headers: { 'User-Agent': agent }, maxRedirects: 0 });
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toBe('image/jpeg');
    expect(await sharp(await image.body()).metadata()).toMatchObject({ width: 1200, height: 630 });
  }
  for (const path of ['/admin/login','/pago/resultado?status=approved','/reservar','/reservacion/no-existe','/api/jobs']) {
    const r = await request.get(path);
    expect(r.headers()['x-robots-tag'], path).toContain('noindex');
    expect(r.headers()['cache-control'], path).toContain('no-store');
  }
  expect((await request.get('/api/jobs')).status()).toBe(401);
  expect((await request.get('/admin')).url()).toContain('/admin/login');
  for (const path of ['/inexistente','/cortes/inexistente','/servicios/inexistente']) expect((await request.get(path)).status()).toBe(404);
  console.log('Checked canonical pages', urls.length, 'crawlers', bots.length);
});

test('records local layout and paint on desktop and phone', async ({ page }) => {
  await page.addInitScript(() => {
    const perf = { lcp: 0, cls: 0, longestEvent: 0 };
    new PerformanceObserver(entries => {
      for (const e of entries.getEntries()) perf.longestEvent = Math.max(perf.longestEvent, e.duration);
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
    Object.assign(window, { perf });
    new PerformanceObserver(entries => { for (const e of entries.getEntries()) perf.lcp = Math.round(e.startTime); })
      .observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(entries => { for (const e of entries.getEntries()) if ('value' in e) perf.cls += Number(e.value); })
      .observe({ type: 'layout-shift', buffered: true });
  });
  for (const width of [390,1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => document.querySelectorAll('.hero-grid img').length > 0 &&
      [...document.querySelectorAll<HTMLImageElement>('.hero-grid img')].every(i => !i.offsetWidth || i.complete));
    await page.waitForTimeout(600);
    if (width === 390) {
      await page.getByRole('button', { name: 'Menú de navegación' }).click();
      await page.keyboard.press('Escape');
    } else if (process.env.PLAYWRIGHT_DATABASE_URL) {
      await page.getByLabel('Servicio', { exact: true }).selectOption({ label: 'Corte de prueba' });
    }
    await page.waitForTimeout(250);
    console.log('Home lab', width, await page.evaluate(() => Reflect.get(window, 'perf')));
  }
});

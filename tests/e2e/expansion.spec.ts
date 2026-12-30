import { expect, test, type Page } from '@playwright/test';
import { brand } from '../../src/lib/brand';
import { randomUUID } from 'node:crypto';

const hasDb = Boolean(process.env.PLAYWRIGHT_DATABASE_URL);
const widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
const captures = [390, 768, 1280, 1440];

for (const [route, name, artifact] of [
  ['/', 'Estilo y Greña', 'inicio'],
  ['/cortes', 'Galería de cortes', 'cortes'],
  ['/cortes/wolfcut', 'Wolfcut', 'corte-wolfcut'],
  ['/servicios', 'Servicios y precios', 'servicios'],
  ['/servicios/corte-de-prueba', 'Corte de prueba', 'servicio-detalle'],
  ['/ubicacion', 'Ubicación y horarios', 'ubicacion'],
  ['/calendario', 'Calendario de citas', 'calendario'],
  ['/reservar', 'Reservar cita', 'reservar'],
  ['/privacidad', 'Aviso de privacidad', 'privacidad'],
  ['/terminos', 'Términos de reservación', 'terminos'],
  ['/pago/resultado', 'Estado del pago', 'resultado-del-pago'],
]) {
  test(`${route} renders at every required width`, async ({ page }, info) => {
    test.skip(route === '/servicios/corte-de-prueba' && !hasDb, 'Requires isolated PLAYWRIGHT_DATABASE_URL');
    const response = await page.goto(route);
    expect(response?.ok()).toBe(true);
    await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
    if (['/cortes/wolfcut', '/servicios/corte-de-prueba'].includes(route)) {
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://www.estiloygrena.com${route}`);
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', name);
      await expect(page.locator('.catalog-photos')).toHaveCount(0);
    }
    if (route === '/') {
      const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent() ?? '{}');
      expect(schema).toMatchObject({
        '@type': 'HairSalon', hasMap: brand.directions,
        address: { streetAddress: 'Gral. Plutarco Elías Calles 312-2, La Fuente', postalCode: '67154',
          addressLocality: 'Guadalupe', addressRegion: 'Nuevo León', addressCountry: 'MX' },
      });
    }
    if (route === '/privacidad') await expect(page.locator('main')).toContainText(brand.address);
    if (route === '/' || route === '/ubicacion') {
      await expect(page.locator('main address')).toHaveText(brand.address);
      await expect(page.locator('footer address')).toHaveText(brand.address);
      await expect(page.getByRole('link', { name: 'Abrir en Google Maps' })).toHaveAttribute('href', brand.directions);
      await expect(page.getByRole('link', { name: 'Cómo llegar' })).toHaveAttribute('href', brand.directions);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /312-2, La Fuente, 67154 Guadalupe/);
      const map = page.getByTitle('Ubicación de Estilo y Greña');
      await expect(map).toHaveAttribute('loading', 'lazy');
      await expect(map).toHaveAttribute('src', brand.mapEmbed);
      await expect(map).toBeHidden();
      await page.getByText('Ver mapa con el pin anterior', { exact: true }).click();
      await expect(map).toBeVisible();
      await expect(page.getByText('Nos mudamos a La Fuente.')).toBeVisible();
      await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /312-2/);
      await map.scrollIntoViewIfNeeded();
      await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /312-2/);
      const frame = await (await map.elementHandle())?.contentFrame();
      await frame?.waitForURL(/^https:\/\/www\.google\.com\/maps\/embed/, { waitUntil: 'load', timeout: 8_000 }).catch(() => {
        // The directions link stays visible if the external map is unavailable.
      });
    }
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 700 ? 844 : 1000 });
      await page.evaluate(async () => { await document.fonts.ready; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `overflow at ${width}px`).toBe(width);
      if (captures.includes(width)) {
        if (hasDb && (route === '/' || route === '/calendario')) {
          const calendar = page.locator('.availability-picker');
          const days = calendar.getByRole('button', { name: /· Disponible/ });
          await days.first().click();
          await calendar.getByRole('button', { name: /^\d\d:\d\d$/ }).first().click();
        }
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.screenshot({ path: info.outputPath(`${artifact}-${width}.png`), fullPage: true, animations: 'disabled' });
        if (route === '/' && (width === 390 || width === 1440)) {
          await page.locator('.site-header').screenshot({ path: info.outputPath(`navegacion-${width}.png`), animations: 'disabled' });
          await page.locator('.availability-sheet').screenshot({ path: info.outputPath(`disponibilidad-inicio-${width}.png`), animations: 'disabled' });
          await page.locator('.site-footer').screenshot({ path: info.outputPath(`pie-${width}.png`), animations: 'disabled' });
        }
      }
    }
  });
}

test('desktop routes and mobile dialog manage navigation, focus and contact links', async ({ page }, info) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  for (const [name, route] of [['Cortes', '/cortes'], ['Servicios', '/servicios'], ['Ubicación', '/ubicacion'], ['Calendario', '/calendario'], ['Inicio', '/']]) {
    const link = nav.getByRole('link', { name, exact: true });
    await link.click();
    await expect(page).toHaveURL(route);
    await expect(link).toHaveAttribute('aria-current', 'page');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const trigger = page.getByRole('button', { name: 'Menú de navegación' });
  const dialog = page.getByRole('dialog', { name: 'Menú de navegación' });
  await trigger.click();
  await expect(dialog.getByRole('button', { name: 'Cerrar menú' })).toBeFocused();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden');
  for (const [name, href] of [
    ['Instagram', 'https://www.instagram.com/estiloygrena/'],
    ['TikTok', 'https://www.tiktok.com/@estilo.y.grena'],
    ['WhatsApp', 'https://api.whatsapp.com/send?phone=5218112280184&text=Buen%20dia%2C%20quiero%20agendar%20una%20cita'],
  ]) {
    const link = dialog.getByRole('link', { name, exact: true });
    await expect(link).toHaveAttribute('href', href);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link.locator('svg')).toBeVisible();
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: info.outputPath('menu-movil-390.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden');
  await trigger.click();
  await dialog.getByRole('link', { name: 'Calendario' }).click();
  await expect(page).toHaveURL('/calendario');
  await expect(dialog).toBeHidden();
});

async function chooseSlot(page: Page) {
  await page.getByLabel('Servicio', { exact: true }).selectOption({ label: 'Corte de prueba' });
  await page.getByLabel('Barbero', { exact: true }).selectOption({ label: 'Barbero de prueba' });
  const calendar = page.locator('.availability-picker');
  const next = calendar.getByRole('button', { name: 'Mes siguiente' });
  if (await next.isEnabled()) {
    await next.click();
    await calendar.getByRole('button', { name: 'Mes anterior' }).click();
  }
  await calendar.getByRole('button', { name: /· Disponible/ }).first().click();
  const hour = calendar.getByRole('button', { name: /^\d\d:\d\d$/ }).first();
  await hour.click();
  return hour.innerText();
}

test('both public calendars preserve a real slot and the server rejects a stale selection', async ({ page }) => {
  test.skip(!hasDb, 'Requires isolated PLAYWRIGHT_DATABASE_URL');
  for (const route of ['/', '/calendario']) {
    await page.goto(route);
    if (route === '/calendario') {
      await page.getByRole('button', { name: 'Semana', exact: true }).click();
      const dates = page.getByRole('group', { name: 'Selecciona un día' }).getByRole('button');
      await expect(dates).toHaveCount(7);
      await page.getByRole('button', { name: 'Semana siguiente' }).click();
      await expect(dates).toHaveCount(7);
      await expect(page.getByRole('button', { name: 'Semana anterior' })).toBeEnabled();
      await page.getByRole('button', { name: 'Mes', exact: true }).click();
    }
    const hour = await chooseSlot(page);
    await page.getByRole('link', { name: 'Continuar a la reservación' }).click();
    await expect(page.getByRole('heading', { name: 'Tus datos de contacto' })).toBeVisible();
    await expect(page.locator('.contact-summary')).toContainText(hour);
    await expect(page.locator('.contact-summary')).toContainText('Corte de prueba');
    await expect(page.locator('.contact-summary')).toContainText('Barbero de prueba');

    const invalid = new URL(page.url());
    invalid.searchParams.set('hora', '180');
    await page.goto(invalid.toString());
    await expect(page.getByText('Revisa la disponibilidad y elige un horario para tu cita.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continuar', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: 'Atrás' }).click();
    await expect(page.getByRole('radio', { name: /Corte de prueba/ })).toBeChecked();
    await expect(page.getByLabel('Elige a tu barbero')).toHaveValue(invalid.searchParams.get('barbero')!);
  }
});

test('catalog editor publishes, relates, previews, and unpublishes content', async ({ page, browser, request }, info) => {
  test.skip(!hasDb, 'Requires isolated PLAYWRIGHT_DATABASE_URL');
  const tag = randomUUID().slice(0, 7);
  const name = `Estilo de prueba ${tag}`;
  const slug = `estilo-de-prueba-${tag}`;
  expect((await request.get(`/cortes/${slug}`)).status()).toBe(404);
  await page.goto('/admin/cortes');
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.getByLabel('Usuario').fill('test-owner');
  await page.getByLabel('Contraseña').fill('password-for-local-e2e-only');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Administración' }).getByRole('link', { name: 'Cortes' }).click();
  const creation = page.locator('.admin-detail').filter({ has: page.getByText('Nuevo corte', { exact: true }) });
  await creation.locator('summary').first().click();
  await creation.getByLabel('Nombre', { exact: true }).fill(name);
  await creation.getByLabel('Descripción breve').fill('Descripción breve de prueba.');
  const plainText = '<strong>Texto de prueba</strong>';
  await creation.getByLabel('Descripción detallada').fill(plainText);
  await creation.getByRole('checkbox', { name: 'Destacado' }).check();
  await creation.getByRole('checkbox', { name: 'Corte de prueba', exact: true }).check();
  const photoOptions = creation.getByLabel('Foto de portada').locator('option');
  const options = await photoOptions.evaluateAll(items => items.slice(1, 3).map(item => (item as HTMLOptionElement).value));
  expect(options).toHaveLength(2);
  await creation.getByLabel('Foto de portada').selectOption(options[0]);
  await creation.getByText('Fotos de la galería', { exact: true }).click();
  await creation.locator(`input[name="galleryImage"][value="${options[1]}"]`).check();
  await creation.getByRole('button', { name: 'Crear corte' }).click();
  await expect(creation.getByRole('status')).toContainText('Cambios guardados');
  const editor = page.locator('.admin-detail').filter({ has: page.locator('summary').filter({ hasText: name }) });
  await editor.locator('summary').first().click();
  const preview = editor.getByRole('link', { name: `Vista previa de ${name}` });
  const previewUrl = await preview.getAttribute('href');
  expect((await request.get(previewUrl!, { maxRedirects: 0 })).headers()['location']).toContain('/admin/login');
  await preview.click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page.getByText(plainText, { exact: true })).toBeVisible();
  await expect(page.locator('.catalog-copy strong')).toHaveCount(0);
  expect((await request.get(`/cortes/${slug}`)).status()).toBe(404);

  await page.getByRole('link', { name: 'Volver al editor de cortes' }).click();
  await editor.locator('summary').first().click();
  await editor.getByRole('checkbox', { name: 'Activo', exact: true }).check();
  await editor.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(editor.getByRole('status')).toContainText('Cambios guardados');
  const visitor = await browser.newPage();
  await visitor.goto(`http://localhost:3100/cortes/${slug}`);
  await expect(visitor.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(visitor.locator('.catalog-photos img')).toHaveCount(2);
  const reserve = visitor.getByRole('main').getByRole('link', { name: 'Reservar cita' });
  await reserve.click();
  await expect(visitor.getByRole('radio', { name: /Corte de prueba/ })).toBeChecked();
  expect(await (await request.get('/sitemap.xml')).text()).toContain(`/cortes/${slug}`);
  await visitor.goto('http://localhost:3100/');
  await expect(visitor.locator('.home-haircuts').getByRole('link', { name, exact: true }).first()).toBeVisible();

  await page.getByRole('navigation', { name: 'Administración' }).getByRole('link', { name: 'Servicios', exact: true }).click();
  const service = page.locator('.admin-detail').filter({ has: page.locator('summary').filter({ hasText: 'Corte de prueba' }) });
  await service.locator('summary').first().click();
  await expect(service.getByRole('checkbox', { name, exact: true })).toBeChecked();
  await service.getByLabel('Descripción breve').fill('Resumen editado desde el panel.');
  await service.getByLabel('Descripción detallada').fill('Detalle publicado desde el editor.');
  await service.getByLabel('Indicaciones antes de la cita').fill('Indicaciones de prueba.');
  await service.getByLabel('Foto de portada').selectOption(options[1]);
  await service.getByRole('checkbox', { name: 'Destacado' }).check();
  await service.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(service.getByRole('status')).toContainText('Cambios guardados');

  for (const width of [390, 1440]) {
    await visitor.setViewportSize({ width, height: 850 });
    await visitor.goto(`http://localhost:3100/cortes/${slug}`);
    await visitor.screenshot({ path: info.outputPath(`corte-con-fotografias-${width}.png`), fullPage: true, animations: 'disabled' });
    await visitor.goto('http://localhost:3100/servicios/corte-de-prueba');
    await expect(visitor.getByText('Detalle publicado desde el editor.')).toBeVisible();
    await expect(visitor.getByText('Indicaciones de prueba.')).toBeVisible();
    await expect(visitor.getByRole('link', { name, exact: true })).toBeVisible();
    await visitor.screenshot({ path: info.outputPath(`servicio-editado-${width}.png`), fullPage: true, animations: 'disabled' });
  }

  await page.goto('/admin/cortes');
  await editor.locator('summary').first().click();
  await editor.getByRole('checkbox', { name: 'Activo', exact: true }).uncheck();
  await editor.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(editor.getByRole('status')).toContainText('Cambios guardados');
  expect((await request.get(`/cortes/${slug}`)).status()).toBe(404);
  expect(await (await request.get('/sitemap.xml')).text()).not.toContain(`/cortes/${slug}`);
  await visitor.close();
});

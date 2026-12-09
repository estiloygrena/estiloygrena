import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import axe from 'axe-core';

const widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
const captures = [390, 768, 1280, 1440];
const sample = 'Corte de cabello';

async function iconBounds(page: Page) {
  return page.locator('.icon-button > svg:visible, .social-link > svg:visible, .photo-expand > svg:visible').evaluateAll(icons => {
    const bad: string[] = [];
    for (const icon of icons) {
      const box = icon.getBoundingClientRect();
      const parent = icon.parentElement!;
      const outer = parent.getBoundingClientRect();
      if (box.width < 15 || box.height < 15 || box.x < outer.x + 2 || box.y < outer.y + 2 ||
          box.right > outer.right - 2 || box.bottom > outer.bottom - 2) bad.push(parent.getAttribute('aria-label') ?? parent.className);
    }
    return bad;
  });
}

async function chooseTime(page: Page, picker = page.locator('.availability-picker')) {
  await picker.getByRole('button', { name: /· Disponible/ }).first().click();
  const time = picker.getByRole('button', { name: /^\d\d:\d\d$/ }).first();
  await time.click();
  return time.innerText();
}

async function shots(page: Page, info: TestInfo, name: string) {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath(`${name}-${width}.png`), fullPage: true, animations: 'disabled' });
  }
}

for (const [route, file, heading] of [
  ['/', 'inicio', 'Estilo y Greña'], ['/cortes', 'cortes', 'Cortes'], ['/cortes/wolfcut', 'wolfcut', 'Wolfcut'],
  ['/servicios', 'servicios', 'Servicios'], ['/servicios/corte-de-cabello', 'servicio-corte', sample],
  ['/servicios/tinte', 'servicio-tinte', 'Tinte'], ['/servicios/diseno-en-cabello', 'servicio-diseno', 'Diseño en cabello'],
  ['/ubicacion', 'ubicacion', 'Ubicación'], ['/calendario', 'calendario', 'Disponibilidad'], ['/reservar', 'reservar', 'Reservar cita'],
  ['/privacidad', 'privacidad', 'Aviso de privacidad'], ['/terminos', 'terminos', 'Términos de reservación'],
] as const) {
  test(`demo ${route} renders compact headings and intact icons at nine widths`, async ({ page, request }, info) => {
    const response = await page.goto(route);
    expect(response?.ok()).toBe(true);
    await expect(page.getByText('Vista previa local · datos y pagos de prueba')).toBeVisible();
    const title = page.getByRole('heading', { level: 1, name: heading, exact: true });
    await expect(title).toBeVisible();
    if (route === '/' || route === '/ubicacion') {
      const map = page.getByTitle('Ubicación de Estilo y Greña');
      await expect(map).toHaveAttribute('src', /^https:\/\/www\.google\.com\/maps\/embed\?pb=/);
      await expect(map).toHaveAttribute('loading', 'lazy');
      await expect(page.getByRole('main').getByRole('link', { name: 'Abrir en Google Maps' })).toBeVisible();
      await map.scrollIntoViewIfNeeded();
      const frame = await (await map.elementHandle())?.contentFrame();
      await frame?.waitForURL(/^https:\/\/www\.google\.com\/maps\/embed/, { waitUntil: 'load', timeout: 8_000 }).catch(() => {});
    }
    if (route === '/' || route === '/calendario') {
      await chooseTime(page);
      await expect(page.getByRole('link', { name: 'Continuar a la reservación' })).toHaveAttribute('href', /^\/reservar\?/);
    }
    if (route === '/') {
      await expect(page.getByRole('link', { name: 'Consultar disponibilidad', exact: true })).toHaveAttribute('href', '/calendario');
      await expect(page.getByRole('link', { name: 'Ver ubicación', exact: true })).toHaveAttribute('href', '/ubicacion');
      await expect(page.getByRole('link', { name: 'Ver servicios', exact: true })).toHaveAttribute('href', '/servicios');
      expect(await page.locator('.hero .collage').evaluate(el => getComputedStyle(el).gap)).toBe('0px');
      expect(await page.locator('.hero .collage img').evaluateAll(images =>
        new Set(images.map(img => new URL((img as HTMLImageElement).src).searchParams.get('url'))).size)).toBe(14);
      expect((await (await request.get('/robots.txt')).text())).toContain('Disallow: /');
      expect((await (await request.get('/sitemap.xml')).text())).not.toContain('/servicios/tinte');
    }
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 700 ? 844 : 960 });
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `overflow at ${width}px`).toBe(width);
      const size = await title.evaluate(node => parseFloat(getComputedStyle(node).fontSize));
      expect(size).toBeLessThanOrEqual(route === '/' ? (width <= 600 ? 42 : 60) : 48);
      expect(await iconBounds(page)).toEqual([]);
      if (captures.includes(width)) {
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.screenshot({ path: info.outputPath(`${file}-${width}.png`), fullPage: true, animations: 'disabled' });
        if (route === '/' && [390, 1440].includes(width)) {
          for (const [selector, name] of [['.site-header','navegacion'], ['.availability-sheet','calendario-inicio'], ['.home-location','mapa-inicio'], ['.site-footer','pie']]) {
            await page.locator(selector).screenshot({ path: info.outputPath(`${name}-${width}.png`), animations: 'disabled' });
          }
        }
      }
    }
  });
}

test('mobile menu and photo viewer retain visible, adequately spaced controls', async ({ page }, info) => {
  await page.addInitScript({ content: axe.source });
  await page.goto('/');
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    const trigger = page.getByRole('button', { name: 'Menú de navegación' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Menú de navegación' });
    await expect(dialog.getByRole('button', { name: 'Cerrar menú' })).toBeFocused();
    expect(await iconBounds(page)).toEqual([]);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe('hidden');
    if (width === 390) {
      await page.screenshot({ path: info.outputPath('menu-390.png'), animations: 'disabled' });
      const issues = await page.evaluate(async () => {
        const engine = (window as Window & { axe?: typeof axe }).axe!;
        return (await engine.run({ exclude: ['iframe'] }, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa'] } })).violations;
      });
      expect(issues.map(issue => issue.id)).toEqual([]);
    }
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /Ver foto 1/ }).click();
  await expect(page.getByRole('dialog', { name: 'Fotografía de corte' })).toBeVisible();
  expect(await iconBounds(page)).toEqual([]);
  await page.getByRole('button', { name: 'Siguiente foto' }).click();
  await expect(page.locator('figcaption')).toContainText('2 /');
  await page.screenshot({ path: info.outputPath('visor-390.png'), animations: 'disabled' });
});

async function openDemoPayment(page: Page, route: string) {
  await page.goto(route);
  await page.getByRole('combobox', { name: 'Servicio', exact: true }).selectOption({ label: sample });
  await page.getByRole('combobox', { name: 'Barbero', exact: true }).selectOption({ label: 'Alex' });
  const time = await chooseTime(page);
  await page.getByRole('link', { name: 'Continuar a la reservación' }).click();
  await expect(page.getByRole('heading', { name: 'Tus datos de contacto' })).toBeVisible();
  await expect(page.locator('.contact-summary')).toContainText(time);
  await expect(page.locator('.contact-summary')).toContainText('Alex');
  await page.getByRole('textbox', { name: 'Nombre' }).fill(`Persona de prueba ${randomUUID().slice(0, 6)}`);
  await page.getByRole('textbox', { name: 'Teléfono' }).fill('8110000000');
  await page.getByRole('button', { name: 'Revisar cita' }).click();
  await page.getByRole('radio', { name: 'Simular pago en línea' }).check();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Continuar al pago' }).click();
  await expect(page.getByRole('heading', { name: 'Pago de prueba' })).toBeVisible();
  expect(page.url()).toMatch(/\/pago\/demo\//);
  return time;
}

test('simulate approval, retry a rejection, leave a hold pending and expire it', async ({ page, request }, info) => {
  const accidentalRequests: string[] = [];
  page.on('request', request => { if (/mercadopago|r2\.cloudflarestorage/.test(new URL(request.url()).hostname)) accidentalRequests.push(request.url()); });
  await openDemoPayment(page, '/');
  const paymentPath = new URL(page.url()).pathname;
  expect((await request.get(paymentPath)).status()).toBe(404);
  await shots(page, info, 'pago-simulado');
  await page.getByRole('button', { name: 'Aprobar pago' }).click();
  await expect(page.getByRole('heading', { name: 'Cita confirmada' })).toBeVisible();
  await shots(page, info, 'pago-resultado');
  await page.getByRole('link', { name: 'Ver mi cita' }).click();
  await expect(page).toHaveURL(/\/reservacion\/[a-f0-9]{64}$/);
  await expect(page.getByRole('heading', { name: 'Cita confirmada' })).toBeVisible();
  await expect(page.locator('.details-list')).toContainText(sample);
  await shots(page, info, 'cita-confirmada');
  const oldTime = await page.locator('.details-list').innerText();
  await page.getByText('Cambiar de horario', { exact: true }).click();
  await page.getByRole('button', { name: /· Disponible/ }).first().click();
  await page.getByRole('button', { name: /^\d\d:\d\d$/ }).last().click();
  await page.getByRole('button', { name: 'Guardar nuevo horario' }).click();
  await expect(page.getByRole('status')).toContainText('Se actualizó el horario');
  expect(await page.locator('.details-list').innerText()).not.toBe(oldTime);
  await page.getByText('Cancelar cita', { exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar cancelación' }).click();
  await expect(page.getByRole('heading', { name: 'Cita cancelada' })).toBeVisible();

  await openDemoPayment(page, '/calendario');
  await page.getByRole('button', { name: 'Rechazar pago' }).click();
  await expect(page.getByRole('heading', { name: 'Pago rechazado' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver mi cita' }).click();
  await expect(page.locator('.details-list')).toContainText('Pago rechazado');
  await page.getByRole('button', { name: 'Continuar al pago' }).click();
  await page.getByRole('button', { name: 'Dejar pendiente' }).click();
  await expect(page.getByRole('heading', { name: 'Pendiente de pago' })).toBeVisible();

  await openDemoPayment(page, '/calendario');
  await page.getByRole('button', { name: 'Vencer apartado' }).click();
  await expect(page.getByRole('heading', { name: 'Apartado vencido' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver mi cita' }).click();
  await expect(page.getByRole('button', { name: 'Continuar al pago' })).toHaveCount(0);
  expect(accidentalRequests).toEqual([]);
});

test('admin can inspect appointments, reconcile demo payments and upload a local image', async ({ page, request }, info) => {
  expect((await request.post('/api/admin/galeria', { multipart: { alt: 'Sin autorización' } })).status()).toBe(401);
  await openDemoPayment(page, '/calendario');
  await page.getByRole('button', { name: 'Dejar pendiente' }).click();
  await expect(page.getByRole('heading', { name: 'Pendiente de pago' })).toBeVisible();
  await page.goto('/admin/login');
  await page.getByLabel('Usuario').fill('demo');
  await page.getByLabel('Contraseña').fill('estilo-demo-local');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  for (const path of ['/admin', '/admin/calendario', '/admin/citas', '/admin/cortes', '/admin/servicios', '/admin/barberos',
    '/admin/galeria', '/admin/horarios', '/admin/configuracion', '/admin/pagos']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(await iconBounds(page)).toEqual([]);
    }
  }
  await expect(page.getByText('Pago de prueba', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Conciliar pago de prueba' }).first().click();
  await expect(page.getByText('Conciliación de prueba completada.')).toBeVisible();
  await page.goto('/admin/galeria');
  await page.locator('input[type=file][multiple]').setInputFiles(resolve('public/images/cortes/corte-001.jpeg'));
  const label = `Imagen de prueba ${randomUUID().slice(0, 6)}`;
  await page.getByLabel('Texto alternativo de corte-001.jpeg').fill(label);
  await page.getByRole('button', { name: 'Subir fotos' }).click();
  await expect(page.getByText('Fotos guardadas: 1.')).toBeVisible();
  const image = page.getByRole('img', { name: label, exact: true });
  await expect(image).toBeVisible();
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const url = new URL((await image.getAttribute('src'))!, page.url());
  const local = url.searchParams.get('url')!;
  expect(local).toMatch(/^\/api\/demo\/media\//);
  expect((await request.get(local)).headers()['content-type']).toBe('image/webp');
  await shots(page, info, 'admin-galeria');
});

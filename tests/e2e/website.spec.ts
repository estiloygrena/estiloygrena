import { expect, test, type Page } from '@playwright/test';
import { randomInt, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { brand } from '../../src/lib/brand';
import { hmac } from '../../src/lib/security';
import { addDays, dayKey } from '../../src/lib/dates';

const widths = [320,360,375,390,430,768,1024,1066,1280,1440,1920];
const visuals = [390,768,1280,1440];
const origin = 'http://localhost:3100';
const hasDb = Boolean(process.env.PLAYWRIGHT_DATABASE_URL);
const label = `Prueba ${randomUUID().slice(0, 7)}`;
const localDay = dayKey();

test(`public photography and navigation at ${widths.length} widths`, async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 700 ? 840 : 1024 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Estilo y Greña' })).toBeVisible();
    const collage = page.locator('.hero-grid');
    const tiles = collage.locator('.collage-tile img:visible');
    const expectedCount = width <= 1000 ? 12 : 14;
    await expect(tiles).toHaveCount(expectedCount);
    const photos = await tiles.evaluateAll(images =>
      new Set(images.map(img => new URL((img as HTMLImageElement).src).searchParams.get('url'))).size);
    expect(photos).toBe(expectedCount);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (visuals.includes(width)) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: info.outputPath(`inicio-${width}.png`), fullPage: true, animations: 'disabled' });
    }
  }
  await page.setViewportSize({ width: 390, height: 840 });
  await page.getByRole('button', { name: 'Menú de navegación' }).click();
  await expect(page.getByRole('navigation', { name: 'Navegación móvil' }).getByText('Ubicación')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Navegación móvil' })).toBeHidden();
  await page.getByRole('button', { name: /Ver foto 1/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.locator('figcaption')).toContainText('2 /');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: /Ver foto 1/ })).toBeFocused();
  expect(errors).toEqual([]);
});

async function chooseBooking(page: Page, service: string, name: string) {
  await page.goto('/reservar');
  await page.getByRole('radio', { name: new RegExp(service) }).check();
  await page.getByLabel('Elige a tu barbero').selectOption({ label: 'Barbero de prueba' });
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  const days = page.getByRole('button', { name: /· Disponible/ });
  await expect(days.first()).toBeVisible();
  await days.nth(Math.min(3, await days.count() - 1)).click();
  const slot = page.getByRole('button', { name: /^\d\d:\d\d$/ }).first();
  await expect(slot).toBeVisible();
  await slot.click();
  return async () => {
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await page.getByRole('textbox', { name: 'Nombre' }).fill(name);
    await page.getByRole('textbox', { name: 'Teléfono' }).fill('8112345678');
    await page.getByRole('button', { name: 'Revisar cita' }).click();
    await expect(page.getByRole('heading', { name: 'Revisa tu cita' })).toBeVisible();
    await page.getByRole('checkbox').check();
    await expect(page.locator('.details-list')).toContainText('$420.00');
  };
}

test('shop booking, private calendar, changes, and cancellation', async ({ page }, info) => {
  test.skip(!hasDb, 'Requires isolated PLAYWRIGHT_DATABASE_URL');
  const review = await chooseBooking(page, 'Corte de prueba', label);
  for (const width of visuals) {
    await page.setViewportSize({ width, height: 950 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath(`calendario-${width}.png`), fullPage: true, animations: 'disabled' });
  }
  await review();
  await expect(page.locator('.details-list')).toContainText(brand.address);
  await expect(page.getByRole('radio', { name: 'Pagar en la barbería' })).toBeChecked();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: info.outputPath('revision-movil.png'), fullPage: true, animations: 'disabled' });
  let managementHref: string | undefined;
  await page.route('**/api/reservas', async route => {
    const response = await route.fetch();
    managementHref = (await response.json()).manage;
    await route.fulfill({ response });
  }, { times: 1 });
  await page.getByRole('button', { name: 'Confirmar cita' }).click();
  await expect(page.getByRole('heading', { name: 'Cita confirmada' })).toBeVisible();
  await expect(page.locator('.details-list')).toContainText(brand.address);
  await expect(page.getByRole('main').getByRole('link', { name: 'Cómo llegar' })).toHaveAttribute('href', brand.directions);
  const manageUrl = page.url();
  expect(new URL(manageUrl).origin).toBe(origin);
  expect(managementHref).toBe(manageUrl);
  const icsHref = await page.getByRole('link', { name: 'Agregar al calendario' }).getAttribute('href');
  const event = (await (await page.request.get(icsHref!)).text()).replaceAll('\r\n ', '');
  expect(event).toContain('BEGIN:VEVENT');
  expect(event).toContain(`LOCATION:${brand.address.replaceAll(',', '\\,')}\r\n`);
  expect((await page.request.get(`/reservacion/${'f'.repeat(64)}`)).status()).toBe(404);
  expect((await page.request.get(manageUrl)).headers()['cache-control']).toContain('no-store');
  await page.screenshot({ path: info.outputPath('confirmacion-movil.png'), fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: info.outputPath('confirmacion-1440.png'), fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText('Cambiar de horario', { exact: true }).click();
  const days = page.getByRole('button', { name: /· Disponible/ });
  await expect(days.first()).toBeVisible();
  await days.first().click();
  await page.getByRole('button', { name: /^\d\d:\d\d$/ }).last().click();
  await page.getByRole('button', { name: 'Guardar nuevo horario' }).click();
  await expect(page.getByRole('status')).toContainText('Se actualizó');
  await page.getByText('Cancelar cita', { exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar cancelación' }).click();
  await expect(page.getByRole('heading', { name: 'Cita cancelada' })).toBeVisible();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copiar enlace de mi cita' }).click();
  await expect(page.getByText('Enlace copiado.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(manageUrl);
});

test('mocked hosted payment stays pending until a verified webhook', async ({ page, request }, info) => {
  test.skip(!hasDb, 'Requires isolated PLAYWRIGHT_DATABASE_URL');
  let ref: string | null = null;
  await page.route('https://sandbox.mercadopago.com.mx/**', async route => {
    ref = new URL(route.request().url()).searchParams.get('ref');
    await route.fulfill({ contentType: 'text/html', body: `<a href="${origin}/pago/resultado?referencia=${ref}&amp;status=approved">Regresar al sitio</a>` });
  });
  const review = await chooseBooking(page, 'Servicio con anticipo', `${label} pago`);
  await review();
  await page.getByRole('button', { name: 'Continuar al pago' }).click();
  await expect(page).toHaveURL(/sandbox.mercadopago.com.mx/);
  expect(ref).toMatch(/^[0-9a-f-]{36}$/);
  await page.getByText('Regresar al sitio').click();
  await expect(page.getByRole('heading', { name: 'Pendiente de pago' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('pago-pendiente.png'), fullPage: true });
  const id = String(randomInt(10000000, 99000000));
  const timestamp = Date.now().toString();
  const signed = `id:${id};request-id:payment-test;ts:${timestamp};`;
  await writeFile(resolve('test-results/provider-payment.json'), JSON.stringify({
    id, status: 'approved', currency_id: 'MXN', collector_id: '100047', external_reference: ref, transaction_amount: 170,
    transaction_amount_refunded: 0, live_mode: false, date_created: new Date().toISOString(), date_approved: new Date().toISOString(), date_last_updated: new Date().toISOString(),
  }));
  const webhook = `/api/mercado-pago/webhook?type=payment&data.id=${id}`;
  expect((await request.post(webhook, { headers: { 'x-request-id': 'payment-test', 'x-signature': 'invalid' } })).status()).toBe(401);
  const response = await request.post(webhook, { headers: { 'x-request-id': 'payment-test',
    'x-signature': `ts=${timestamp},v1=${hmac('e2e-fixture-webhook-secret-test-only', signed)}` } });
  expect(response.status()).toBe(200);
  await page.getByRole('link', { name: 'Ver mi cita' }).click();
  await expect(page.getByRole('heading', { name: 'Cita confirmada' })).toBeVisible();
  await expect(page.locator('.details-list')).toContainText('$250.00');
  const privateUrl = page.url();
  await page.goto('/admin/login');
  await page.getByLabel('Usuario').fill('test-owner');
  await page.getByLabel('Contraseña').fill('password-for-local-e2e-only');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.getByRole('navigation', { name: 'Administración' }).getByRole('link', { name: 'Citas', exact: true }).click();
  await page.getByRole('textbox', { name: 'Nombre, teléfono o folio' }).fill(`${label} pago`);
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByRole('link', { name: `${label} pago`, exact: true }).click();
  await page.getByText('Emitir reembolso', { exact: true }).click();
  const refund = page.getByRole('button', { name: 'Confirmar reembolso en Mercado Pago' });
  await page.locator('details[open]').getByLabel('Importe en MXN').fill('50');
  await refund.click();
  await expect(page.getByText('Reembolsado $50.00')).toBeVisible();
  await page.goto(privateUrl);
  await expect(page.locator('.details-list')).toContainText('Reembolso parcial');
});

test('admin login, catalog, hours, manual bookings, local gallery and logout', async ({ page, request }, info) => {
  test.skip(!hasDb, 'Requires isolated PLAYWRIGHT_DATABASE_URL');
  await page.goto('/admin/configuracion');
  await expect(page).toHaveURL(/\/admin\/login/);
  expect((await request.post('/api/admin/galeria', { multipart: { alt: 'Denied' } })).status()).toBe(401);
  await page.getByLabel('Usuario').fill('test-owner');
  await page.getByLabel('Contraseña').fill('incorrecta');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByText('Usuario o contraseña incorrectos.')).toBeVisible();
  await page.getByLabel('Contraseña').fill('password-for-local-e2e-only');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  for (const width of visuals) {
    await page.setViewportSize({ width, height: 990 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath(`admin-resumen-${width}.png`), fullPage: true });
  }
  await page.getByRole('link', { name: 'Servicios', exact: true }).click();
  const newService = page.getByText('Nuevo servicio', { exact: true });
  await newService.click();
  const createService = newService.locator('..');
  await createService.getByLabel('Nombre', { exact: true }).fill(`Servicio ${label}`);
  await createService.getByLabel('Precio en MXN').fill('350');
  await createService.getByLabel('Activo', { exact: true }).check();
  await createService.getByLabel('Barbero de prueba', { exact: true }).check();
  await createService.getByRole('button', { name: 'Crear servicio' }).click();
  await expect(page.locator('summary').filter({ hasText: `Servicio ${label}` })).toBeVisible();
  await page.locator('summary').filter({ hasText: `Servicio ${label}` }).click();
  const service = page.locator('details').filter({ has: page.locator('summary').filter({ hasText: `Servicio ${label}` }) });
  await service.getByLabel('Precio en MXN').fill('375');
  await service.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(service.getByRole('status')).toContainText('Cambios guardados');
  await page.screenshot({ path: info.outputPath('admin-servicio.png'), fullPage: true });

  await page.getByRole('link', { name: 'Barberos', exact: true }).click();
  const newBarber = page.getByText('Nuevo barbero', { exact: true });
  await newBarber.click();
  const createBarber = newBarber.locator('..');
  await createBarber.getByLabel('Nombre', { exact: true }).fill(`Barbero ${label}`);
  await createBarber.getByRole('button', { name: 'Crear barbero' }).click();
  const summary = page.locator('summary').filter({ hasText: `Barbero ${label}` });
  await expect(summary).toBeVisible();
  await summary.click();
  const barber = page.locator('details').filter({ has: summary });
  await barber.getByLabel('Descripción').fill('Perfil de prueba');
  await barber.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(barber.getByRole('status')).toContainText('Cambios guardados');
  await page.screenshot({ path: info.outputPath('admin-barbero.png'), fullPage: true });

  await page.getByRole('link', { name: 'Horarios', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Horario semanal' })).toBeVisible();
  await page.getByRole('button', { name: 'Guardar horario semanal' }).click();
  await expect(page.getByRole('status')).toContainText('Cambios guardados');
  await page.screenshot({ path: info.outputPath('admin-horarios.png'), fullPage: true });

  await page.getByRole('link', { name: 'Calendario', exact: true }).click();
  await page.getByRole('combobox', { name: 'Vista', exact: true }).selectOption('mes');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(page.locator('.admin-month')).toBeVisible();
  await page.screenshot({ path: info.outputPath('admin-calendario.png'), fullPage: true });
  await page.getByRole('link', { name: 'Nueva cita' }).click();
  await page.locator('select[name=serviceId]').selectOption({ label: `Servicio ${label}` });
  await page.locator('input[name=day]').fill(addDays(localDay, randomInt(5, 120)));
  await page.getByRole('combobox', { name: 'Hora de inicio' }).selectOption('1020');
  await page.getByLabel('Nombre del cliente').fill(`Cliente ${label}`);
  await page.getByLabel('Teléfono', { exact: true }).fill('8112345678');
  await page.getByRole('button', { name: 'Registrar cita' }).click();
  await page.getByRole('link', { name: 'Ver cita' }).click();
  await expect(page.getByRole('heading', { name: `Cliente ${label}` })).toBeVisible();
  await page.getByText('Registrar pago en efectivo', { exact: true }).click();
  await page.getByRole('button', { name: 'Registrar efectivo' }).click();
  await expect(page.getByText('Efectivo · $375.00')).toBeVisible();
  await page.screenshot({ path: info.outputPath('admin-cita.png'), fullPage: true });

  await page.getByRole('link', { name: 'Galería', exact: true }).click();
  const photo = page.locator('.admin-gallery > section').first();
  await photo.getByLabel('Texto alternativo').fill('Foto local editada en una prueba');
  await photo.getByLabel('Aplicar recorte al collage').check();
  await photo.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(photo.getByRole('status')).toContainText('Cambios guardados');
  const publicSite = await page.context().newPage();
  await publicSite.goto('/');
  const collage = publicSite.locator('.hero-grid .collage-tile');
  await expect(collage.locator('img[src*="corte-014"]')).toHaveCount(1);
  expect(await collage.locator('img').evaluateAll(images => new Set(images.map(i => new URL((i as HTMLImageElement).src).searchParams.get('url'))).size)).toBe(14);
  await publicSite.close();
  const oldSession = (await page.context().cookies()).find(item => item.name.endsWith('eg-admin'));
  expect(oldSession).toBeDefined();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/admin\/login/);
  expect((await page.context().cookies()).some(item => item.name.endsWith('eg-admin'))).toBe(false);
  await page.goto('/admin/citas');
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.context().addCookies([oldSession!]);
  await page.goto('/admin/configuracion');
  await expect(page).toHaveURL(/\/admin\/login/);
});

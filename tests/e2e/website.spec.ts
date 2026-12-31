import { expect, test, type Page } from '@playwright/test';
import { randomInt, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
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
    await expect(tiles.nth(1)).toHaveAttribute('fetchpriority', 'high');
    await expect(page.locator('.hero-panel .brand-logo')).toHaveAttribute('srcset', /_next\/image/);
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
    if (service === 'Servicio con anticipo') await page.getByLabel(/Correo/).fill('synthetic@example.invalid');
    const optIn = page.getByRole('checkbox', { name: /Quiero recibir por WhatsApp/ });
    await expect(optIn).not.toBeChecked();
    if (service === 'Corte de prueba') await optIn.check();
    await page.getByRole('button', { name: 'Revisar cita' }).click();
    await expect(page.getByRole('heading', { name: 'Revisa tu cita' })).toBeVisible();
    await page.getByRole('checkbox').check();
    await expect(page.locator('.details-list')).toContainText(service === 'Corte de prueba' ? '$420.00' : '$350.00');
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
  await expect(page.getByRole('radio', { name: 'Pagar en el local' })).toBeChecked();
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
  const manageUrl = page.url();
  expect(new URL(manageUrl).origin).toBe(origin);
  expect(managementHref).toBe(manageUrl);
  await expect(page.locator('.details-list')).toContainText(brand.address);
  await expect(page.getByRole('main').getByRole('link', { name: 'Cómo llegar' })).toHaveAttribute('href', brand.directions);
  const icsHref = await page.getByRole('link', { name: 'Agregar al calendario' }).getAttribute('href');
  const event = (await (await page.request.get(icsHref!)).text()).replace(/\r\n /g, '');
  expect(event).toContain('BEGIN:VEVENT');
  expect(event).toContain(`LOCATION:${brand.address.replaceAll(',', '\\,')}\r\n`);
  expect(event).toMatch(/DTSTART:\d{8}T\d{6}Z/);
  await expect(page.getByRole('link', { name: 'Google Calendar' })).toHaveAttribute('href', /America%2FMonterrey/);
  await expect(page.getByRole('link', { name: 'Outlook' })).toHaveAttribute('href', /312-2/);
  expect((await page.request.get(`/reservacion/${'f'.repeat(64)}`)).status()).toBe(404);
  expect((await page.request.get(manageUrl)).headers()['cache-control']).toContain('no-store');
  await page.screenshot({ path: info.outputPath('confirmacion-movil.png'), fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: info.outputPath('confirmacion-1440.png'), fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /Desactivar avisos/ }).click();
  await expect(page.getByRole('status')).toContainText('Desactivaste');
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

test('Checkout Pro redirects on mobile and recovers without cookies using only a signed summary', async ({ page, request, browser }, info) => {
  test.skip(!hasDb, 'Requires isolated PLAYWRIGHT_DATABASE_URL');
  await page.setViewportSize({ width: 390, height: 844 });
  const file = resolve('test-results/provider-payment.json');
  await page.route('https://www.mercadopago.com.mx/checkout/**', route => route.fulfill({ contentType: 'text/html', body: '<p>Checkout de prueba</p>' }));
  const review = await chooseBooking(page, 'Servicio con anticipo', `${label} pago`);
  await review();
  await expect(page.getByRole('radio', { name: 'Pagar en el local' })).toBeChecked();
  await page.getByRole('radio', { name: /Pagar el total/ }).check();
  await expect(page.getByRole('button', { name: /Apartar y pagar .350/ })).toBeDisabled();
  await expect(page.locator('dl').filter({ hasText: 'Saldo en el local' })).toContainText('$0.00');
  await page.locator('main').screenshot({ path: info.outputPath('total-movil.png'), animations: 'disabled' });
  await page.getByRole('radio', { name: /Pagar anticipo/ }).check();
  await page.getByRole('checkbox').check();
  await expect(page.getByRole('button', { name: /Apartar y pagar .105/ })).toBeEnabled();
  await page.locator('main').screenshot({ path: info.outputPath('anticipo-movil.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.locator('main').screenshot({ path: info.outputPath('anticipo-escritorio.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /Apartar y pagar .105/ }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  const privateUrl = page.url();
  await page.locator('main').screenshot({ path: info.outputPath('apartado-movil.png'), animations: 'disabled' });
  await page.getByRole('button', { name: /Pagar .105.*Mercado Pago/ }).click();
  await expect(page.getByText('Checkout de prueba')).toBeVisible();
  const data = JSON.parse(await readFile(file, 'utf8'));
  const other = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await other.goto(data.returnUrl + '&status=approved');
  await expect(other.getByRole('heading', { name: 'Pendiente de pago' })).toBeVisible();
  await expect(other.locator('body')).not.toContainText(label);
  await expect(other.getByText('Ver mi cita')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByText(/Estamos verificando/)).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Pendiente de pago' })).toBeVisible();
  await page.locator('main').screenshot({ path: info.outputPath('pago-pendiente.png'), animations: 'disabled' });
  for (const width of [320,375,390,430,768,1024,1440,1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  const id = data.id;
  data.status = 'processed';
  data.status_detail = 'accredited';
  data.total_paid_amount = '105.00';
  data.last_updated_date = new Date().toISOString();
  Object.assign(data.transactions.payments[0], { paid_amount: '105.00', status: 'processed', status_detail: 'accredited' });
  await writeFile(file, JSON.stringify(data));
  const timestamp = Date.now().toString();
  const signed = `id:${id.toLowerCase()};request-id:payment-test;ts:${timestamp};`;
  const webhook = `/webhooks?type=order&data.id=${id}`;
  expect((await request.post(webhook, { headers: { 'x-request-id': 'payment-test', 'x-signature': 'invalid' } })).status()).toBe(401);
  const headers = { 'x-request-id': 'payment-test',
    'x-signature': `ts=${timestamp},v1=${hmac('e2e-fixture-webhook-secret-test-only', signed)}` };
  for (const path of [webhook, webhook.replace('/webhooks','/api/mercado-pago/webhook')]) {
    expect((await request.post(path, { headers, maxRedirects: 0 })).status()).toBe(200);
  }
  await other.reload();
  await expect(other.getByRole('heading', { name: 'Cita confirmada' })).toBeVisible();
  await other.locator('main').screenshot({ path: info.outputPath('retorno-movil.png'), animations: 'disabled' });
  await other.goto(data.returnUrl.split('&')[0] + '&status=approved');
  await expect(other.locator('.details-list')).toHaveCount(0);
  await other.close();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Cita confirmada' })).toBeVisible();
  await expect(page.locator('.details-list')).toContainText('$245.00');
  await page.goto('/admin/login');
  await page.getByLabel('Usuario').fill('test-owner');
  await page.getByLabel('Contraseña').fill('password-for-local-e2e-only');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.getByRole('navigation', { name: 'Administración' }).getByRole('link', { name: 'Citas', exact: true }).click();
  await page.getByRole('textbox', { name: 'Nombre, teléfono o folio' }).fill(`${label} pago`);
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByRole('link', { name: `${label} pago`, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Historial de pagos' })).toBeVisible();
  await page.getByText('Registrar pago en efectivo', { exact: true }).click();
  await expect(page.locator('details[open]').getByLabel('Importe en MXN')).toHaveValue('245');
  const history = page.getByRole('heading', { name: 'Historial de pagos' }).locator('..');
  await history.screenshot({ path: info.outputPath('liquidar-saldo.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Registrar efectivo' }).click();
  await expect(page.getByText('Efectivo · $245.00')).toBeVisible();
  await expect(page.getByText('Registrar pago en efectivo', { exact: true })).toHaveCount(0);
  await page.locator('.admin-two').first().screenshot({ path: info.outputPath('cita-admin.png'), animations: 'disabled' });
  await page.getByText('Emitir reembolso', { exact: true }).click();
  const refund = page.getByRole('button', { name: 'Confirmar reembolso en Mercado Pago' });
  await page.locator('details[open]').getByLabel('Importe en MXN').fill('50');
  await page.getByRole('checkbox', { name: /Confirmo el importe/ }).check();
  await history.screenshot({ path: info.outputPath('autorizar-reembolso.png'), animations: 'disabled' });
  await refund.click();
  await expect(page.getByText('Reembolsado $50.00')).toBeVisible();
  await history.screenshot({ path: info.outputPath('historial-pagos.png'), animations: 'disabled' });
  await page.goto(privateUrl);
  await expect(page.locator('.details-list')).toContainText('Reembolso parcial');
});

test('enables the three payment choices for one service in the admin editor', async ({ page }, info) => {
  test.skip(!hasDb, 'Requires isolated PLAYWRIGHT_DATABASE_URL');
  await page.goto('/admin/login');
  await page.getByLabel('Usuario').fill('test-owner');
  await page.getByLabel('Contraseña').fill('password-for-local-e2e-only');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.getByRole('navigation', { name: 'Administración' }).getByRole('link', { name: 'Servicios', exact: true }).click();
  const name = 'Política ' + label;
  const heading = page.getByText('Nuevo servicio', { exact: true });
  await heading.click();
  const create = heading.locator('..');
  await create.getByLabel('Nombre', { exact: true }).fill(name);
  await create.getByLabel('Precio en MXN').fill('350');
  await create.getByLabel('Activo', { exact: true }).check();
  await create.getByLabel('Barbero de prueba', { exact: true }).check();
  await create.getByLabel('Forma de pago').selectOption('IN_SHOP');
  await create.getByRole('button', { name: 'Crear servicio' }).click();
  const summary = page.locator('summary').filter({ hasText: name });
  await summary.click();
  const edit = page.locator('details').filter({ has: summary });
  await edit.getByLabel('Forma de pago').selectOption('PERCENT');
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(edit.getByRole('alert')).toContainText('anticipo mayor que cero');
  await edit.getByLabel('Anticipo en porcentaje').fill('30');
  await edit.getByLabel(/Ofrecer también pago total/).check();
  await edit.getByLabel(/Ofrecer también pago en barbería/).check();
  await edit.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(edit.getByRole('status')).toContainText('Cambios guardados');
  await expect(edit).toContainText('Anticipo de $105.00');
  await edit.screenshot({ path: info.outputPath('metodos-admin.png'), animations: 'disabled' });
  const review = await chooseBooking(page, name, label);
  await review();
  await expect(page.getByRole('radio', { name: 'Pagar en el local' })).toBeChecked();
  await expect(page.getByRole('radio', { name: /Pagar anticipo.*105/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Pagar el total.*350/ })).toBeVisible();
});

test('admin can pause and restore hosted checkout without disabling shop payments', async ({ page }) => {
  test.skip(!hasDb, 'Requires isolated PLAYWRIGHT_DATABASE_URL');
  await page.goto('/admin/login');
  await page.getByLabel('Usuario').fill('test-owner');
  await page.getByLabel('Contraseña').fill('password-for-local-e2e-only');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await page.goto('/admin/configuracion');
  const form = page.locator('form').filter({ has: page.getByLabel('Habilitar Mercado Pago') });
  const toggle = form.getByLabel('Habilitar Mercado Pago');
  for (const enabled of [false, true]) {
    await expect(toggle).toBeEnabled();
    await toggle.setChecked(enabled);
    await form.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(form.getByRole('status')).toContainText('Cambios guardados');
    await page.reload();
    await expect(toggle).toBeChecked({ checked: enabled });
    await expect(form.getByLabel('Habilitar pago en barbería')).toBeChecked();
  }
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

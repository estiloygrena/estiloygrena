import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { brand } from '../../src/lib/brand';
import { dayKey } from '../../src/lib/dates';

const hasDb = Boolean(process.env.PLAYWRIGHT_DATABASE_URL);
const origin = 'http://localhost:3100';
const widths = [390, 768, 1280, 1440];

async function capture(page: Page, info: TestInfo, view: string) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath(`${view}-${width}.png`), animations: 'disabled' });
  }
}

async function login(page: Page) {
  await page.getByLabel('Usuario').fill('test-owner');
  await page.getByLabel('Contraseña').fill('password-for-local-e2e-only');
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
}

test('public policy, booking, payment result and not-found screens', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.locator('.preview-note')).toHaveCount(0);
  expect((await page.request.get('/pago/demo/db443208-6686-4c77-bc89-2b733d8e8a7d')).status()).toBe(404);
  expect((await page.request.get('/api/demo/media/db443208-6686-4c77-bc89-2b733d8e8a7d')).status()).toBe(404);
  await page.locator('.desktop-nav').getByRole('link', { name: 'Ubicación' }).click();
  await expect(page).toHaveURL(/\/ubicacion$/);
  await expect(page.getByRole('link', { name: 'Abrir en Google Maps' })).toHaveAttribute('href', /^https:\/\/www\.google\.com/);
  await page.getByRole('link', { name: 'Aviso de privacidad' }).click();
  await expect(page.getByRole('heading', { name: 'Aviso de privacidad' })).toBeVisible();
  await capture(page, info, 'privacidad');
  await page.getByRole('link', { name: 'Términos de reservación' }).click();
  await expect(page.getByRole('heading', { name: 'Términos de reservación' })).toBeVisible();
  await capture(page, info, 'terminos');
  await page.goto('/pago/resultado?status=approved');
  await expect(page.getByRole('heading', { name: 'Estado del pago' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver mi cita' })).toHaveCount(0);
  await capture(page, info, 'resultado');
  const missing = await page.goto(`/reservacion/${'a'.repeat(64)}`);
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole('link', { name: 'Volver al inicio' })).toBeVisible();
  await capture(page, info, 'no-encontrada');
  await page.goto('/reservar');
  await expect(page.getByRole('heading', { level: 1, name: 'Reservar cita' })).toBeVisible();
  await capture(page, info, 'reservar');
});

test('recovers when a calendar request fails and the selected slot becomes stale', async ({ page }, info) => {
  test.skip(!hasDb, 'Requires isolated PLAYWRIGHT_DATABASE_URL');
  await page.route('**/api/disponibilidad?*', route => route.abort(), { times: 1 });
  await page.goto('/reservar');
  await page.getByRole('radio', { name: /Corte de prueba/ }).check();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(page.getByText('No se pudo consultar la disponibilidad.')).toBeVisible();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('button', { name: /· Disponible/ }).first()).toBeVisible();
  await page.getByRole('button', { name: /· Disponible/ }).first().click();
  await page.getByRole('button', { name: /^\d\d:\d\d$/ }).first().click();
  await page.getByRole('button', { name: 'Mes siguiente' }).click();
  await expect(page.getByRole('button', { name: 'Continuar', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Mes anterior' }).click();
  await page.getByRole('button', { name: /· Disponible/ }).first().click();
  await page.getByRole('button', { name: /^\d\d:\d\d$/ }).first().click();
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await page.getByRole('button', { name: 'Revisar cita' }).click();
  await expect(page.getByText('Escribe tu nombre.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Nombre' }).fill('Cita de auditoría');
  await page.getByRole('textbox', { name: 'Teléfono' }).fill('8112345678');
  await page.getByRole('button', { name: 'Revisar cita' }).click();
  await page.getByRole('checkbox').check();
  await capture(page, info, 'revision');
  await page.route('**/api/reservas', route => route.fulfill({
    status: 409, json: { code: 'slot-unavailable', error: 'Ese horario ya no está disponible. Elige otro horario.' },
  }), { times: 1 });
  await page.getByRole('button', { name: 'Confirmar cita' }).click();
  await expect(page.getByRole('button', { name: 'Elegir otro horario' })).toBeVisible();
  await page.getByRole('button', { name: 'Elegir otro horario' }).click();
  await expect(page.getByRole('button', { name: 'Continuar', exact: true })).toBeDisabled();
});

test('admin routes, filters, status controls and paused booking', async ({ page }, info) => {
  test.skip(!hasDb, 'Requires isolated PLAYWRIGHT_DATABASE_URL');
  const admin = [
    ['Resumen', '/admin', 'resumen'], ['Calendario', '/admin/calendario', 'calendario'],
    ['Citas', '/admin/citas', 'citas'], ['Servicios', '/admin/servicios', 'servicios'], ['Cortes', '/admin/cortes', 'cortes'],
    ['Barberos', '/admin/barberos', 'barberos'], ['Horarios', '/admin/horarios', 'horarios'],
    ['Galería', '/admin/galeria', 'galeria'], ['Pagos', '/admin/pagos', 'pagos'],
    ['Configuración', '/admin/configuracion', 'configuracion'],
  ] as const;
  for (const [, path] of admin) {
    const response = await page.request.get(path, { maxRedirects: 0 });
    expect(response.headers()['location']).toContain('/admin/login');
  }
  await page.goto('/admin/login');
  await capture(page, info, 'ingreso');
  await login(page);
  for (const [name, path, view] of admin) {
    await page.getByRole('navigation', { name: 'Administración' }).getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(`${origin}${path}`);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await capture(page, info, view);
    if (view === 'configuracion') {
      const section = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Integraciones y avisos' }) });
      await expect(section.getByLabel(/Enviar avisos a clientes/)).toBeChecked();
      await section.screenshot({ path: info.outputPath('integraciones.png'), animations: 'disabled' });
    }
  }
  for (const field of ['address', 'directions', 'mapEmbed'] as const) {
    await expect(page.locator(`input[name="${field}"]`)).toHaveValue(brand[field]);
  }
  const toggle = page.getByLabel('Aceptar nuevas reservaciones en línea');
  await toggle.uncheck();
  await page.locator('input[name=group][value=booking]').locator('..').getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Cambios guardados.').first()).toBeVisible();
  try {
    const customer = await page.context().newPage();
    await customer.goto('/reservar');
    await expect(customer.getByRole('main').getByRole('link', { name: 'Ver servicios' })).toHaveAttribute('href', '/servicios');
    await capture(customer, info, 'reservas-pausadas');
    for (const route of ['/', '/calendario']) {
      await customer.goto(route);
      await expect(customer.getByRole('link', { name: 'Ir a reservaciones' })).toHaveAttribute('href', '/reservar');
      await expect(customer.locator('.calendar-grid')).toHaveCount(0);
    }
    await customer.close();
    const response = await page.request.get(`/api/disponibilidad?mes=${dayKey().slice(0, 7)}`);
    expect(response.status()).toBe(409);
    const adminSlots = `/api/disponibilidad?mes=${dayKey().slice(0, 7)}&servicio=cde829d1-46b4-492a-b311-4ce61d3d6fdf&admin=1`;
    const guest = await page.context().browser()!.newContext();
    try {
      expect((await guest.request.get(`${origin}${adminSlots}`)).status()).toBe(401);
    } finally {
      await guest.close();
    }
    const privateSlots = await page.request.get(adminSlots);
    expect(privateSlots.ok()).toBe(true);
    expect((await privateSlots.json()).days).toBeInstanceOf(Array);
  } finally {
    await toggle.check();
    await page.locator('input[name=group][value=booking]').locator('..').getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('Cambios guardados.', { exact: true })).toBeVisible();
  }
  await page.goto('/admin/citas');
  await page.getByRole('textbox', { name: 'Nombre, teléfono o folio' }).fill('Sin coincidencias de auditoría');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.getByText('No hay citas para mostrar.')).toBeVisible();
  await page.getByRole('link', { name: 'Limpiar' }).click();
  await expect(page.getByRole('textbox', { name: 'Nombre, teléfono o folio' })).toHaveValue('');

  const invalidUpload = await page.request.post('/api/admin/galeria', { headers: { Origin: origin }, data: 'invalid' });
  expect(invalidUpload.status()).toBe(415);
  const badOrigin = await page.request.post('/api/admin/galeria', { headers: { Origin: 'https://example.com' }, data: 'invalid' });
  expect(badOrigin.status()).toBe(403);
});

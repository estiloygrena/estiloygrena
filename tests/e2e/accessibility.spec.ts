import { expect, test } from '@playwright/test';
import axe from 'axe-core';

test('mobile public and administrator views pass the automated accessibility scan', async ({ page }) => {
  await page.addInitScript({ content: axe.source });
  await page.setViewportSize({ width: 390, height: 844 });
  const results: { route: string; issues: { id: string; targets: axe.UnlabelledFrameSelector[] }[] }[] = [];
  async function scan(route: string) {
    await page.evaluate(() => document.fonts.ready);
    const issues = await page.evaluate(async () => {
      const engine = (window as Window & { axe?: typeof axe }).axe!;
      const result = await engine.run({ exclude: ['iframe'] }, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
      return result.violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target) }));
    });
    if (issues.length) results.push({ route, issues });
  }
  const publicRoutes = ['/', '/cortes', '/cortes/wolfcut', '/servicios', '/ubicacion', '/calendario', '/reservar', '/privacidad', '/terminos', '/pago/resultado'];
  if (process.env.PLAYWRIGHT_DATABASE_URL) publicRoutes.push('/servicios/corte-de-prueba');
  for (const route of publicRoutes) {
    await page.goto(route);
    await scan(route);
  }
  await page.goto('/');
  await page.getByRole('button', { name: 'Menú de navegación' }).click();
  const menu = page.getByRole('dialog', { name: 'Menú de navegación' });
  await expect(menu.getByRole('button', { name: 'Cerrar menú' })).toBeFocused();
  await scan('/ (menú abierto)');
  await page.goto('/admin/login');
  await scan('/admin/login');
  if (process.env.PLAYWRIGHT_DATABASE_URL) {
    await page.getByLabel('Usuario').fill('test-owner');
    await page.getByLabel('Contraseña').fill('password-for-local-e2e-only');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
    for (const route of ['/admin', '/admin/calendario', '/admin/citas', '/admin/servicios', '/admin/cortes', '/admin/barberos', '/admin/horarios', '/admin/galeria', '/admin/pagos', '/admin/configuracion']) {
      await page.goto(route);
      await scan(route);
    }
  }
  expect(results).toEqual([]);
});

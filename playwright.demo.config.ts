import { defineConfig, devices } from '@playwright/test';

const origin = 'http://127.0.0.1:3102';
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/demo.spec.ts',
  outputDir: 'test-results-demo',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], locale: 'es-MX', timezoneId: 'America/Monterrey', baseURL: origin, trace: 'retain-on-failure' },
  webServer: { command: 'npm run demo -- --test', url: origin, timeout: 180_000, reuseExistingServer: false, env: { DEMO_PORT: '3102' } },
});

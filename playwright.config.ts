import { defineConfig, devices } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

const origin = 'http://localhost:3100';
const testUrl = process.env.PLAYWRIGHT_DATABASE_URL;
if (testUrl && !/^\/estilo_e2e(?:[-_]\w+)?$/.test(new URL(testUrl).pathname)) throw Error('Use a dedicated estilo_e2e database.');
const mock = pathToFileURL(resolve('tests/e2e/mock-provider.mjs')).href;
const mockFile = resolve('test-results/provider-payment.json');

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.ts',
  testIgnore: '**/demo.spec.ts',
  timeout: 75_000,
  expect: { timeout: 12_000 },
  workers: 1,
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], locale: 'es-MX', timezoneId: 'America/Monterrey', baseURL: origin, actionTimeout: 15_000, trace: 'retain-on-failure' },
  webServer: {
    command: `${testUrl ? 'npm exec -- tsx tests/e2e/seed.ts && ' : ''}npm run build && npm run start -- --port 3100`,
    url: `${origin}/robots.txt`,
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: testUrl ?? '',
      DATABASE_URL_UNPOOLED: '',
      DATABASE_SCHEMA: process.env.DATABASE_SCHEMA || 'public',
      NEXT_PUBLIC_APP_URL: origin,
      AUTH_SECRET: `e2e-test-only-${randomUUID()}`,
      ADMIN_USERNAME: 'test-owner',
      ADMIN_PASSWORD: 'password-for-local-e2e-only',
      MERCADO_PAGO_CHECKOUT: 'pro_orders',
      MERCADO_PAGO_MODE: 'sandbox',
      MERCADO_PAGO_PUBLIC_KEY: '',
      MERCADO_PAGO_ACCESS_TOKEN: testUrl ? 'TEST-e2e-fixture-only' : '',
      MERCADO_PAGO_WEBHOOK_SECRET: 'e2e-fixture-webhook-secret-test-only',
      MERCADO_PAGO_MERCHANT_ID: '100047',
      // The isolated web server intercepts provider HTTP. No scheduler is started.
      WHATSAPP_ENABLED: testUrl ? 'true' : 'false',
      WHATSAPP_API_VERSION: 'v27.0',
      WHATSAPP_BUSINESS_ACCOUNT_ID: '100088',
      WHATSAPP_PHONE_NUMBER_ID: '100099',
      WHATSAPP_ACCESS_TOKEN: randomUUID(),
      WHATSAPP_APP_SECRET: randomUUID(),
      WHATSAPP_WEBHOOK_VERIFY_TOKEN: randomUUID(),
      CRON_SECRET: randomUUID(),
      R2_ACCOUNT_ID: '',
      VERCEL_ENV: '',
      ESTILO_MOCK_PAYMENT_FILE: mockFile,
      NODE_OPTIONS: `--import="${mock}"`,
    },
  },
});

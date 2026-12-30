import EmbeddedPostgres from 'embedded-postgres';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const browser = process.argv.includes('--browser');
const folder = await mkdtemp(resolve(tmpdir(), 'estilo-ci-'));
const password = randomBytes(24).toString('hex');
const listener = createServer();
await new Promise(done => listener.listen(0, '127.0.0.1', done));
const port = listener.address().port;
await new Promise(done => listener.close(done));
const postgres = new EmbeddedPostgres({ databaseDir: folder, user: 'estilo', password, port, persistent: false,
  initdbFlags: ['--locale=C', '--encoding=UTF8', '--auth=scram-sha-256'],
  // Avoid leaving PG18 I/O workers attached to the runner when the temporary cluster stops on Windows.
  postgresFlags: ['-h','127.0.0.1','-c','io_method=sync'],
  onLog: () => {}, onError: () => {} });
const name = browser ? 'estilo_e2e' : 'estilo_test';
const url = `postgresql://estilo:${password}@127.0.0.1:${port}/${name}`;
const env = {
  ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: '', DATABASE_SCHEMA: 'estilo',
  TEST_DATABASE_URL: browser ? '' : url, PLAYWRIGHT_DATABASE_URL: browser ? url : '',
  R2_ACCOUNT_ID: '', R2_ACCESS_KEY_ID: '', R2_SECRET_ACCESS_KEY: '', R2_PUBLIC_BASE_URL: '',
  MERCADO_PAGO_CHECKOUT: '', MERCADO_PAGO_WEBHOOK_SECRET: '', MERCADO_PAGO_MERCHANT_ID: '', MERCADO_PAGO_PUBLIC_KEY: '',
  ADMIN_USERNAME: '', ADMIN_PASSWORD: '', AUTH_SECRET: '', R2_BUCKET_NAME: '',
  MERCADO_PAGO_MODE: 'sandbox', MERCADO_PAGO_ACCESS_TOKEN: '', WHATSAPP_ENABLED: 'false', DEMO_MODE: 'false',
  NEXT_PUBLIC_APP_URL: 'http://localhost:3100', VERCEL_ENV: '', CRON_SECRET: '',
};
async function run(script, args) {
  const child = spawn(process.execPath, [resolve('node_modules', script), ...args], { env, stdio: 'inherit' });
  const exit = await new Promise((done, reject) => { child.once('error', reject); child.once('close', done); });
  if (exit) process.exitCode = exit;
}

try {
  await postgres.initialise();
  await postgres.start();
  const client = postgres.getPgClient('postgres', '127.0.0.1');
  await client.connect();
  await client.query('CREATE DATABASE ' + name);
  await client.end();
  // Exercise the real upgrade with a pre-existing singleton and a separate schema before Prisma deploy.
  const check = postgres.getPgClient(name, '127.0.0.1');
  await check.connect();
  try {
    await check.query('CREATE SCHEMA upgrade_test; SET search_path = upgrade_test;');
    const root = resolve('prisma/migrations');
    const migrations = (await readdir(root)).filter(p => /^\d{12}_/.test(p)).sort();
    for (const path of migrations) {
      if (path.endsWith('_orders_notifications')) {
        await check.query(`INSERT INTO "BusinessSettings"
          (name,description,address,phone,instagram,tiktok,"mapEmbed",directions,privacy,terms,"updatedAt","holdMinutes")
          VALUES ('Local','Conservar','Anterior','Prueba','','','','','Aviso','Conservar',now(),21)`);
      }
      await check.query(await readFile(resolve(root, path, 'migration.sql'), 'utf8'));
    }
    const settings = (await check.query('SELECT * FROM "BusinessSettings" WHERE id=1')).rows[0];
    assert.equal(settings.holdMinutes, 21);
    assert.equal(settings.terms, 'Conservar');
    assert.ok(settings.address.includes('312-2'));
    assert.ok(settings.mapEmbed.includes('1797448067511'));
    assert.equal(settings.customerWhatsApp, false);
    console.log('Verified isolated upgrade and preserved custom settings.');
  } finally { await check.end(); }
  await run('prisma/build/index.js', ['migrate','deploy']);
  if (!process.exitCode) {
    if (browser) await run('@playwright/test/cli.js', ['test', ...process.argv.slice(2).filter(v => v !== '--browser')]);
    else await run('vitest/vitest.mjs', ['run', ...process.argv.slice(2)]);
  }
} finally { await postgres.stop(); }

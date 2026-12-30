import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const seedOnly = process.argv.includes('--seed-only');
const testRun = process.argv.includes('--test');
const port = process.env.DEMO_PORT || '3101';
if (process.env.VERCEL || process.env.VERCEL_ENV || process.env.VERCEL_URL ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.NODE_ENV === 'production') {
  throw new Error('The demo launcher is for local development only.');
}
if (!/^\d{4,5}$/.test(port) || Number(port) > 65535) throw new Error('DEMO_PORT must be a valid local port.');
const origin = `http://127.0.0.1:${port}`;
const username = 'demo';
const password = 'estilo-demo-local';
const env = {
  ...process.env, NODE_ENV: 'development', DEMO_MODE: 'true', NEXT_PUBLIC_APP_URL: origin,
  ESTILO_DEMO_TEST: testRun ? 'true' : 'false',
  DATABASE_URL: '', DATABASE_URL_UNPOOLED: '', DATABASE_SCHEMA: 'public', AUTH_SECRET: randomBytes(32).toString('hex'),
  ADMIN_USERNAME: username, ADMIN_PASSWORD: password,
  MERCADO_PAGO_CHECKOUT: '', MERCADO_PAGO_MODE: '', MERCADO_PAGO_PUBLIC_KEY: '', MERCADO_PAGO_WEBHOOK_SECRET: '',
  MERCADO_PAGO_MERCHANT_ID: '', MERCADO_PAGO_ACCESS_TOKEN: '', R2_ACCOUNT_ID: '', WHATSAPP_ENABLED: 'false',
};

async function availablePort() {
  const server = createServer();
  await new Promise((ready, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', ready);
  });
  const selected = server.address().port;
  await new Promise((closed, reject) => server.close(error => error ? reject(error) : closed()));
  return selected;
}

function run(script, ...args) {
  return new Promise((succeed, reject) => {
    const child = spawn(process.execPath, [resolve('node_modules', script), ...args], { env, stdio: 'inherit' });
    const stop = () => child.kill();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      process.removeListener('SIGINT', stop);
      process.removeListener('SIGTERM', stop);
      if (code && !signal) reject(new Error(`${script} exited with status ${code}.`));
      else succeed();
    });
  });
}

let postgres;
let started = false;
try {
  const configured = testRun ? undefined : process.env.DEMO_DATABASE_URL;
  if (configured) {
    const url = new URL(configured);
    if (!/^postgres(?:ql)?:$/.test(url.protocol) || !['localhost','127.0.0.1','[::1]'].includes(url.hostname) ||
      !/^\/estilo_demo(?:_[a-z0-9]+)?$/.test(url.pathname) || url.search || url.hash) {
      throw new Error('DEMO_DATABASE_URL must point to a dedicated loopback estilo_demo database.');
    }
    env.DATABASE_URL = url.href;
  } else {
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    const folder = testRun ? await mkdtemp(resolve(tmpdir(), 'estilo-demo-browser-')) : resolve('.estilo-demo');
    const databaseDir = testRun ? folder : resolve(folder, 'postgres');
    let pgPassword = randomBytes(24).toString('hex');
    if (!testRun) {
      const key = resolve(folder, 'password');
      await mkdir(folder, { recursive: true, mode: 0o700 });
      if (!existsSync(key)) await writeFile(key, pgPassword, { flag: 'wx', mode: 0o600 });
      pgPassword = await readFile(key, 'utf8');
    }
    const pgPort = await availablePort();
    postgres = new EmbeddedPostgres({ databaseDir, user: 'estilo', password: pgPassword, port: pgPort,
      persistent: !testRun, initdbFlags: ['--locale=C', '--encoding=UTF8', '--auth=scram-sha-256'],
      postgresFlags: ['-h', '127.0.0.1', ...(testRun ? ['-c', 'io_method=sync'] : [])], onLog: () => {}, onError: error => console.error(String(error).trim()) });
    if (!existsSync(resolve(databaseDir, 'PG_VERSION'))) await postgres.initialise();
    await postgres.start();
    started = true;
    const admin = postgres.getPgClient('postgres', '127.0.0.1');
    await admin.connect();
    try {
      const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', ['estilo_demo']);
      if (!rowCount) await admin.query('CREATE DATABASE estilo_demo');
    } finally { await admin.end(); }
    env.DATABASE_URL = `postgresql://estilo:${pgPassword}@127.0.0.1:${pgPort}/estilo_demo`;
  }

  await run('prisma/build/index.js', 'generate');
  await run('prisma/build/index.js', 'migrate', 'deploy');
  await run('tsx/dist/cli.mjs', 'scripts/seed-demo.ts');
  if (!seedOnly) {
    console.log(`Preview: ${origin} | Admin: ${origin}/admin/login`);
    await run('next/dist/bin/next', 'dev', '--hostname', '127.0.0.1', '--port', port);
  }
} catch (error) {
  console.error('Could not start the local demo:', error.message);
  process.exitCode = 1;
} finally {
  if (started) await postgres.stop();
}

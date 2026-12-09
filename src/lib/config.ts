import { z } from 'zod';
import { demoMode } from './demo-config';
import { adminCredentialKey } from './security';
export { runtimeDatabaseUrl as databaseUrl } from './database-config';

const text = z.string().trim().min(1);
const https = z.url({ protocol: /^https$/ });
const production = () => process.env.VERCEL_ENV === 'production';
const preview = () => process.env.VERCEL_ENV === 'preview';

export function appOrigin() {
  const raw = process.env.NEXT_PUBLIC_APP_URL || (preview() && process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
  const url = URL.parse(raw);
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      ((production() || preview()) && url.protocol !== 'https:')) {
    throw Error('NEXT_PUBLIC_APP_URL must be an origin, using HTTPS on Vercel.');
  }
  return url.origin;
}

export function authConfig() {
  const configured = z.object({
    username: text.max(100),
    password: z.string().min(1).max(128),
    secret: z.string().min(32),
  }).safeParse({ username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD, secret: process.env.AUTH_SECRET });
  if (!configured.success) throw Error('Set AUTH_SECRET, ADMIN_USERNAME and ADMIN_PASSWORD.');
  const { username, password, secret } = configured.data;
  return { username, secret, key: adminCredentialKey(secret, username, password) };
}

export function securitySecret() {
  return z.string().min(32).parse(process.env.AUTH_SECRET);
}

export function paymentConfig() {
  if (demoMode()) return null;
  if (!process.env.MERCADO_PAGO_ACCESS_TOKEN) return null;
  const config = z.object({
    token: text,
    secret: text.min(16),
    merchantId: z.string().regex(/^\d+$/),
    mode: z.enum(['sandbox', 'production']),
  }).parse({
    token: process.env.MERCADO_PAGO_ACCESS_TOKEN,
    secret: process.env.MERCADO_PAGO_WEBHOOK_SECRET,
    merchantId: process.env.MERCADO_PAGO_MERCHANT_ID,
    mode: process.env.MERCADO_PAGO_MODE,
  });
  if (config.mode === 'production' && (!production() || !config.token.startsWith('APP_USR-'))) {
    throw Error('Production payment credentials are restricted to Vercel production');
  }
  if (config.mode === 'sandbox' && !config.token.startsWith('TEST-')) {
    throw Error('Sandbox requires official Mercado Pago test credentials');
  }
  return config;
}

export function paymentAvailable() {
  if (demoMode()) return Boolean(process.env.DATABASE_URL);
  try { return Boolean(paymentConfig()); }
  catch { return false; }
}

export function mediaConfig() {
  if (demoMode()) return null;
  if (!process.env.R2_ACCOUNT_ID) return null;
  const config = z.object({
    account: z.string().regex(/^[a-f\d]{32}$/),
    key: text,
    secret: text,
    bucket: z.string().regex(/^[a-z\d][a-z\d-]{1,61}[a-z\d]$/),
    publicBase: https,
  }).parse({
    account: process.env.R2_ACCOUNT_ID,
    key: process.env.R2_ACCESS_KEY_ID,
    secret: process.env.R2_SECRET_ACCESS_KEY,
    bucket: process.env.R2_BUCKET_NAME,
    publicBase: process.env.R2_PUBLIC_BASE_URL,
  });
  const url = new URL(config.publicBase);
  if (url.pathname !== '/' || url.search || url.hash || url.username || url.password) throw Error('Use a dedicated R2 media origin');
  return { ...config, publicBase: url.origin };
}

export function mediaAvailable() {
  if (demoMode()) return Boolean(process.env.DATABASE_URL);
  try { return Boolean(mediaConfig()); }
  catch { return false; }
}

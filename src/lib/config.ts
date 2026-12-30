import { appOrigin, canonicalOrigin } from './app-url';
import { z } from 'zod';
import { demoMode } from './demo-config';
import { adminCredentialKey } from './security';
import { ConfigurationError, reportOperation } from './operations';
export { runtimeDatabaseUrl as databaseUrl } from './database-config';
export { appOrigin } from './app-url';

const text = z.string().trim().min(1);
const https = z.url({ protocol: /^https$/ });
const production = () => process.env.VERCEL_ENV === 'production';

export function authConfig() {
  const configured = z.object({
    username: text.max(100),
    password: z.string().min(1).max(128),
    secret: z.string().min(32),
  }).safeParse({ username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD, secret: process.env.AUTH_SECRET });
  if (!configured.success) {
    const variables = { username: 'ADMIN_USERNAME', password: 'ADMIN_PASSWORD', secret: 'AUTH_SECRET' } as const;
    const invalid = Object.keys(variables).filter(field => configured.error.issues.some(issue => issue.path[0] === field));
    throw new ConfigurationError(invalid.map(field => variables[field as keyof typeof variables]).join(','),
      'Check AUTH_SECRET, ADMIN_USERNAME and ADMIN_PASSWORD.');
  }
  const { username, password, secret } = configured.data;
  return { username, secret, key: adminCredentialKey(secret, username, password) };
}

export function securitySecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new ConfigurationError('AUTH_SECRET', 'Set AUTH_SECRET to at least 32 characters.');
  return secret;
}

export function paymentConfig() {
  if (demoMode()) return null;
  const result = z.object({
    token: z.string().regex(/^[\w.-]{16,512}$/),
    secret: z.string().regex(/^\S{16,512}$/),
    merchantId: z.string().regex(/^[1-9]\d{0,19}$/),
    mode: z.enum(['sandbox', 'production']),
  }).safeParse({
    token: process.env.MERCADO_PAGO_ACCESS_TOKEN,
    secret: process.env.MERCADO_PAGO_WEBHOOK_SECRET,
    merchantId: process.env.MERCADO_PAGO_MERCHANT_ID,
    mode: process.env.MERCADO_PAGO_MODE,
  });
  if (!result.success || (result.data.mode === 'production') !== production() ||
      result.data.secret === result.data.token) return null;
  return result.data;
}

// Only pre-existing embedded checkouts use a browser key.
export function orderConfig() {
  try {
    const config = paymentConfig();
    const publicKey = process.env.MERCADO_PAGO_PUBLIC_KEY?.trim();
    if (!config || !publicKey || publicKey === config.token ||
        !/^[\w-]{16,180}$/.test(publicKey) || publicKey === config.secret) return null;
    return { ...config, publicKey };
  } catch { return null; }
}

export function paymentAvailable() {
  if (demoMode()) return Boolean(process.env.DATABASE_URL);
  const config = paymentConfig();
  if (!config || process.env.MERCADO_PAGO_CHECKOUT !== 'pro_orders' || (process.env.CRON_SECRET?.length ?? 0) < 32) return false;
  try {
    const origin = appOrigin();
    return config.mode === 'production' ? origin === canonicalOrigin :
      origin !== canonicalOrigin && (origin.startsWith('https://') || /^http:\/\/localhost:\d+$/.test(origin));
  } catch { return false; }
}

export function canReconcile() {
  return demoMode() ? paymentAvailable() : Boolean(paymentConfig());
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
  catch {
    reportOperation('storage.configuration', new ConfigurationError('R2_*', 'Check the R2 environment variables.'));
    return false;
  }
}

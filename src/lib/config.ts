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

// Hosted checkout and reconciliation share credentials. A paused checkout must
// still accept signed notifications for earlier orders.
function paymentCredentials() {
  const parsed = z.object({
    token: z.string().trim().regex(/^[\w.-]{16,512}$/),
    secret: z.string().trim().regex(/^\S{16,512}$/),
    merchantId: z.string().trim().regex(/^[1-9]\d{0,19}$/),
    mode: z.enum(['sandbox', 'production']),
  }).safeParse({
    token: process.env.MERCADO_PAGO_ACCESS_TOKEN,
    secret: process.env.MERCADO_PAGO_WEBHOOK_SECRET,
    merchantId: process.env.MERCADO_PAGO_MERCHANT_ID,
    mode: process.env.MERCADO_PAGO_MODE?.trim(),
  });
  const mode = production() ? 'production' : 'sandbox';
  if (!parsed.success) {
    const hints = {
      token: 'Configura un MERCADO_PAGO_ACCESS_TOKEN válido del vendedor.',
      secret: 'Configura MERCADO_PAGO_WEBHOOK_SECRET con la firma secreta de Webhooks.',
      merchantId: 'Configura MERCADO_PAGO_MERCHANT_ID con el ID numérico del vendedor.',
      mode: 'Establece MERCADO_PAGO_MODE=' + mode + ' para este entorno.',
    };
    const fields = new Set(parsed.error.issues.map(issue => issue.path[0] as keyof typeof hints));
    return { config: null, reason: [...fields].map(field => hints[field]).join(' ') };
  }
  if (parsed.data.mode !== mode) {
    return { config: null, reason: 'Establece MERCADO_PAGO_MODE=' + mode + ' para este entorno.' };
  }
  if (parsed.data.secret === parsed.data.token) {
    return { config: null, reason: 'Usa la firma de Webhooks en MERCADO_PAGO_WEBHOOK_SECRET. Debe ser distinta del token.' };
  }
  return { config: parsed.data, reason: null };
}

export function paymentConfig() {
  return demoMode() ? null : paymentCredentials().config;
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

// Admin-only diagnostics. Never include credential values in errors or public booking data.
export function paymentBlocker(): string | null {
  if (demoMode()) return process.env.DATABASE_URL ? null : 'Configura la base de datos de demostración.';
  const { config, reason } = paymentCredentials();
  if (!config) return reason;
  if (process.env.MERCADO_PAGO_CHECKOUT?.trim() !== 'pro_orders') {
    return 'Establece MERCADO_PAGO_CHECKOUT=pro_orders en el entorno de este despliegue.';
  }
  try {
    const origin = appOrigin();
    if (config.mode === 'production' ? origin === canonicalOrigin :
      origin !== canonicalOrigin && (origin.startsWith('https://') || /^http:\/\/localhost:\d+$/.test(origin))) return null;
  } catch { /* Report the required return URL below. */ }
  return config.mode === 'production'
    ? 'Establece NEXT_PUBLIC_APP_URL=' + canonicalOrigin + ' para recibir los retornos de Mercado Pago.'
    : 'Usa un NEXT_PUBLIC_APP_URL de prueba con HTTPS o localhost, separado de producción.';
}

export function paymentAvailable() {
  return paymentBlocker() === null;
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

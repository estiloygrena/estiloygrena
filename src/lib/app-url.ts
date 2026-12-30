import { ConfigurationError } from './operations';

export const canonicalOrigin = 'https://www.estiloygrena.com';
export const canonicalUrl = (path: string) => path === '/' ? canonicalOrigin : new URL(path, canonicalOrigin).href;

type VercelUrl = 'VERCEL_URL' | 'VERCEL_PROJECT_PRODUCTION_URL';
type Environment = Record<string, string | undefined>;
const loopback = (hostname: string) => hostname === 'localhost' || hostname.endsWith('.localhost') ||
  hostname.startsWith('127.') || hostname === '[::1]';

function vercelUrlVariable(env: Environment): VercelUrl | undefined {
  if (env.VERCEL_ENV === 'production') return 'VERCEL_PROJECT_PRODUCTION_URL';
  if (env.VERCEL_ENV === 'preview') return 'VERCEL_URL';
}

function vercelOrigin(env: Environment, variable: VercelUrl) {
  const domain = env[variable]?.trim();
  if (!domain) return undefined;
  const url = URL.parse(`https://${domain}`);
  if (!url || loopback(url.hostname) || !/^[a-z0-9.-]+$/i.test(domain)) {
    throw new ConfigurationError(variable, `${variable} must be a bare public domain name.`);
  }
  return url.origin;
}

export function appOrigin(env: Environment = process.env) {
  const variable = vercelUrlVariable(env);
  const hosted = Boolean(variable) || (env.VERCEL === '1' && env.VERCEL_ENV !== 'development');
  const configured = env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    const url = URL.parse(configured);
    if (!url || !/^https?:\/\/[^/?#\\\s@]+\/?$/i.test(configured) ||
        (hosted && (url.protocol !== 'https:' || loopback(url.hostname)))) {
      throw new ConfigurationError('NEXT_PUBLIC_APP_URL', 'NEXT_PUBLIC_APP_URL must be a public HTTPS origin on Vercel.');
    }
    return url.origin;
  }
  if (!variable) {
    if (hosted) throw new ConfigurationError('VERCEL_ENV', 'Enable the Vercel system environment variables for this deployment.');
    return 'http://localhost:3000';
  }

  const origin = vercelOrigin(env, variable);
  if (!origin) {
    throw new ConfigurationError(variable, `Enable Vercel System Environment Variables for ${variable}, or set NEXT_PUBLIC_APP_URL.`);
  }
  return origin;
}

export function isAppOrigin(origin: string, env: Environment = process.env) {
  if (origin === appOrigin(env)) return true;
  const variable = vercelUrlVariable(env);
  if (!variable) return false;
  return origin === vercelOrigin(env, variable) ||
    (variable === 'VERCEL_PROJECT_PRODUCTION_URL' && origin === vercelOrigin(env, 'VERCEL_URL'));
}

export const appUrl = (path: `/${string}`) => `${appOrigin()}${path}`;
export const appointmentUrl = (token: string) => appUrl(`/reservacion/${encodeURIComponent(token)}`);

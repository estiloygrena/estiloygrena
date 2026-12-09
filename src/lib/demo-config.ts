import { appOrigin } from './app-url';

const demoDatabaseName = /^\/estilo_demo(?:_[a-z0-9]+)?$/;
const localHosts = ['127.0.0.1', 'localhost', '[::1]'];

export const isDemoDatabase = (url: URL) => demoDatabaseName.test(url.pathname);

type Environment = Record<string, string | undefined>;

export function demoMode(env: Environment = process.env) {
  if (env.DEMO_MODE !== 'true' || env.NODE_ENV !== 'development' ||
      env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL || env.VERCEL_PROJECT_PRODUCTION_URL) return false;
  try {
    const origin = new URL(appOrigin(env));
    return origin.protocol === 'http:' && localHosts.includes(origin.hostname);
  } catch {
    return false;
  }
}

export function requireDemoDatabase(value: string | undefined, env: Environment = process.env) {
  const url = value ? URL.parse(value) : null;
  if (!demoMode(env) || !url || !/^postgres(?:ql)?:$/.test(url.protocol) ||
      !localHosts.includes(url.hostname) || !isDemoDatabase(url) || url.search || url.hash) {
    throw Error('Demo requires development mode and a loopback PostgreSQL database named estilo_demo or estilo_demo_<suffix>.');
  }
  return url;
}

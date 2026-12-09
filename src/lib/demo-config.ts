const demoDatabaseName = /^\/estilo_demo(?:_[a-z0-9]+)?$/;
const localHosts = ['127.0.0.1', 'localhost', '[::1]'];

export const isDemoDatabase = (url: URL) => demoDatabaseName.test(url.pathname);

type Environment = Record<string, string | undefined>;

export function demoMode(env: Environment = process.env) {
  const origin = URL.parse(env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000');
  return env.DEMO_MODE === 'true' && env.NODE_ENV === 'development' &&
    !env.VERCEL && !env.VERCEL_ENV && !env.VERCEL_URL &&
    origin?.protocol === 'http:' && localHosts.includes(origin.hostname);
}

export function requireDemoDatabase(value: string | undefined, env: Environment = process.env) {
  const url = value ? URL.parse(value) : null;
  if (!demoMode(env) || !url || !/^postgres(?:ql)?:$/.test(url.protocol) ||
      !localHosts.includes(url.hostname) || !isDemoDatabase(url) || url.search || url.hash) {
    throw Error('Demo requires development mode and a loopback PostgreSQL database named estilo_demo or estilo_demo_<suffix>.');
  }
  return url;
}

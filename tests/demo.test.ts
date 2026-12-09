import { describe, expect, it } from 'vitest';
import { demoMode, requireDemoDatabase } from '@/lib/demo-config';

const local = { DEMO_MODE: 'true', NODE_ENV: 'development', NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3101' };

describe('local demo boundaries', () => {
  it('requires explicit development mode and a local origin', () => {
    expect(demoMode(local)).toBe(true);
    expect(demoMode({ ...local, DEMO_MODE: 'false' })).toBe(false);
    for (const env of [{ NODE_ENV: 'production' }, { NODE_ENV: 'test' }, { VERCEL: '1' }, { VERCEL_ENV: 'preview' },
      { VERCEL_URL: 'example.vercel.app' }, { VERCEL_PROJECT_PRODUCTION_URL: 'live.vercel.app' },
      { NEXT_PUBLIC_APP_URL: 'https://example.com' }]) {
      expect(demoMode({ ...local, ...env })).toBe(false);
    }
  });

  it('only accepts a dedicated loopback database without connection overrides', () => {
    expect(requireDemoDatabase('postgresql://demo@127.0.0.1:55437/estilo_demo', local).pathname).toBe('/estilo_demo');
    for (const url of [undefined, 'postgresql://demo@127.0.0.1/estilo_production',
      'postgresql://demo@example.neon.tech/estilo_demo', 'postgresql://demo@localhost/estilo_demo?options=test',
      'postgresql://demo@localhost/estilo_demo?host=example.neon.tech']) {
      expect(() => requireDemoDatabase(url, local)).toThrow();
    }
    expect(() => requireDemoDatabase('postgresql://demo@localhost/estilo_demo', { ...local, NODE_ENV: 'production' })).toThrow();
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { appOrigin, authConfig } from '@/lib/config';
import { appUrl, appointmentUrl, isAppOrigin } from '@/lib/app-url';
import { configuredSchema, migrationDatabaseUrl, runtimeDatabaseUrl } from '@/lib/database-config';
import { adminCredentialKey } from '@/lib/security';

afterEach(() => vi.unstubAllEnvs());

describe('deployment configuration', () => {
  it('uses the pooled host at runtime and the matching direct host for migrations', () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://example@ep-sample-pooler.example.neon.tech/neondb?sslmode=require');
    vi.stubEnv('DATABASE_URL_UNPOOLED', 'postgresql://example@ep-sample-pooler.example.neon.tech/neondb');
    vi.stubEnv('DATABASE_SCHEMA', 'estilo');
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(new URL(runtimeDatabaseUrl()).hostname).toBe('ep-sample-pooler.example.neon.tech');
    const migration = new URL(migrationDatabaseUrl()!);
    expect(migration.hostname).toBe('ep-sample.example.neon.tech');
    expect(migration.searchParams.get('sslmode')).toBe('verify-full');
    expect(migration.searchParams.get('schema')).toBe('estilo');
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(() => runtimeDatabaseUrl()).toThrow();
    vi.stubEnv('DATABASE_URL_UNPOOLED', 'postgresql://example@ep-other.example.neon.tech/neondb');
    expect(() => migrationDatabaseUrl()).toThrow(/same PostgreSQL database/);
    vi.stubEnv('DATABASE_SCHEMA', 'public";other');
    expect(() => configuredSchema()).toThrow(/schema name/);
  });

  it('keeps credentials private and literal', () => {
    vi.stubEnv('AUTH_SECRET', 'a-long-isolated-auth-test-secret-at-least-32');
    vi.stubEnv('ADMIN_USERNAME', 'owner');
    vi.stubEnv('ADMIN_PASSWORD', undefined);
    expect(() => authConfig()).toThrow(/ADMIN_PASSWORD/);
    const password = ' x$NAME # y ';
    vi.stubEnv('ADMIN_PASSWORD', password);
    const config = authConfig();
    expect(config).not.toHaveProperty('password');
    expect(config.key).toBe(adminCredentialKey(config.secret, config.username, password));
  });

  it('selects estilo for the imported Neon production database with no explicit schema', () => {
    const database = 'postgresql://example@ep-sample-pooler.example.neon.tech/neondb';
    vi.stubEnv('DATABASE_URL', database);
    vi.stubEnv('DATABASE_URL_UNPOOLED', 'postgresql://example@ep-sample.example.neon.tech/neondb');
    vi.stubEnv('DATABASE_SCHEMA', undefined);
    vi.stubEnv('VERCEL_ENV', 'production');
    expect(configuredSchema()).toBe('estilo');
    expect(new URL(runtimeDatabaseUrl()).hostname).toBe('ep-sample-pooler.example.neon.tech');
    expect(new URL(migrationDatabaseUrl()!).searchParams.get('schema')).toBe('estilo');
    vi.stubEnv('DATABASE_SCHEMA', 'public');
    expect(() => runtimeDatabaseUrl()).toThrow(/Use schema estilo/);
    expect(() => migrationDatabaseUrl()).toThrow(/Use schema estilo/);
    vi.stubEnv('DATABASE_SCHEMA', undefined);
    vi.stubEnv('DATABASE_URL', database.replace('-pooler.', '.'));
    expect(() => runtimeDatabaseUrl()).toThrow(/pooled Neon/);
    vi.stubEnv('DATABASE_URL', database.replace('/neondb', '/estilo_preview'));
    vi.stubEnv('VERCEL_ENV', 'preview');
    expect(configuredSchema()).toBe('public');
  });
});

describe('application URLs', () => {
  const hosts = {
    VERCEL_PROJECT_PRODUCTION_URL: 'estilo.vercel.app',
    VERCEL_URL: 'estilo-deployment.vercel.app',
  };

  it('uses the production project domain, the preview deployment domain, and localhost in development', () => {
    expect(appOrigin({ ...hosts, VERCEL_ENV: 'production' })).toBe('https://estilo.vercel.app');
    expect(appOrigin({ ...hosts, VERCEL_ENV: 'preview' })).toBe('https://estilo-deployment.vercel.app');
    expect(appOrigin({ ...hosts, VERCEL_ENV: 'development' })).toBe('http://localhost:3000');
    expect(appOrigin({})).toBe('http://localhost:3000');
  });

  it('prioritizes an explicit origin and normalizes a trailing slash', () => {
    for (const VERCEL_ENV of ['production', 'preview']) {
      expect(appOrigin({ ...hosts, VERCEL_ENV, NEXT_PUBLIC_APP_URL: 'https://barberia.example/' })).toBe('https://barberia.example');
    }
    expect(appOrigin({ NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3101' })).toBe('http://127.0.0.1:3101');
    expect(appOrigin({ ...hosts, VERCEL_ENV: 'production', NEXT_PUBLIC_APP_URL: '' })).toBe('https://estilo.vercel.app');
  });

  it('rejects missing hosted domains and invalid explicit origins', () => {
    expect(() => appOrigin({ VERCEL_ENV: 'production', VERCEL_URL: hosts.VERCEL_URL })).toThrow(/VERCEL_PROJECT_PRODUCTION_URL/);
    expect(() => appOrigin({ VERCEL_ENV: 'preview', VERCEL_PROJECT_PRODUCTION_URL: hosts.VERCEL_PROJECT_PRODUCTION_URL })).toThrow(/VERCEL_URL/);
    expect(() => appOrigin({ VERCEL_ENV: 'preview', VERCEL_URL: 'https://preview.example' })).toThrow(/bare public domain/);
    expect(() => appOrigin({ VERCEL: '1' })).toThrow(/Vercel system environment variables/);
    for (const NEXT_PUBLIC_APP_URL of ['http://example.test', 'https://example.test/path', 'https://example.test/?q=1',
      'https://example.test/#fragment', 'https://user@example.test', 'https://localhost:3000']) {
      expect(() => appOrigin({ ...hosts, VERCEL_ENV: 'production', NEXT_PUBLIC_APP_URL })).toThrow(/NEXT_PUBLIC_APP_URL/);
    }
  });

  it('shares the deployed origin across links and restricts accepted request origins', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', hosts.VERCEL_PROJECT_PRODUCTION_URL);
    vi.stubEnv('VERCEL_URL', hosts.VERCEL_URL);
    vi.stubEnv('NEXT_PUBLIC_APP_URL', undefined);
    expect(appointmentUrl('abc123')).toBe('https://estilo.vercel.app/reservacion/abc123');
    expect(appUrl('/sitemap.xml')).toBe('https://estilo.vercel.app/sitemap.xml');
    expect(isAppOrigin('https://estilo-deployment.vercel.app')).toBe(true);
    expect(isAppOrigin('https://estilo.vercel.app.attacker.test')).toBe(false);
    const preview = { ...hosts, VERCEL_ENV: 'preview', NEXT_PUBLIC_APP_URL: 'https://preview.example' };
    expect(isAppOrigin('https://preview.example', preview)).toBe(true);
    expect(isAppOrigin('https://estilo-deployment.vercel.app', preview)).toBe(true);
    expect(isAppOrigin('https://estilo.vercel.app', preview)).toBe(false);
  });
});

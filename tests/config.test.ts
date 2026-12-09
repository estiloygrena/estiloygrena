import { afterEach, describe, expect, it, vi } from 'vitest';
import { appOrigin, authConfig } from '@/lib/config';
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

  it('requires an HTTPS origin on Vercel and keeps credentials private and literal', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://example.test');
    expect(() => appOrigin()).toThrow();
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://example.test');
    expect(appOrigin()).toBe('https://example.test');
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
});

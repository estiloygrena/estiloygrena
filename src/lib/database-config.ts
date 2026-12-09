import { demoMode, isDemoDatabase, requireDemoDatabase } from './demo-config';

export function databaseSchema(value = process.env.DATABASE_SCHEMA || 'public') {
  if (!/^[a-z][a-z0-9_]{0,47}$/.test(value) || value.startsWith('pg_') || value === 'information_schema') {
    throw new Error('DATABASE_SCHEMA must be a regular PostgreSQL schema name.');
  }
  return value;
}

function parseDatabase(value: string | undefined, key: string) {
  const url = value ? URL.parse(value) : null;
  if (!url || !/^postgres(?:ql)?:$/.test(url.protocol) || !url.hostname || url.pathname === '/') {
    throw new Error(`${key} must be a PostgreSQL connection string.`);
  }
  if (isDemoDatabase(url) && !demoMode()) throw new Error('Demo databases require the local preview.');
  if (url.hostname.endsWith('.neon.tech')) url.searchParams.set('sslmode', 'verify-full');
  return url;
}

const directHost = (url: URL) => url.hostname.replace(/-pooler(?=\.)/, '');

export function runtimeDatabaseUrl() {
  const url = parseDatabase(process.env.DATABASE_URL, 'DATABASE_URL');
  if (demoMode()) {
    if (databaseSchema() !== 'public') throw new Error('The local demo uses the default schema.');
    return requireDemoDatabase(process.env.DATABASE_URL).href;
  }
  const stage = process.env.VERCEL_ENV;
  if (stage === 'production' || stage === 'preview') {
    const databaseMatches = url.pathname === `/estilo_${stage}` ||
      (stage === 'production' && url.pathname === '/neondb' && configuredSchema() === 'estilo');
    if (directHost(url) === url.hostname || !url.hostname.endsWith('.neon.tech') || !databaseMatches) {
      throw new Error(`Configure the dedicated pooled Neon connection for Vercel ${stage}.`);
    }
  } else if (process.env.NODE_ENV === 'development' && /^\/estilo_(production|preview)$/.test(url.pathname)) {
    throw new Error('Use a separate development database.');
  }
  return url.href;
}

export function migrationDatabaseUrl() {
  const runtime = process.env.DATABASE_URL;
  const direct = process.env.DATABASE_URL_UNPOOLED;
  if (!runtime && !direct) return undefined;
  if (demoMode()) {
    if (direct) throw new Error('Use DATABASE_URL only for demo migrations.');
    return runtimeDatabaseUrl();
  }
  const source = runtime ? parseDatabase(runtime, 'DATABASE_URL') : null;
  const target = direct ? parseDatabase(direct, 'DATABASE_URL_UNPOOLED') : source!;
  if (source && (directHost(source) !== directHost(target) || source.pathname !== target.pathname)) {
    throw new Error('DATABASE_URL and DATABASE_URL_UNPOOLED must target the same PostgreSQL database.');
  }
  if (target.hostname.endsWith('.neon.tech')) target.hostname = directHost(target);
  target.searchParams.set('schema', databaseSchema(target.searchParams.get('schema') || process.env.DATABASE_SCHEMA || 'public'));
  if (target.searchParams.get('schema') !== databaseSchema(source?.searchParams.get('schema') || process.env.DATABASE_SCHEMA || 'public')) {
    throw new Error('The runtime and migration connections must target the same schema.');
  }
  return target.href;
}

export function configuredSchema() {
  const schema = URL.parse(process.env.DATABASE_URL || '')?.searchParams.get('schema');
  if (schema && process.env.DATABASE_SCHEMA && schema !== process.env.DATABASE_SCHEMA) {
    throw new Error('DATABASE_SCHEMA must match the schema in DATABASE_URL.');
  }
  return databaseSchema(schema || undefined);
}

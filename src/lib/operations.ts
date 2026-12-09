export class ConfigurationError extends Error {
  constructor(readonly setting: string, message: string) {
    super(message);
  }
}

const databaseErrors = {
  P1000: 'database_authentication', '28P01': 'database_authentication',
  P1001: 'database_connection', P1002: 'database_connection', P1011: 'database_connection', P1017: 'database_connection',
  ECONNREFUSED: 'database_connection', ETIMEDOUT: 'database_connection', ENOTFOUND: 'database_connection', ECONNRESET: 'database_connection',
  P2024: 'database_connection', P2028: 'database_transaction', '57014': 'database_transaction',
  P1010: 'database_permissions', '42501': 'database_permissions',
  P2021: 'database_schema', P2022: 'database_schema', '42P01': 'database_schema', '42703': 'database_schema',
  '3F000': 'database_schema',
} as const;
const storageErrors = new Set(['AccessDenied', 'InvalidAccessKeyId', 'NoSuchBucket', 'SignatureDoesNotMatch', 'TimeoutError']);

export function reportOperation(operation: string, error: unknown) {
  if (error instanceof ConfigurationError) {
    console.error(operation, { category: 'configuration', setting: error.setting });
    return;
  }
  const details = typeof error === 'object' && error !== null ? error as { code?: unknown; meta?: { code?: unknown } } : undefined;
  const code = [details?.meta?.code, details?.code].find(
    (value): value is keyof typeof databaseErrors => typeof value === 'string' && Object.hasOwn(databaseErrors, value),
  );
  if (code) {
    console.error(operation, { category: databaseErrors[code], code });
    return;
  }
  const category = operation.startsWith('storage.') ? 'storage' :
    error instanceof Error && /connection (?:timeout|terminated|refused)/i.test(error.message) ? 'database_connection' : 'unexpected';
  const name = error instanceof Error && storageErrors.has(error.name) ? error.name : undefined;
  console.error(operation, { category, ...(category === 'storage' && name ? { code: name } : {}) });
}

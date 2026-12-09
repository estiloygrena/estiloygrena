import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '@/generated/prisma/client';
import { configuredSchema, runtimeDatabaseUrl } from './database-config';

const connection = globalThis as typeof globalThis & { estiloDb?: PrismaClient };
export type Db = Prisma.TransactionClient;

export function db() {
  return connection.estiloDb ??= new PrismaClient({
    adapter: new PrismaPg({
      connectionString: runtimeDatabaseUrl(),
      max: process.env.VERCEL ? 3 : 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 8_000,
    }, { schema: configuredSchema() }),
  });
}

export const rateLimitTable = () => Prisma.raw(`"${configuredSchema()}"."RateLimit"`);

export async function serialized<T>(work: (tx: Db, now: Date) => Promise<T>) {
  return db().$transaction(async tx => {
    // Shared by every calendar writer. The exclusion constraint also covers direct SQL writes.
    await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(321681)`;
    const [{ now, timezone }] = await tx.$queryRaw<{ now: Date; timezone: string }[]>`SELECT clock_timestamp() AS now, current_setting('TimeZone') AS timezone`;
    if (!['UTC', 'Etc/UTC', 'GMT'].includes(timezone)) throw Error('PostgreSQL session timezone must be UTC');
    return work(tx, now);
  }, { maxWait: 10_000, timeout: 15_000 });
}

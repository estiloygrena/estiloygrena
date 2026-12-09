import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { authConfig, securitySecret } from './config';
import { isAppOrigin } from './app-url';
import { db, rateLimitTable } from './db';
import { createSession, hmac, sha256, verifySession } from './security';
import { Problem } from './problem';
import { demoMode } from './demo-config';
import { reportOperation } from './operations';

const production = process.env.NODE_ENV === 'production';
const cookieName = production ? '__Host-eg-admin' : 'eg-admin';
const sessionOptions = { httpOnly: true, secure: production, sameSite: 'lax' as const, path: '/' };
const eightHours = 8 * 60 * 60;
export const recentCookie = (attempt: string) => `${production ? '__Secure-' : ''}eg-reserva-${attempt}`;
export const recentOptions = () => ({ httpOnly: true, secure: production, sameSite: 'lax' as const,
  path: demoMode() ? '/pago' : '/pago/resultado', maxAge: 3600 });

export const getAdmin = cache(async function () {
  const value = (await cookies()).get(cookieName)?.value;
  if (!value) return null;
  try {
    const config = authConfig();
    if (!verifySession(value, config.secret, config.username, config.key)) return null;
    const active = await db().adminSession.findUnique({
      where: { tokenHash: sha256(value), expiresAt: { gt: new Date() } }, select: { tokenHash: true },
    });
    return active ? config.username : null;
  } catch (error) {
    reportOperation('auth.session_read', error);
    return null;
  }
});

export async function requireAdmin() {
  const admin = await getAdmin();
  if (!admin) redirect('/admin/login');
  return admin;
}

export async function startSession() {
  const { secret, username, key } = authConfig();
  const expiresAt = new Date(Date.now() + eightHours * 1000);
  const session = createSession(secret, username, key, expiresAt.getTime());
  const jar = await cookies();
  const previous = jar.get(cookieName)?.value;
  await db().$transaction(async tx => {
    if (previous) await tx.adminSession.deleteMany({ where: { tokenHash: sha256(previous) } });
    await tx.adminSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await tx.adminSession.create({ data: { tokenHash: sha256(session), expiresAt } });
  });
  jar.set(cookieName, session, { ...sessionOptions, maxAge: eightHours });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (token) await db().adminSession.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.set(cookieName, '', { ...sessionOptions, maxAge: 0 });
}

export async function requireOrigin() {
  const origin = (await headers()).get('origin');
  if (!origin || !isAppOrigin(origin)) throw new Problem('La solicitud no es válida.', 403);
  return origin;
}

export async function limit(scope: string, maximum: number, seconds: number) {
  const request = await headers();
  const address = process.env.VERCEL
    ? request.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
    : 'local';
  const key = hmac(securitySecret(), `rate:${scope}:${address}`);
  const [row] = await db().$queryRaw<{ count: number }[]>`
    INSERT INTO ${rateLimitTable()} AS limits ("key", "count", "expiresAt")
    VALUES (${key}, 1, now() + ${seconds} * interval '1 second')
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN limits."expiresAt" <= now() THEN 1 ELSE LEAST(limits."count" + 1, 1000000) END,
      "expiresAt" = CASE WHEN limits."expiresAt" <= now() THEN EXCLUDED."expiresAt" ELSE limits."expiresAt" END
    RETURNING "count"`;
  if (row.count > maximum) throw new Problem('Demasiados intentos. Intenta más tarde.', 429);
}

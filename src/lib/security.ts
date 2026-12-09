import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const hmac = (secret: string, value: string) => createHmac('sha256', secret).update(value).digest('hex');
export const fixedCompare = (a: string, b: string) => timingSafeEqual(
  Buffer.from(sha256(a), 'hex'), Buffer.from(sha256(b), 'hex'),
);
export const reference = () => randomBytes(6).toString('hex').toUpperCase();
export const validToken = (token: string) => /^[a-f0-9]{64}$/.test(token);
export const bookingToken = (secret: string, key: string) => hmac(secret, `booking-v1:${key}`);
export const adminCredentialKey = (secret: string, username: string, password: string) =>
  hmac(secret, `admin-credentials-v2:${JSON.stringify([username, password])}`);

export function createSession(secret: string, username: string, hash: string, expires: number) {
  const payload = `${expires}.${randomBytes(24).toString('hex')}`;
  return `${payload}.${hmac(secret, `admin-v1:${username}:${hash}:${payload}`)}`;
}

export function verifySession(session: string, secret: string, username: string, hash: string, now = Date.now()) {
  const match = session.match(/^(\d{13})\.([a-f\d]{48})\.([a-f\d]{64})$/);
  if (!match || Number(match[1]) <= now) return false;
  return fixedCompare(match[3], hmac(secret, `admin-v1:${username}:${hash}:${match[1]}.${match[2]}`));
}

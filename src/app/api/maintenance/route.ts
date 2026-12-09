import { fixedCompare } from '@/lib/security';
import { serialized } from '@/lib/db';
import { expireHolds } from '@/lib/schedule';
import { cleanOrphans } from '@/lib/media';
import { reconcileRecent } from '@/lib/payments';

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32 || !fixedCompare(request.headers.get('authorization') ?? '', `Bearer ${secret}`)) return new Response(null, { status: 401 });
  await serialized(async (tx, now) => {
    await expireHolds(tx, now);
    await tx.rateLimit.deleteMany({ where: { expiresAt: { lt: now } } });
    await tx.adminSession.deleteMany({ where: { expiresAt: { lt: now } } });
  });
  const [removed, reconciled] = await Promise.all([cleanOrphans(5), reconcileRecent(new Date())]);
  return Response.json({ removed, reconciled }, { headers: { 'Cache-Control': 'no-store' } });
}

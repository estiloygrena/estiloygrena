import { fixedCompare } from '@/lib/security';
import { db, serialized } from '@/lib/db';
import { expireHolds } from '@/lib/schedule';
import { reconcileDueOrders } from '@/lib/orders';
import { processBacklog } from '@/lib/payment-events';
import { runNotifications } from '@/lib/notifications';

export const maxDuration = 60;
export async function GET(req: Request) {
  const key = process.env.CRON_SECRET;
  if (!key || key.length < 32 || !fixedCompare(req.headers.get('authorization') ?? '', 'Bearer ' + key)) {
    return new Response(null, { status: 401 });
  }
  const released = await serialized(expireHolds);
  const results = await Promise.allSettled([processBacklog(), reconcileDueOrders(new Date()), runNotifications()]);
  const [queued, review] = await Promise.all(['QUEUED','VERIFY_DETAILS'].map(outcome => db().webhookEvent.count({ where: { outcome } })));
  const [events, orders, notices] = results.map(r => r.status === 'fulfilled' ? r.value : null);
  const failed = results[1].status === 'fulfilled' && results[1].value.failed;
  if (failed || review) console.warn('Payment reconciliation', { failed, review, queued });
  return Response.json({ released: released.count, events, orders, notices, queued, review }, {
    status: failed || results.some(r => r.status === 'rejected') ? 503 : 200, headers: { 'Cache-Control': 'no-store' },
  });
}

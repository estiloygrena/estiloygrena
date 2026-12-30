import { sha256 } from '@/lib/security';
import { paymentConfig } from '@/lib/config';
import { db } from '@/lib/db';
import { verifyWebhook } from '@/lib/payment-security';
import { processEvent } from '@/lib/payment-events';

const topics = new Map([
  ['order','order'], ['orders_v2','order'], ['payment','payment'], ['chargebacks','chargebacks'], ['topic_chargebacks_wh','chargebacks'],
  ['claims','claims'], ['topic_claims_integration_wh','claims'],
]);
export async function POST(req: Request) {
  try {
    const config = paymentConfig();
    if (!config) return new Response(null, { status: 503 });
    const query = new URL(req.url).searchParams;
    const topic = topics.get(query.get('type') ?? '');
    if (!topic || query.getAll('type').length !== 1) return new Response(null, { status: 400 });
    const resource = query.get('data.id');
    const requestId = req.headers.get('x-request-id');
    if (!resource || (topic === 'order') !== /^ORD/i.test(resource) || query.getAll('data.id').length !== 1 ||
        !verifyWebhook(config.secret, req.headers.get('x-signature'), requestId, resource)) return new Response(null, { status: 401 });
    const providerId = resource.toUpperCase();
    const id = sha256(`mp:${topic}:${providerId}:${requestId}`);
    await db().webhookEvent.upsert({ where: { id }, create: { id, providerId, topic, outcome: 'QUEUED' }, update: {} });
    await processEvent(id);
    return new Response(null, { status: 200 });
  } catch { return new Response(null, { status: 503 }); }
}

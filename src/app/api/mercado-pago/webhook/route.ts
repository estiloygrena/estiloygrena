import { sha256 } from '@/lib/security';
import { paymentConfig } from '@/lib/config';
import { verifyWebhook } from '@/lib/payment-security';
import { syncChargeback, syncPayment } from '@/lib/payments';

export async function POST(req: Request) {
  try {
    const config = paymentConfig();
    if (!config) return new Response(null, { status: 503 });
    const params = new URL(req.url).searchParams;
    const topic = params.get('type');
    if (topic !== 'payment' && topic !== 'chargebacks' && topic !== 'topic_chargebacks_wh') return new Response(null, { status: 200 });
    const resourceId = params.get('data.id');
    const requestId = req.headers.get('x-request-id');
    if (!verifyWebhook(config.secret, req.headers.get('x-signature'), requestId, resourceId)) return new Response(null, { status: 401 });
    const eventId = sha256(`mp:${topic}:${resourceId}:${requestId}`);
    if (topic === 'payment') await syncPayment(resourceId!, eventId);
    else await syncChargeback(resourceId!, eventId);
    return new Response(null, { status: 200 });
  } catch {
    console.error('Payment notification could not be processed');
    return new Response(null, { status: 503 });
  }
}

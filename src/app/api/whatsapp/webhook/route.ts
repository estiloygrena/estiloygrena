import { createHmac } from 'node:crypto';
import { fixedCompare } from '@/lib/security';
import { whatsappConfig } from '@/lib/whatsapp-config';
import { processWhatsApp } from '@/lib/notifications';
import { readBody } from '@/lib/request-body';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const config = whatsappConfig();
  if (!config || params.get('hub.mode') !== 'subscribe' ||
      !fixedCompare(params.get('hub.verify_token') ?? '', config.verifyToken)) return new Response(null, { status: 403 });
  return new Response(params.get('hub.challenge'), { headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain' } });
}
export async function POST(request: Request) {
  const config = whatsappConfig();
  if (!config) return new Response(null, { status: 503 });
  try {
    const raw = await readBody(request, 512_000);
    const signature = 'sha256=' + createHmac('sha256', config.secret).update(raw).digest('hex');
    if (!fixedCompare(signature, request.headers.get('x-hub-signature-256') ?? '')) return new Response(null, { status: 401 });
    await processWhatsApp(JSON.parse(raw.toString('utf8')));
    return new Response(null, { status: 200 });
  } catch { return new Response(null, { status: 503 }); }
}

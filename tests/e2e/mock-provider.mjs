import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const upstream = globalThis.fetch;
const refunds = new Map();
globalThis.fetch = async (input, options) => {
  const value = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (!value.startsWith('https://api.mercadopago.com/')) return upstream(input, options);
  if (options?.headers?.Authorization !== 'Bearer TEST-e2e-fixture-only') return new Response(null, { status: 401 });
  if (value.endsWith('/checkout/preferences')) {
    const body = JSON.parse(String(options?.body ?? '{}'));
    if (body.items?.[0]?.currency_id !== 'MXN' || body.items[0].unit_price !== 170 || !body.expires || !body.binary_mode) {
      return new Response(null, { status: 400 });
    }
    return Response.json({
      id: randomUUID(), init_point: 'https://www.mercadopago.com.mx/checkout/test',
      sandbox_init_point: `https://sandbox.mercadopago.com.mx/checkout/test?ref=${body.external_reference}`,
    });
  }
  if (/\/v1\/payments\/\d+$/.test(value)) {
    const fixture = JSON.parse(await readFile(process.env.ESTILO_MOCK_PAYMENT_FILE, 'utf8'));
    if (value.endsWith(`/${fixture.id}`)) return Response.json(fixture);
  }
  const refundPath = value.match(/\/v1\/payments\/(\d+)\/refunds$/);
  if (refundPath) {
    const fixture = JSON.parse(await readFile(process.env.ESTILO_MOCK_PAYMENT_FILE, 'utf8'));
    const key = options?.headers?.['X-Idempotency-Key'];
    if (refundPath[1] !== fixture.id || !key || options.method !== 'POST') return new Response(null, { status: 400 });
    if (!refunds.has(key)) {
      const request = JSON.parse(String(options.body ?? '{}'));
      refunds.set(key, {
        id: String(Date.now()), payment_id: fixture.id, amount: request.amount ?? fixture.transaction_amount,
        status: 'approved', date_created: new Date().toISOString(),
      });
    }
    return Response.json(refunds.get(key), { status: 201 });
  }
  return new Response(null, { status: 404 });
};

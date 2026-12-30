import { readFile, writeFile } from 'node:fs/promises';

const upstream = globalThis.fetch;
const file = process.env.ESTILO_MOCK_PAYMENT_FILE;
globalThis.fetch = async (input, options) => {
  const value = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (value.startsWith('https://graph.facebook.com/')) return new Response(null, { status: 503 });
  if (!value.startsWith('https://api.mercadopago.com/')) return upstream(input, options);
  const headers = new Headers(options?.headers);
  if (headers.get('authorization') !== 'Bearer TEST-e2e-fixture-only') return new Response(null, { status: 401 });
  const path = new URL(value).pathname;
  if (path === '/users/me') return Response.json({ id: 100047, site_id: 'MLM', tags: ['test_user'] });
  if (path === '/v1/orders' && options.method === 'POST') {
    const body = JSON.parse(options.body);
    if (headers.get('x-idempotency-key') !== body.external_reference || body.total_amount !== '105.00' ||
        body.processing_mode !== 'manual' || body.capture_mode !== 'automatic' || body.transactions ||
        body.config.online.success_url !== body.config.online.pending_url || !body.payer.email ||
        !body.config.payment_method.not_allowed_types.includes('ticket')) return new Response(null, { status: 400 });
    const data = { processing_mode: 'manual', returnUrl: body.config.online.success_url, id: 'ORD01EGTEST000000000012345678', type: 'online', user_id: '100047', currency: 'MXN', live_mode: false,
      external_reference: body.external_reference, total_amount: '105.00', status: 'processing', created_date: new Date().toISOString(),
      last_updated_date: new Date().toISOString(), transactions: { payments: [{ id: 'PAY01EGTEST000000000012345678', amount: '105.00',
        status: 'processing', payment_method: { type: 'debit_card' } }] } };
    await writeFile(file, JSON.stringify(data));
    return Response.json({ ...data, status: 'created', transactions: {}, checkout_url:
      'https://www.mercadopago.com.mx/checkout/v1/redirect?order_id=' + data.id });
  }
  const order = JSON.parse(await readFile(file, 'utf8'));
  if (path === '/v1/orders/' + order.id) return Response.json(order);
  if (path === '/v1/orders/' + order.id + '/refund' && headers.has('x-idempotency-key')) {
    const { id, amount } = JSON.parse(options.body).transactions[0];
    if (id !== order.transactions.payments[0].id || amount !== '50.00') return new Response(null, { status: 400 });
    order.status_detail = 'partially_refunded';
    order.transactions.refunds = [{ id: 'REF01EGTEST12345678', transaction_id: id, amount, status: 'processed' }];
    order.last_updated_date = new Date().toISOString();
    await writeFile(file, JSON.stringify(order));
    return Response.json(order);
  }
  return new Response(null, { status: 404 });
};

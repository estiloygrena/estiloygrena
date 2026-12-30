import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { defaults } from '@/lib/settings';
import { paymentAvailable } from '@/lib/config';
import { reserve, privateAppointment, replaceService, offer, changeAppointment } from '@/lib/bookings';
import { checkout, recordCash, refundPayment } from '@/lib/payments';
import { syncOrder, reconcileOrder } from '@/lib/orders';
import { addDays, dayKey } from '@/lib/dates';
import { ledger } from '@/lib/rules';
import { hmac } from '@/lib/security';
import { POST as primary } from '@/app/webhooks/route';
import { POST as alias } from '@/app/api/mercado-pago/webhook/route';
import { GET as jobs } from '@/app/api/jobs/route';

const url = process.env.TEST_DATABASE_URL;
if (url && !/^\/estilo_test(?:[-_]\w+)?$/.test(new URL(url).pathname)) throw Error('Isolated database required');
const secret = randomUUID();
const id = () => randomUUID().replaceAll('-', '').toUpperCase();
const money = (amount: number) => (amount / 100).toFixed(2);
const config = { bookingEnabled: true, onlineEnabled: true, allowInShop: true, customerWhatsApp: false };

function mock(cents = 10500) {
  const now = new Date().toISOString();
  const order = {
    id: 'ORDTST' + id(), type: 'online', user_id: '10101', live_mode: false, processing_mode: 'manual',
    currency: 'MXN', external_reference: '', status: 'created', status_detail: 'created',
    created_date: now, last_updated_date: now, total_amount: money(cents), total_paid_amount: '0.00', checkout_url: '',
    transactions: { payments: [] as { id: string; status: string; status_detail: string; amount: string;
      paid_amount: string; payment_method: { type: string } }[] },
  };
  order.checkout_url = 'https://www.mercadopago.com.mx/checkout/v1/redirect?order_id=' + order.id;
  let lost = false, fail = false;
  const keys: string[] = [];
  const seller = { id: 10101, site_id: 'MLM', tags: ['test_user'] };
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit) => {
    if (path.endsWith('/users/me')) return Response.json(seller);
    if (fail) throw Error('offline');
    if (init.method === 'POST') {
      const body = JSON.parse(String(init.body));
      keys.push(new Headers(init.headers).get('x-idempotency-key')!);
      order.external_reference = body.external_reference;
      expect(body).toMatchObject({ processing_mode: 'manual', capture_mode: 'automatic', total_amount: money(cents),
        items: [{ quantity: 1, unit_price: money(cents) }], config: { online: { auto_return: 'all' } } });
      expect(body.transactions).toBeUndefined();
      expect(body.notification_url).toBeUndefined();
      expect(body.config.online.failure_url).toContain('/pago/resultado?referencia=');
      expect(body.expiration_time).toMatch(/^PT\d+S$/);
      if (lost) throw Error('lost');
    }
    return Response.json(path.includes('?') ? { data: [order] } : order);
  }));
  const pay = (status = 'processed', detail = 'accredited') => {
    order.status = status;
    order.status_detail = detail;
    order.total_paid_amount = order.total_amount;
    order.last_updated_date = new Date().toISOString();
    order.transactions.payments = [{ id: order.transactions.payments[0]?.id ?? 'PAY' + id(), amount: money(cents),
      paid_amount: money(cents), status, status_detail: detail, payment_method: { type: 'credit_card' } }];
  };
  return { order, keys, seller, pay, lose: () => { lost = true; }, offline: (value: boolean) => { fail = value; } };
}

async function fixture() {
  const service = await db().service.create({ data: { name: 'Corte sintético', priceCents: 35000, durationMinutes: 90,
    active: true, policy: 'PERCENT', depositPercent: 30, allowShopAlternative: true, allowFullAlternative: true } });
  const member = await db().barber.create({ data: { name: 'Prueba', active: true, inheritBusinessHours: true,
    services: { create: { serviceId: service.id } } } });
  const input = { serviceId: service.id, key: randomUUID(), barberId: member.id, day: addDays(dayKey(), 5), minute: 720,
    email: 'test@example.invalid', phone: '+528110000000', customerName: 'Prueba', termsAccepted: true as const,
    expectedPrice: 35000, expectedDue: 10500, method: 'online' as const };
  return { service, input };
}
const suite = url ? describe.sequential : describe.skip;
suite('Checkout Pro with Orders, synthetic seller and PostgreSQL', () => {
  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, MERCADO_PAGO_ACCESS_TOKEN: randomUUID(), MERCADO_PAGO_WEBHOOK_SECRET: secret,
      MERCADO_PAGO_MERCHANT_ID: '10101', MERCADO_PAGO_MODE: 'sandbox', MERCADO_PAGO_CHECKOUT: 'pro_orders',
      MERCADO_PAGO_PUBLIC_KEY: '', AUTH_SECRET: randomUUID(), CRON_SECRET: randomUUID() });
    await db().businessSettings.upsert({ where: { id: 1 }, create: { ...defaults, ...config }, update: config });
    await db().businessHours.createMany({ data: Array.from({ length: 7 }, (_, weekday) => ({ weekday, startMinute: 480, endMinute: 1200 })), skipDuplicates: true });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  afterAll(async () => { await db().$disconnect(); });

  it('authenticates a non-writing webhook check with two independent signatures', async () => {
    const rid = 'check-' + randomUUID();
    const ts = Date.now().toString();
    const probe = hmac(process.env.CRON_SECRET!, 'probe:' + rid);
    const sig = hmac(secret, 'id:ordsignaturecheck;request-id:' + rid + ';ts:' + ts + ';');
    const request = (signature: string, auth: string) => primary(new Request(
      'https://www.estiloygrena.com/webhooks?type=order&data.id=ORDSIGNATURECHECK', {
        method: 'POST', headers: { 'x-request-id': rid, 'x-signature': 'ts=' + ts + ',v1=' + signature, 'x-estilo-probe': auth },
      }));
    const count = await db().webhookEvent.count();
    expect((await request('0'.repeat(64), probe)).status).toBe(401);
    expect((await request(sig, '')).status).toBe(401);
    const result = await request(sig, probe);
    expect(result.status).toBe(200);
    expect(result.headers.get('x-estilo-probe')).toBe('verified');
    expect(await db().webhookEvent.count()).toBe(count);
  });

  it('keeps the local, deposit and full alternatives independent for each service', async () => {
    const { service } = await fixture();
    const shop = { ...defaults, ...config };
    for (const local of [false, true]) {
      for (const total of [false, true]) {
        const row = { ...service, allowShopAlternative: local, allowFullAlternative: total };
        for (const policy of ['FIXED','PERCENT'] as const) {
          const choice = { ...row, policy, depositCents: 10500, depositPercent: 30 };
          expect(offer(choice,shop,true)).toMatchObject({ shop: local, online: true, full: total, due: 10500 });
          expect(offer(choice,shop,false)).toMatchObject({ shop: local, online: false, full: false });
          expect(offer(choice,{ ...shop, allowInShop: false },true).shop).toBe(false);
        }
        expect(offer({ ...row, policy: 'FULL' },shop,true)).toMatchObject({ shop: local, online: true, full: false, due: 35000 });
        expect(offer({ ...row, policy: 'IN_SHOP' },shop,true)).toMatchObject({ shop: true, online: false, full: false, due: 0 });
      }
    }
  });

  it('settles $350 at 30%, exactly once, despite duplicate submissions and aliased delivery', async () => {
    const { input } = await fixture();
    const [a,b] = await Promise.all([reserve(input), reserve(input)]);
    expect(a.token).toBe(b.token);
    const mp = mock();
    const results = await Promise.allSettled([checkout(a.token), checkout(a.token)]);
    expect(results.filter(x => x.status === 'fulfilled')).toHaveLength(1);
    expect(mp.keys).toEqual([mp.order.external_reference]);
    expect((await privateAppointment(a.token))?.attempt?.snapshot).toMatchObject({ price: 35000, due: 10500, currency: 'MXN',
      percent: 30, duration: 90, barberId: input.barberId });
    mp.pay();
    const ts = Date.now().toString();
    const delivery = randomUUID();
    const sig = hmac(secret, 'id:' + mp.order.id.toLowerCase() + ';request-id:' + delivery + ';ts:' + ts + ';');
    const post = (signature: string) => new Request('https://www.estiloygrena.com/webhooks?type=order&data.id=' + mp.order.id,
      { method: 'POST', headers: { 'x-request-id': delivery, 'x-signature': 'ts=' + ts + ',v1=' + signature } });
    expect((await primary(post('bad'))).status).toBe(401);
    expect((await privateAppointment(a.token))?.status).toBe('HELD');
    for (const route of [primary,alias]) expect((await route(post(sig))).status).toBe(200);
    expect(await db().webhookEvent.count({ where: { providerId: mp.order.id } })).toBe(1);
    const current = (await privateAppointment(a.token))!;
    expect(current.status).toBe('CONFIRMED');
    expect(ledger(current.transactions,35000,false)).toMatchObject({ paid: 10500, balance: 24500 });
    const key = randomUUID();
    await Promise.all([1,2].map(() => recordCash(current.id,24500,key,'test')));
    await expect(recordCash(current.id,24500,randomUUID(),'test')).rejects.toThrow();
    const paid = (await privateAppointment(a.token))!;
    expect(paid.transactions).toHaveLength(2);
    expect(ledger(paid.transactions,35000,false)).toMatchObject({ paid: 35000, balance: 0 });
  });

  it('confirms cash immediately, locks overlapping intervals and records service changes without losing the ledger', async () => {
    const { input } = await fixture();
    const cash = await reserve({ ...input, method: 'shop', expectedDue: 0 });
    expect(cash.appointment).toMatchObject({ status: 'CONFIRMED', priceCents: 35000, requiredCents: 0 });
    await expect(reserve({ ...input, key: randomUUID(), minute: 780 })).rejects.toThrow();
    await recordCash(cash.appointment.id,35000,randomUUID(),'test');
    const next = await db().service.create({ data: { name: 'Cambio', priceCents: 22000, durationMinutes: 60, active: true,
      barbers: { create: { barberId: input.barberId } } } });
    await replaceService(cash.appointment.id,next.id,0,22000,'test');
    await expect(replaceService(cash.appointment.id,next.id,0,22000,'test')).rejects.toThrow();
    expect(await privateAppointment(cash.token)).toMatchObject({ causedAttention: true, priceCents: 22000, transactions: [{ amountCents: 35000 }] });
  });

  it('reconciles a lost response and missed webhook by reference after the sales switch is turned off', async () => {
    const { input } = await fixture();
    const a = await reserve({ ...input, method: 'full', expectedDue: 35000 });
    const mp = mock(35000);
    mp.lose();
    await expect(checkout(a.token)).rejects.toThrow();
    mp.pay('processing','in_process');
    await expect(checkout(a.token,1)).rejects.toThrow();
    expect(mp.keys).toHaveLength(1);
    expect((await privateAppointment(a.token))?.status).toBe('HELD');
    mp.pay();
    vi.stubEnv('MERCADO_PAGO_CHECKOUT','off');
    expect(paymentAvailable()).toBe(false);
    await db().cardOrder.update({ where: { id: mp.keys[0] }, data: { nextRun: new Date(0) } });
    const response = await jobs(new Request('https://example.org/api/jobs', { headers: { authorization: 'Bearer ' + process.env.CRON_SECRET } }));
    expect(response.status).toBe(200);
    const current = (await privateAppointment(a.token))!;
    expect(current.status).toBe('CONFIRMED');
    expect(ledger(current.transactions,35000,false)).toMatchObject({ paid: 35000, balance: 0 });
  });

  it('refuses altered amounts, explicit local-only policy, stale prices and a mismatched seller', async () => {
    const { service, input } = await fixture();
    const settings = { ...defaults, ...config };
    expect(offer({ ...service, policy: 'IN_SHOP' },settings,true)).toMatchObject({ online: false, full: false });
    expect(offer({ ...service, policy: 'FIXED', depositCents: 12345 },settings,true)).toMatchObject({ due: 12345, full: true });
    expect(offer({ ...service, priceCents: 35005 },settings,true).due).toBe(10502);
    expect(offer({ ...service, depositPercent: 100 },settings,true)).toMatchObject({ due: 35000, full: false });
    await expect(reserve({ ...input, expectedDue: 1 })).rejects.toThrow();
    await expect(reserve({ ...input, expectedPrice: 37000 })).rejects.toThrow();
    const a = await reserve(input);
    const mp = mock();
    mp.seller.id++;
    await expect(checkout(a.token)).rejects.toThrow();
    expect(mp.keys).toHaveLength(0);
    mp.seller.id--;
    await checkout(a.token);
    mp.pay();
    mp.order.total_paid_amount = '104.99';
    await syncOrder(mp.order.id);
    expect(await privateAppointment(a.token)).toMatchObject({ status: 'HELD', causedAttention: true });
  });

  it('retains late funds after reassignment, ignores stale approvals and blocks a second payment', async () => {
    const { input } = await fixture();
    const a = await reserve(input);
    const mp = mock();
    await checkout(a.token);
    await db().appointment.update({ where: { id: a.appointment.id }, data: { expiresAt: new Date(Date.now() - 5000) } });
    const b = await reserve({ ...input, method: 'shop', key: randomUUID(), expectedDue: 0 });
    mp.pay();
    await syncOrder(mp.order.id);
    expect(await privateAppointment(a.token)).toMatchObject({ status: 'EXPIRED', causedAttention: true, paymentStatus: 'PARTIALLY_PAID' });
    expect((await privateAppointment(b.token))?.status).toBe('CONFIRMED');
    await expect(checkout(a.token)).rejects.toThrow();
    mp.pay('charged_back','charged_back');
    await syncOrder(mp.order.id);
    mp.pay();
    await syncOrder(mp.order.id);
    expect((await privateAppointment(a.token))?.paymentStatus).toBe('CHARGEBACK');
  });

  it('stores an event before acknowledging a network failure and retries it without browser help', async () => {
    const { input } = await fixture();
    const a = await reserve(input);
    const mp = mock();
    await checkout(a.token);
    mp.pay();
    mp.offline(true);
    const stamp = Date.now();
    const signature = hmac(secret, 'id:' + mp.order.id.toLowerCase() + ';request-id:retry;ts:' + stamp + ';');
    const post = await primary(new Request('https://www.estiloygrena.com/webhooks?data.id=' + mp.order.id + '&type=order',
      { method: 'POST', headers: { 'x-request-id': 'retry', 'x-signature': 'ts=' + stamp + ',v1=' + signature } }));
    expect(post.status).toBe(200);
    const queued = await db().webhookEvent.findFirstOrThrow({ where: { providerId: mp.order.id } });
    expect(queued).toMatchObject({ outcome: 'QUEUED', retries: 1 });
    mp.offline(false);
    await db().webhookEvent.update({ where: { id: queued.id }, data: { nextRun: new Date(0) } });
    const { processBacklog } = await import('@/lib/payment-events');
    await processBacklog();
    expect((await privateAppointment(a.token))?.status).toBe('CONFIRMED');
    mp.pay('in_mediation','in_mediation');
    await syncOrder(mp.order.id);
    const disputed = (await privateAppointment(a.token))!;
    expect(ledger(disputed.transactions,35000,false)).toMatchObject({ disputed: 10500, paid: 10500 });
    await expect(recordCash(disputed.id,24500,randomUUID(),'test')).rejects.toThrow();
  });

  it('flags two distinct successful payments while preserving both transaction IDs', async () => {
    const { input } = await fixture();
    const a = await reserve(input);
    const first = mock();
    await checkout(a.token);
    first.pay('failed','rejected_by_issuer');
    await syncOrder(first.order.id);
    const second = mock();
    await checkout(a.token,1);
    second.pay();
    await syncOrder(second.order.id);
    first.pay();
    vi.stubGlobal('fetch', async (path: string) => Response.json(path.endsWith('/users/me') ? first.seller : first.order));
    await syncOrder(first.order.id);
    const current = (await privateAppointment(a.token))!;
    expect(current.causedAttention).toBe(true);
    expect(ledger(current.transactions,35000,false)).toMatchObject({ paid: 21000 });
    expect(current.transactions).toHaveLength(2);
    await expect(recordCash(current.id,14000,randomUUID(),'test')).rejects.toThrow();
  });

  it('allows another generation only after a verified decline and flags a post-cancellation payment', async () => {
    const { input } = await fixture();
    const a = await reserve(input);
    const mp = mock();
    await checkout(a.token);
    mp.pay('failed','rejected_by_issuer');
    await reconcileOrder((await privateAppointment(a.token))!.attempt!.orders[0]);
    await expect(checkout(a.token,0)).rejects.toThrow();
    const next = mock();
    await checkout(a.token,1);
    await changeAppointment({ token: a.token },'CANCELLED','');
    next.pay();
    await syncOrder(next.order.id);
    const current = (await privateAppointment(a.token))!;
    expect(current).toMatchObject({ status: 'CANCELLED', causedAttention: true });
    await expect(refundPayment(current.transactions[0].id,35001,randomUUID(),'test')).rejects.toThrow();
  });
});

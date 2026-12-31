import { describe, expect, it, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { db, serialized } from '@/lib/db';
import { orderConfig, paymentAvailable, paymentBlocker, paymentConfig } from '@/lib/config';
import { defaults } from '@/lib/settings';
import { reserve, privateAppointment, changeAppointment, moveAppointment } from '@/lib/bookings';
import { submitCard, syncOrder, reconcileOrder } from '@/lib/orders';
import { refundPayment } from '@/lib/payments';
import { runNotifications } from '@/lib/notifications';
import { enqueue, withdraw } from '@/lib/outbox';
import { addDays, dayKey, MINUTE } from '@/lib/dates';
import { hmac } from '@/lib/security';
import { normalizePhone, whatsappRecipient } from '@/lib/phone';
import { templateDefinitions } from '@/lib/templates';
import { POST as notify } from '@/app/api/whatsapp/webhook/route';
import { POST as webhook } from '@/app/api/mercado-pago/webhook/route';

const url = process.env.TEST_DATABASE_URL;
if (url && !/^\/estilo_test(?:[-_]\w+)?$/.test(new URL(url).pathname)) throw Error('Use a dedicated estilo_test database.');
const secret = 'only-an-isolated-webhook-test-fixture-string';
const day = addDays(dayKey(), 4);
const phone = '+528110000000';
const time = (delta = 0) => new Date(Date.now() + delta).toISOString();
const fixtureId = () => randomUUID().replaceAll('-', '').toUpperCase().slice(0,26);

describe('Consent and templates', () => {
  it('does not allow a sandbox seller to confirm production appointments', () => {
    try {
      vi.stubEnv('VERCEL_ENV','production');
      vi.stubEnv('MERCADO_PAGO_MODE','sandbox');
      vi.stubEnv('MERCADO_PAGO_ACCESS_TOKEN','APP_USR-isolated-fixture');
      vi.stubEnv('MERCADO_PAGO_MERCHANT_ID','100077');
      vi.stubEnv('MERCADO_PAGO_WEBHOOK_SECRET',secret);
      vi.stubEnv('MERCADO_PAGO_PUBLIC_KEY','TEST-public-fixture-only');
      expect(orderConfig()).toBeNull();
      vi.stubEnv('VERCEL_ENV','preview');
      expect(orderConfig()?.mode).toBe('sandbox');
      vi.stubEnv('MERCADO_PAGO_PUBLIC_KEY','');
      expect(orderConfig()).toBeNull();
    } finally { vi.unstubAllEnvs(); }
  });

  it('requires a canonical host, matching mode and opt-in for hosted sales independently of jobs and Brick', () => {
    try {
      vi.stubEnv('VERCEL_ENV','production');
      vi.stubEnv('MERCADO_PAGO_ACCESS_TOKEN','isolated-synthetic-test-token');
      vi.stubEnv('MERCADO_PAGO_MERCHANT_ID','10101');
      vi.stubEnv('MERCADO_PAGO_WEBHOOK_SECRET',secret);
      vi.stubEnv('MERCADO_PAGO_PUBLIC_KEY','');
      vi.stubEnv('MERCADO_PAGO_CHECKOUT','pro_orders');
      vi.stubEnv('CRON_SECRET',randomUUID());
      vi.stubEnv('NEXT_PUBLIC_APP_URL','https://www.estiloygrena.com');
      for (const value of ['prod','live','Production','sandbox','']) {
        vi.stubEnv('MERCADO_PAGO_MODE',value);
        expect(paymentConfig()).toBeNull();
        expect(paymentAvailable()).toBe(false);
      }
      vi.stubEnv('MERCADO_PAGO_MODE','production');
      expect(paymentAvailable()).toBe(true);
      vi.stubEnv('NEXT_PUBLIC_APP_URL','https://example.org');
      expect(paymentAvailable()).toBe(false);
      vi.stubEnv('NEXT_PUBLIC_APP_URL','https://www.estiloygrena.com');
      vi.stubEnv('CRON_SECRET', '');
      vi.stubEnv('MERCADO_PAGO_MODE', ' production\n');
      vi.stubEnv('MERCADO_PAGO_CHECKOUT', 'pro_orders\r\n');
      vi.stubEnv('MERCADO_PAGO_ACCESS_TOKEN', '  isolated-synthetic-test-token ');
      vi.stubEnv('MERCADO_PAGO_MERCHANT_ID', ' 10101 ');
      vi.stubEnv('MERCADO_PAGO_WEBHOOK_SECRET', secret + '\n');
      expect(paymentConfig()).toMatchObject({ mode: 'production', token: 'isolated-synthetic-test-token', merchantId: '10101', secret });
      expect(paymentBlocker()).toBeNull();
      expect(orderConfig()).toBeNull();
      expect(paymentAvailable()).toBe(true);
      for (const key of ['MERCADO_PAGO_CHECKOUT','MERCADO_PAGO_ACCESS_TOKEN','MERCADO_PAGO_WEBHOOK_SECRET','MERCADO_PAGO_MERCHANT_ID']) {
        const value = process.env[key];
        vi.stubEnv(key, '');
        expect(paymentBlocker()).toContain(key);
        expect(paymentBlocker()).not.toContain(secret);
        expect(paymentAvailable()).toBe(false);
        if (key === 'MERCADO_PAGO_CHECKOUT') expect(paymentConfig()).not.toBeNull();
        vi.stubEnv(key, value);
      }
    } finally { vi.unstubAllEnvs(); }
  });

  it('normalizes Mexico, legacy WhatsApp IDs and international numbers', () => {
    expect(normalizePhone('81 1000 0000')).toBe(phone);
    expect(normalizePhone('+' + whatsappRecipient(phone))).toBe(phone);
    expect(normalizePhone('+1 202 555 0123')).toBe('+12025550123');
    expect(normalizePhone('+52 1234')).toBeNull();
  });
  it('prepares each Mexican utility template with positional examples', () => {
    const list = templateDefinitions('https://example.org');
    expect(list).toHaveLength(8);
    for (const item of list) {
      expect(item.language).toBe('es_MX');
      expect(item.category).toBe('UTILITY');
      expect(item.components[0].text!.match(/{{\d+}}/g)).toHaveLength(item.components[0].example!.body_text[0].length);
    }
  });
});

const suite = url ? describe.sequential : describe.skip;
suite('Orders and Cloud API with PostgreSQL and mocked HTTPS', () => {
  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url, AUTH_SECRET: secret, CRON_SECRET: secret, WHATSAPP_ENABLED: 'true', WHATSAPP_API_VERSION: 'v27.0',
      WHATSAPP_ACCESS_TOKEN: secret, WHATSAPP_PHONE_NUMBER_ID: '100099', WHATSAPP_BUSINESS_ACCOUNT_ID: '100088',
      WHATSAPP_WEBHOOK_VERIFY_TOKEN: secret, WHATSAPP_APP_SECRET: secret, MERCADO_PAGO_PUBLIC_KEY: 'TEST-public-fixture-only',
      MERCADO_PAGO_CHECKOUT: 'pro_orders', MERCADO_PAGO_ACCESS_TOKEN: 'TEST-orders-fixture', MERCADO_PAGO_MODE: 'sandbox',
      MERCADO_PAGO_MERCHANT_ID: '100077', MERCADO_PAGO_WEBHOOK_SECRET: secret,
    });
    const config = { bookingEnabled: true, allowInShop: true, onlineEnabled: true,
      customerWhatsApp: true, cancellationMinutes: 0, rescheduleMinutes: 0 };
    await db().businessSettings.upsert({ where: { id: 1 }, update: config, create: { ...defaults, ...config } });
    await db().businessHours.createMany({ data: Array.from({ length: 7 }, (_, weekday) =>
      ({ weekday, startMinute: 480, endMinute: 1200 })), skipDuplicates: true });
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => { await db().$disconnect(); });

  async function book(online = true, consent = true) {
    const service = await db().service.create({ data: { name: 'Prueba', policy: 'FULL', allowShopAlternative: true, priceCents: 21000, durationMinutes: 90, active: true } });
    const barber = await db().barber.create({ data: { name: 'Prueba', active: true, inheritBusinessHours: true,
      services: { create: { serviceId: service.id } } } });
    const request = { phone, email: 'synthetic@example.invalid', customerName: 'Sintético', day, minute: 720, serviceId: service.id, barberId: barber.id,
      key: randomUUID(), method: online ? 'online' as const : 'shop' as const, expectedPrice: 21000,
      expectedDue: online ? 21000 : 0, termsAccepted: true as const, whatsappConsent: consent };
    const result = await reserve(request);
    // A hold opened by the previous embedded integration.
    if (online) await db().paymentAttempt.update({ where: { appointmentId: result.appointment.id }, data: { flow: 'orders' } });
    return { ...result, request };
  }
  const card = { type: 'credit_card' as const, email: 'test@example.invalid', method: 'visa',
    token: 'fixturetokenonlydonotcharge', generation: 0 };
  function gateway() {
    const data = { id: 'ORD' + fixtureId(), type: 'online', status: 'processed', status_detail: 'accredited', total_amount: '210.00',
      total_paid_amount: '210.00', external_reference: '', currency: 'MXN', user_id: '100077', live_mode: false,
      created_date: time(), last_updated_date: time(), transactions: { payments: [{
        id: 'PAY' + fixtureId(), amount: '210.00', status: 'processed', status_detail: 'accredited',
        payment_method: { type: 'credit_card', transaction_security: { url: 'https://www.mercadopago.com/auth/test' } },
      }], refunds: [] as { id: string; transaction_id: string; amount: string; status: string }[] } };
    const keys: string[] = [];
    let lost = false;
    vi.stubGlobal('fetch', vi.fn(async (path: string, options?: RequestInit) => {
      if (path.endsWith('/users/me')) return Response.json({ id: 100077, site_id: 'MLM', tags: ['test_user'] });
      if (path.endsWith('/refund')) {
        const amount = options?.body ? JSON.parse(String(options.body)).transactions[0].amount : '210.00';
        data.transactions.refunds.push({ id: 'REF' + fixtureId(), transaction_id: data.transactions.payments[0].id, amount, status: 'processed' });
        data.status_detail = amount === '210.00' ? 'refunded' : 'partially_refunded';
        data.last_updated_date = time(2000);
      } else if (options?.method === 'POST') {
        const body = JSON.parse(String(options.body));
        keys.push(new Headers(options.headers).get('x-idempotency-key')!);
        data.external_reference = body.external_reference;
        if (lost) throw Error('timeout');
      } else if (path.includes('?')) return Response.json({ data: [data] });
      return Response.json(data);
    }));
    return { data, keys, lose: () => { lost = true; }, state: (status: string, detail: string) => {
      Object.assign(data, { status, status_detail: detail, last_updated_date: time() });
      Object.assign(data.transactions.payments[0], { status, status_detail: detail });
    } };
  }
  it('serializes double submit, confirms once, ignores older events and verifies a full refund', async () => {
    const a = await book();
    const { data, keys, state } = gateway();
    await Promise.allSettled([submitCard(a.token, card), submitCard(a.token, card)]);
    expect(keys).toEqual([data.external_reference]);
    const current = await privateAppointment(a.token);
    expect(current).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PAID' });
    const ts = String(Date.now());
    const event = () => webhook(new Request('https://example.org/?type=order&data.id=' + data.id, { method: 'POST', headers: {
      'x-request-id': 'delivery-test', 'x-signature': 'ts=' + ts + ',v1=' + hmac(secret, 'id:' + data.id.toLowerCase() + ';request-id:delivery-test;ts:' + ts + ';'),
    } }));
    expect((await event()).status).toBe(200);
    expect((await event()).status).toBe(200);
    expect(await db().webhookEvent.count({ where: { providerId: data.id } })).toBe(1);
    const jobs = await db().notificationJob.findMany({ where: { appointmentId: a.appointment.id } });
    expect(jobs.map(j => j.kind).sort()).toEqual(['confirmed','reminder','reminder']);
    state('failed','rejected');
    data.last_updated_date = time(-10000);
    await syncOrder(data.id);
    expect((await privateAppointment(a.token))?.paymentStatus).toBe('PAID');
    state('processed','accredited');
    const key = randomUUID();
    await refundPayment(current!.transactions[0].id, 21000, key, 'test');
    await refundPayment(current!.transactions[0].id, 21000, key, 'test');
    expect(data.transactions.refunds).toHaveLength(1);
    expect((await privateAppointment(a.token))?.paymentStatus).toBe('REFUNDED');
  });
  it('recovers a lost response by reference without issuing another charge', async () => {
    const a = await book();
    const provider = gateway();
    provider.lose();
    expect((await submitCard(a.token, card)).state).toBe('SUBMITTED');
    expect(new Set(provider.keys).size).toBe(1);
    const row = (await privateAppointment(a.token))!.attempt!.orders[0];
    await reconcileOrder(row);
    expect((await privateAppointment(a.token))?.status).toBe('CONFIRMED');
  });
  it('requires bank verification, releases the hold and flags late approval', async () => {
    const a = await book();
    const provider = gateway();
    provider.state('action_required','pending_challenge');
    expect(await submitCard(a.token, card)).toMatchObject({ state: 'PENDING', challenge: 'https://www.mercadopago.com/auth/test' });
    await db().appointment.update({ where: { id: a.appointment.id }, data: { expiresAt: new Date(Date.now() - MINUTE) } });
    const next = await reserve({ ...a.request, key: randomUUID(), method: 'shop', expectedDue: 0 });
    provider.state('processed','accredited');
    await syncOrder(provider.data.id);
    expect(await privateAppointment(a.token)).toMatchObject({ status: 'EXPIRED', causedAttention: true, paymentStatus: 'PAID' });
    expect((await privateAppointment(next.token))?.status).toBe('CONFIRMED');
    await expect(submitCard(a.token, card)).rejects.toThrow();
  });
  it('permits a fresh attempt only after rejection and quarantines amount mismatch', async () => {
    const a = await book();
    gateway().state('failed', 'rejected');
    expect((await submitCard(a.token, card)).state).toBe('REJECTED');
    await expect(submitCard(a.token, card)).rejects.toThrow();
    const provider = gateway();
    provider.data.total_amount = '190.00';
    expect((await submitCard(a.token, { ...card, generation: 1 })).state).toBe('REVIEW');
    expect(await privateAppointment(a.token)).toMatchObject({ status: 'HELD', causedAttention: true });
  });

  it('reschedules and cancels without retaining obsolete notices, respects opt-out and declined consent', async () => {
    const a = await book(false);
    const active = (appointmentId: string) => db().notificationJob.findMany({ where: { appointmentId, status: 'QUEUED' } });
    await moveAppointment({ token: a.token }, { day, minute: 900 });
    expect((await active(a.appointment.id)).map(r => r.kind).sort()).toEqual(['moved','reminder','reminder']);
    await changeAppointment({ token: a.token }, 'CANCELLED', '');
    expect((await active(a.appointment.id)).map(r => r.kind)).toEqual(['cancelled']);
    const b = await book(false);
    await serialized((tx, now) => withdraw(tx, b.appointment, now));
    expect(await active(b.appointment.id)).toHaveLength(0);
    expect(await active((await book(false, false)).appointment.id)).toHaveLength(0);
  });

  it('omits reminders whose deadline passed and rejects bookings outside business hours', async () => {
    const a = await book(false, false);
    await expect(reserve({ ...a.request, key: randomUUID(), minute: 360 })).rejects.toThrow('ya no está disponible');
    for (const [hours, count] of [[20,1],[1,0]]) {
      const b = await book(false, false);
      await serialized(async (tx, now) => {
        await enqueue(tx, { ...b.appointment, consentAt: now, startsAt: new Date(+now + hours * 60 * MINUTE) }, 'confirmed', now);
      });
      expect(await db().notificationJob.count({ where: { appointmentId: b.appointment.id, kind: 'reminder' } })).toBe(count);
    }
  });

  it('leases once, authenticates delivery events and handles late sent events', async () => {
    const a = await book(false);
    const id = a.appointment.id;
    const mock = vi.fn(async () => Response.json({ messages: [{ id: 'wamid.' + randomUUID() }] }));
    vi.stubGlobal('fetch', mock);
    await Promise.all([runNotifications(), runNotifications()]);
    const job = await db().notificationJob.findFirstOrThrow({ where: { appointmentId: id, kind: 'confirmed' } });
    expect(job.attempts).toBe(1);
    expect(job.status).toBe('SENT');
    const deliver = (status: string, valid = true) => {
      const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '100088', changes: [{ field: 'messages',
        value: { metadata: { phone_number_id: '100099' }, statuses: [{ id: job.providerId, status, timestamp: String(Math.floor(Date.now()/1000)) }] },
      }] }] });
      return notify(new Request('https://example.org', { method: 'POST', body, headers: {
        'x-hub-signature-256': 'sha256=' + hmac(valid ? secret : 'wrong', body),
      } }));
    };
    expect((await deliver('failed',false)).status).toBe(401);
    for (const status of ['delivered','read','sent','read']) expect((await deliver(status)).status).toBe(200);
    expect((await db().notificationJob.findUniqueOrThrow({ where: { id: job.id } })).status).toBe('READ');
    expect(await db().deliveryEvent.count({ where: { jobId: job.id } })).toBe(3);
  });
  it('records a permanent delivery failure, alerts the team and handles BAJA', async () => {
    await db().businessSettings.update({ where: { id: 1 }, data: { businessWhatsApp: true, businessRecipients: ['+528111111111'] } });
    const a = await book(false);
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ messages: [{ id: 'wamid.' + randomUUID() }] })));
    await runNotifications();
    const job = await db().notificationJob.findFirstOrThrow({ where: { appointmentId: a.appointment.id, kind: 'confirmed', business: false } });
    const body = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '100088', changes: [{ field: 'messages',
      value: { metadata: { phone_number_id: '100099' }, statuses: [{ id: job.providerId, status: 'failed',
        timestamp: String(Math.floor(Date.now()/1000)), errors: [{ code: 131026 }] }] },
    }] }] });
    await notify(new Request('https://example.org', { method: 'POST', body, headers: { 'x-hub-signature-256': 'sha256=' + hmac(secret, body) } }));
    expect(await db().notificationJob.findUnique({ where: { id: job.id } })).toMatchObject({ status: 'FAILED', lastError: 'Error de entrega 131026' });
    expect(await db().notificationJob.count({ where: { appointmentId: a.appointment.id, business: true, kind: 'failure' } })).toBe(1);
    const stop = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '100088', changes: [{ field: 'messages',
      value: { metadata: { phone_number_id: '100099' }, messages: [{ from: whatsappRecipient(phone), text: { body: 'BAJA' } }] },
    }] }] });
    await notify(new Request('https://example.org', { method: 'POST', body: stop, headers: { 'x-hub-signature-256': 'sha256=' + hmac(secret, stop) } }));
    expect((await privateAppointment(a.token))?.withdrawnAt).toBeTruthy();
    await db().businessSettings.update({ where: { id: 1 }, data: { businessWhatsApp: false, businessRecipients: [] } });
  });
  it('bounds provider timeout retries without losing a confirmed appointment', async () => {
    const a = await book(false);
    const job = await db().notificationJob.findFirstOrThrow({ where: { appointmentId: a.appointment.id, kind: 'confirmed' } });
    vi.stubGlobal('fetch', vi.fn(async () => { throw Error('timeout'); }));
    for (let i = 0; i < 5; i++) {
      await db().notificationJob.update({ where: { id: job.id }, data: { nextRun: new Date(0) } });
      await runNotifications();
    }
    expect(await db().notificationJob.findUnique({ where: { id: job.id } })).toMatchObject({ attempts: 5, status: 'FAILED' });
    expect((await privateAppointment(a.token))?.status).toBe('CONFIRMED');
  });
});

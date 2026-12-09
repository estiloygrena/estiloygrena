import { beforeAll, afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { randomInt, randomUUID } from 'node:crypto';
import { db, serialized } from '@/lib/db';
import { defaults } from '@/lib/settings';
import { reserve, changeAppointment, moveAppointment, privateAppointment } from '@/lib/bookings';
import { assignSlot, expireHolds } from '@/lib/schedule';
import { changeSchedule } from '@/lib/admin-schedules';
import { addDays, dayKey, atLocal } from '@/lib/dates';
import { syncChargeback, syncPayment, checkout, refundPayment } from '@/lib/payments';

const url = process.env.TEST_DATABASE_URL;
if (url && !/^\/estilo_test(?:[-_]\w+)?$/.test(new URL(url).pathname)) throw Error('Use a dedicated estilo_test database.');
const suite = url ? describe.sequential : describe.skip;
const testSecret = 'isolated-booking-test-secret-2026-for-auth';
const day = addDays(dayKey(), 2);
const iso = (offset = 0) => new Date(Date.now() + offset).toISOString();
const merchant = '1000047';
const numericId = () => String(randomInt(100_000_000, 999_999_999));

suite('PostgreSQL scheduling and mocked Mercado Pago', () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.AUTH_SECRET = testSecret;
    process.env.MERCADO_PAGO_ACCESS_TOKEN = 'TEST-isolated-no-provider-credentials';
    process.env.MERCADO_PAGO_MODE = 'sandbox';
    process.env.MERCADO_PAGO_MERCHANT_ID = merchant;
    process.env.MERCADO_PAGO_WEBHOOK_SECRET = testSecret;
    await db().businessSettings.upsert({ where: { id: 1 }, update: { bookingEnabled: true, allowInShop: true, onlineEnabled: true },
      create: { ...defaults, bookingEnabled: true, allowInShop: true, onlineEnabled: true } });
    await db().businessHours.createMany({ data: Array.from({ length: 7 }, (_, weekday) => ({ weekday, startMinute: 480, endMinute: 1200 })), skipDuplicates: true });
  });
  afterAll(async () => { await db().$disconnect(); vi.unstubAllGlobals(); });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  async function fixture(count = 1, duration = 60, remote = false) {
    const service = await db().service.create({ data: {
      name: `Fixture ${randomUUID()}`, durationMinutes: duration, priceCents: 65000, active: true,
      policy: remote ? 'FIXED' : 'IN_SHOP', depositCents: remote ? 18000 : null,
    } });
    const barbers = await Promise.all(Array.from({ length: count }, (_, n) => db().barber.create({ data: {
      name: `Fixture member ${n}`, active: true, services: { create: { serviceId: service.id } },
      hours: { createMany: { data: Array.from({ length: 7 }, (_, weekday) => ({ weekday, startMinute: 480, endMinute: 1200 })) } },
    } })));
    const request = (minute = 600, barberId?: string) => ({ serviceId: service.id, barberId, key: randomUUID(), day, minute,
      customerName: 'Fixture person', phone: '8111111111', expectedPrice: 65000, expectedDue: remote ? 18000 : 0,
      method: remote ? 'online' as const : 'shop' as const, termsAccepted: true as const });
    return { service, barbers, request };
  }

  it('commits at most one simultaneous request for the same barber and time', async () => {
    const f = await fixture();
    const result = await Promise.allSettled([reserve(f.request(600, f.barbers[0].id)), reserve(f.request(600, f.barbers[0].id))]);
    expect(result.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  });

  it('rejects demo payment and media records in a normal database', async () => {
    const f = await fixture();
    const { appointment } = await reserve(f.request());
    await expect(db().paymentTransaction.create({ data: { appointmentId: appointment.id, provider: 'DEMO',
      providerId: `demo:${randomUUID()}`, status: 'CAPTURED', amountCents: 15000 } })).rejects.toThrow();
    await expect(db().mediaAsset.create({ data: { objectKey: `demo/${randomUUID()}.webp`, url: '/demo/test', width: 1, height: 1,
      demo: { create: { data: Buffer.from([1]) } } } })).rejects.toThrow();
  });

  it('rejects an overlapping multi-hour interval, even through a direct database insert', async () => {
    const f = await fixture(1, 120);
    const [a, b] = await Promise.allSettled([reserve(f.request(600)), reserve(f.request(660))]);
    expect([a,b].filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const item = (a.status === 'fulfilled' ? a.value : b.status === 'fulfilled' ? b.value : null)!.appointment;
    const { id, createdAt, updatedAt, ...row } = item;
    expect(id && createdAt && updatedAt).toBeTruthy();
    await expect(db().appointment.create({ data: { ...row,
      tokenHash: randomUUID(), reference: randomUUID(), idempotencyHash: randomUUID(),
    } })).rejects.toThrow();
    await expect(db().appointment.create({ data: { ...row, startsAt: atLocal(day, 916), endsAt: atLocal(day, 1036),
      tokenHash: randomUUID(), reference: randomUUID(), idempotencyHash: randomUUID(),
    } })).rejects.toThrow();
    await expect(db().appointment.update({ where: { id }, data: { priceCents: item.priceCents + 1 } })).rejects.toThrow();
    const [adjacent] = await Promise.allSettled([reserve(f.request(780))]);
    expect(adjacent.status).toBe('fulfilled');
  });

  it('assigns different eligible barbers concurrently without preference', async () => {
    const f = await fixture(2);
    const rows = await Promise.all([reserve(f.request()), reserve(f.request())]);
    expect(new Set(rows.map(row => row.appointment.barberId)).size).toBe(2);
    await expect(reserve(f.request())).rejects.toThrow('ya no está disponible');
  });

  it('keeps 30- and 90-minute services on hourly starts with full overlap protection', async () => {
    const long = await fixture(1, 90);
    const booking = await reserve(long.request(600));
    expect(+booking.appointment.endsAt - +booking.appointment.startsAt).toBe(90 * 60_000);
    await expect(reserve(long.request(660))).rejects.toThrow('ya no está disponible');
    await expect(reserve(long.request(720))).resolves.toBeDefined();
    const short = await fixture(1, 30);
    const last = await reserve(short.request(1140));
    expect(+last.appointment.endsAt - +last.appointment.startsAt).toBe(30 * 60_000);
  });

  it('uses configurable half-hour starts and protects buffer snapshots in PostgreSQL', async () => {
    const f = await fixture();
    await db().businessSettings.update({ where: { id: 1 }, data: { startIntervalMinutes: 30, cleanupMinutes: 30 } });
    try {
      const first = (await reserve(f.request(630))).appointment;
      expect(first.cleanupMinutes).toBe(30);
      await expect(reserve(f.request(690))).rejects.toThrow('ya no está disponible');
      await expect(reserve(f.request(705))).rejects.toThrow('ya no está disponible');
      const { id, createdAt, updatedAt, ...row } = first;
      expect(id && createdAt && updatedAt).toBeTruthy();
      await expect(db().appointment.create({ data: { ...row, startsAt: atLocal(day, 690), endsAt: atLocal(day, 750),
        idempotencyHash: randomUUID(), tokenHash: randomUUID(), reference: randomUUID(),
      } })).rejects.toThrow();
      await expect(db().appointment.update({ where: { id }, data: { cleanupMinutes: 0 } })).rejects.toThrow();
      await expect(reserve(f.request(720))).resolves.toBeDefined();
    } finally {
      await db().businessSettings.update({ where: { id: 1 }, data: { startIntervalMinutes: 60, cleanupMinutes: 0 } });
    }
  });

  it('serializes idempotent repeats and checks changed inputs', async () => {
    const f = await fixture();
    const request = f.request();
    const [left, right] = await Promise.all([reserve(request), reserve(request)]);
    expect(left.token).toBe(right.token);
    expect(left.appointment.id).toBe(right.appointment.id);
    await expect(reserve({ ...request, minute: 660 })).rejects.toThrow('nueva solicitud');
    expect(await privateAppointment(left.token)).toMatchObject({ id: left.appointment.id });
    expect(await privateAppointment('a'.repeat(64))).toBeNull();
  });

  it('queues a booking behind a concurrent working-hours change', async () => {
    const f = await fixture();
    let entered!: () => void, release!: () => void;
    const locked = new Promise<void>(done => { entered = done; });
    const paused = new Promise<void>(done => { release = done; });
    const admin = serialized(async tx => {
      await tx.barberWorkingHours.updateMany({ where: { barberId: f.barbers[0].id }, data: { startMinute: 720 } });
      entered(); await paused;
    });
    await locked;
    const booking = Promise.allSettled([reserve(f.request(600))]);
    release(); await admin;
    expect((await booking)[0].status).toBe('rejected');
  });

  it('serializes time blocks with reservations and reports pre-existing appointments', async () => {
    const f = await fixture();
    const makeBlock = () => {
      const form = new FormData();
      for (const [key,value] of Object.entries({ operation: 'block', barberId: f.barbers[0].id, startDay: day,
        endDay: day, startTime: '10:00', endTime: '11:00', label: 'Test block', kind: 'MANUAL' })) form.set(key,value);
      return form;
    };
    const [block, booking] = await Promise.allSettled([changeSchedule(makeBlock(), 'test'), reserve(f.request(600))]);
    expect(block.status).toBe('fulfilled');
    if (block.status === 'fulfilled') {
      expect(block.value).toEqual(booking.status === 'fulfilled'
        ? [{ id: booking.value.appointment.id, reference: booking.value.appointment.reference }] : []);
    }
    await expect(reserve(f.request(600))).rejects.toThrow();
  });

  it('uses the same restrictions for rescheduling and cancellation releases capacity', async () => {
    const f = await fixture();
    const first = await reserve(f.request(600));
    const second = await reserve(f.request(660));
    await expect(moveAppointment({ token: first.token }, { day, minute: 660 })).rejects.toThrow('ya no está disponible');
    await changeAppointment({ id: second.appointment.id }, 'CANCELLED', '', 'test');
    await moveAppointment({ token: first.token }, { day, minute: 660 });
    expect((await privateAppointment(first.token))?.startsAt).toEqual(atLocal(day, 660));
    await expect(changeAppointment({ id: second.appointment.id }, 'COMPLETED', '', 'test')).rejects.toThrow();
  });

  it('keeps in-shop bookings and existing appointment changes available with payments misconfigured', async () => {
    const f = await fixture();
    const secret = process.env.MERCADO_PAGO_WEBHOOK_SECRET;
    try {
      delete process.env.MERCADO_PAGO_WEBHOOK_SECRET;
      const existing = await reserve(f.request());
      await db().businessSettings.update({ where: { id: 1 }, data: { bookingEnabled: false } });
      await expect(reserve(f.request(660))).rejects.toThrow('Las reservaciones en línea están cerradas');
      await moveAppointment({ token: existing.token }, { day, minute: 660 });
      expect((await privateAppointment(existing.token))?.startsAt).toEqual(atLocal(day, 660));
    } finally {
      process.env.MERCADO_PAGO_WEBHOOK_SECRET = secret;
      await db().businessSettings.update({ where: { id: 1 }, data: { bookingEnabled: true } });
    }
  });

  function mockPayment(id: string, attempt: string, overrides: Record<string,unknown> = {}) {
    return { id, status: 'approved', currency_id: 'MXN', collector_id: merchant, external_reference: attempt,
      transaction_amount: 180, transaction_amount_refunded: 0, live_mode: false, date_created: iso(-8000),
      date_approved: iso(-1000), date_last_updated: iso(), refunds: [], ...overrides };
  }

  it('creates a stable checkout and verifies duplicate and out-of-order payment notifications', async () => {
    const f = await fixture(1, 60, true);
    const reserved = await reserve(f.request());
    const { attempt } = (await privateAppointment(reserved.token))!;
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('VERCEL_URL', 'estilo-payment-preview.vercel.app');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'estilo.vercel.app');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', undefined);
    let payment = mockPayment(numericId(), attempt!.id);
    const mocked = vi.fn(async (input: string, init?: RequestInit) => {
      if (input.includes('preferences')) {
        const req = JSON.parse(String(init?.body));
        expect(req.external_reference).toBe(attempt?.id);
        expect(req.items[0]).toMatchObject({ currency_id: 'MXN', unit_price: 180 });
        const preview = 'https://estilo-payment-preview.vercel.app';
        const result = `${preview}/pago/resultado?referencia=${attempt!.id}`;
        expect(req.back_urls).toEqual({ success: result, pending: result, failure: result });
        expect(req.notification_url).toBe(`${preview}/api/mercado-pago/webhook?source_news=webhooks`);
        return Response.json({ id: randomUUID(), init_point: 'https://www.mercadopago.com.mx/checkout/v1', sandbox_init_point: 'https://sandbox.mercadopago.com.mx/checkout/v1' });
      }
      return Response.json(payment);
    });
    vi.stubGlobal('fetch', mocked);
    expect((await checkout(reserved.token)).url).toContain('sandbox.mercadopago.com.mx');
    await checkout(reserved.token);
    expect(mocked.mock.calls.filter(([path]) => path.includes('preferences'))).toHaveLength(1);
    const event = randomUUID();
    await Promise.all([syncPayment(payment.id, event), syncPayment(payment.id, event)]);
    expect(await db().webhookEvent.count({ where: { id: event } })).toBe(1);
    expect(await db().paymentTransaction.count({ where: { appointmentId: reserved.appointment.id } })).toBe(1);
    expect(await privateAppointment(reserved.token)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PARTIALLY_PAID' });
    payment = mockPayment(payment.id, attempt!.id, { status: 'rejected', date_last_updated: iso(-60_000) });
    await syncPayment(payment.id, randomUUID());
    expect(await privateAppointment(reserved.token)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PARTIALLY_PAID' });
    payment = mockPayment(payment.id, attempt!.id, { status: 'rejected', date_last_updated: iso(3000) });
    await syncPayment(payment.id, randomUUID());
    expect(await privateAppointment(reserved.token)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PARTIALLY_PAID', causedAttention: true });
    vi.unstubAllGlobals();
  });

  it('reclaims expired holds and flags late approval without displacing the next customer', async () => {
    const f = await fixture(1, 60, true);
    const original = await reserve(f.request());
    const previous = (await privateAppointment(original.token))!;
    await db().appointment.update({ where: { id: original.appointment.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const paymentId = numericId();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(mockPayment(paymentId, previous.attempt!.id))));
    const [approval, expiry, next] = await Promise.allSettled([
      syncPayment(paymentId, randomUUID()), serialized(expireHolds), reserve(f.request()),
    ]);
    for (const result of [approval, expiry, next]) if (result.status === 'rejected') throw result.reason;
    expect([approval, expiry, next].map(item => item.status)).toEqual(['fulfilled','fulfilled','fulfilled']);
    expect(await privateAppointment(original.token)).toMatchObject({ status: 'EXPIRED', causedAttention: true, paymentStatus: 'PARTIALLY_PAID' });
    expect(await db().appointment.count({ where: { barberId: f.barbers[0].id, status: { in: ['HELD','CONFIRMED'] } } })).toBe(1);
    vi.unstubAllGlobals();
  });

  it('rejects unverified amounts and reconciles a partial refund once', async () => {
    const f = await fixture(1, 60, true);
    const result = await reserve(f.request());
    const paymentId = numericId();
    const current = (await privateAppointment(result.token))!;
    let payment = mockPayment(paymentId, current.attempt!.id, { transaction_amount: 181 });
    const providerRefund = { id: numericId(), payment_id: paymentId, amount: 50, status: 'approved', date_created: iso() };
    const paymentMock = vi.fn(async (input: string, init?: RequestInit) => {
      if (input.endsWith('/refunds')) {
        expect((init?.headers as Record<string,string>)['X-Idempotency-Key']).toBeTruthy();
        expect(JSON.parse(String(init?.body))).toEqual({ amount: 50 });
        return Response.json(providerRefund);
      }
      return Response.json(payment);
    });
    vi.stubGlobal('fetch', paymentMock);
    await syncPayment(paymentId, randomUUID());
    expect(await privateAppointment(result.token)).toMatchObject({ status: 'HELD', causedAttention: true });
    payment = mockPayment(paymentId, current.attempt!.id);
    await syncPayment(paymentId);
    const saved = await db().paymentTransaction.findUniqueOrThrow({ where: { providerId: paymentId } });
    const key = randomUUID();
    await refundPayment(saved.id, 5000, key, 'test');
    await refundPayment(saved.id, 5000, key, 'test');
    // A subsequent provider snapshot can lag behind a successful refund.
    await syncPayment(paymentId);
    await expect(refundPayment(saved.id, 18000, randomUUID(), 'test')).rejects.toThrow('No se puede aplicar');
    payment = mockPayment(paymentId, current.attempt!.id, { transaction_amount_refunded: 50, refunds: [providerRefund] });
    await syncPayment(paymentId);
    expect(paymentMock.mock.calls.filter(([path]) => path.endsWith('/refunds'))).toHaveLength(1);
    expect(await db().paymentRefund.count({ where: { transactionId: saved.id } })).toBe(1);
    expect(await privateAppointment(result.token)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'PARTIALLY_REFUNDED' });
    vi.unstubAllGlobals();
  });

  it('uses a full refund request and rejects a result for a different payment', async () => {
    const f = await fixture(1, 60, true);
    const reserved = await reserve(f.request());
    const current = (await privateAppointment(reserved.token))!;
    const paymentId = numericId();
    const payment = mockPayment(paymentId, current.attempt!.id);
    const refund = { id: numericId(), payment_id: numericId(), amount: 180, status: 'approved', date_created: iso() };
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      if (!input.endsWith('/refunds')) return Response.json(payment);
      expect(JSON.parse(String(init?.body))).toEqual({});
      return Response.json(refund);
    }));
    await syncPayment(paymentId);
    const transaction = await db().paymentTransaction.findUniqueOrThrow({ where: { providerId: paymentId } });
    const key = randomUUID();
    await expect(refundPayment(transaction.id, 18000, key, 'test')).rejects.toThrow('conciliación');
    expect((await db().paymentRefund.findUnique({ where: { id: key } }))?.completedAt).toBeNull();
    refund.payment_id = paymentId;
    await refundPayment(transaction.id, 18000, key, 'test');
    expect(await privateAppointment(reserved.token)).toMatchObject({ paymentStatus: 'REFUNDED' });
  });

  it('rechecks a held slot when a payment races a schedule block', async () => {
    const f = await fixture(1, 60, true);
    const reserved = await reserve(f.request());
    const held = (await privateAppointment(reserved.token))!;
    const paymentId = numericId();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(mockPayment(paymentId, held.attempt!.id))));
    let entered!: () => void, release!: () => void;
    const locked = new Promise<void>(done => { entered = done; });
    const paused = new Promise<void>(done => { release = done; });
    const block = serialized(async tx => {
      await tx.blockedPeriod.create({ data: { barberId: held.barberId, startsAt: held.startsAt, endsAt: held.endsAt, kind: 'MANUAL' } });
      entered(); await paused;
    });
    await locked;
    const notification = syncPayment(paymentId, randomUUID());
    release();
    await Promise.all([block, notification]);
    expect(await privateAppointment(reserved.token)).toMatchObject({ status: 'EXPIRED', paymentStatus: 'PARTIALLY_PAID', causedAttention: true });
  });

  it('checks the actual service assignment before selecting a slot', async () => {
    const f = await fixture();
    const second = await fixture();
    await expect(serialized((tx, now) => assignSlot(tx, {
      day, minute: 600, duration: 60, serviceId: f.service.id, barberId: second.barbers[0].id,
    }, { now, minimum: 0, horizon: 30, mode: 'PUBLIC' }))).rejects.toThrow('ya no está disponible');
  });

  it('records a verified chargeback once and preserves the appointment state', async () => {
    const f = await fixture(1, 60, true);
    const reserved = await reserve(f.request());
    const { attempt } = (await privateAppointment(reserved.token))!;
    const id = numericId(), caseId = numericId(), event = randomUUID();
    let payment = mockPayment(id, attempt!.id);
    vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
      if (path.includes('chargebacks')) {
        expect((init?.headers as Record<string,string>)['X-Caller-Id']).toBe(merchant);
        return Response.json({ id: caseId, live_mode: false, payments: [{ id }] });
      }
      return Response.json(payment);
    }));
    await syncPayment(id);
    payment = mockPayment(id, attempt!.id, { status: 'charged_back', date_last_updated: iso(2000) });
    await syncChargeback(caseId, event);
    await syncChargeback(caseId, event);
    expect(await privateAppointment(reserved.token)).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'CHARGEBACK', causedAttention: true });
    expect(await db().paymentTransaction.count({ where: { providerId: id } })).toBe(1);
    vi.unstubAllGlobals();
  });
});

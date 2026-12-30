import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { addDays, atLocal, dayKey, daysInMonth, overlap, validDay } from '@/lib/dates';
import { customerWindow, ledger, paymentAmount, permittedBarbers, showDay, transitions, type Schedule } from '@/lib/rules';
import { bookingInput } from '@/lib/bookings';
import { checkoutLink, exactCents, verifyWebhook } from '@/lib/payment-security';
import { adminCredentialKey, bookingToken, createSession, fixedCompare, hmac, sha256, validToken, verifySession } from '@/lib/security';
import { bookingBody, mediaBody } from '@/lib/request-body';
import { hourInput } from '@/lib/schedule';
import { prepareImage } from '@/lib/media';
import { parseIntervals } from '@/lib/admin-schedules';

const day = '2026-12-07';
const now = atLocal(day, 480);
const monday = { weekday: 1, startMinute: 600, endMinute: 1080 };
const barber = 'member-a';
function schedule(): Schedule {
  return { business: [monday], barbers: [{ id: barber, hours: [monday] }], appointments: [], blocked: [], exceptions: [] };
}

describe('Monterrey calendar', () => {
  it('round-trips civil dates and handles month boundaries', () => {
    expect(atLocal(day, 600).toISOString()).toBe('2026-12-07T16:00:00.000Z');
    expect(dayKey(new Date('2026-12-07T05:59:59Z'))).toBe('2026-12-06');
    expect(dayKey(atLocal(day, 1440))).toBe(addDays(day, 1));
    expect(daysInMonth('2028-02')).toHaveLength(29);
    expect(validDay('2026-02-29')).toBe(false);
    expect(validDay('2028-02-29')).toBe(true);
  });
  it('requires consecutive eligible hours within business and barber schedules', () => {
    const data = schedule();
    data.barbers.push({ id: 'member-b', hours: [{ ...monday, startMinute: 660, endMinute: 780 }] });
    expect(permittedBarbers(data, day, 600, 120, now, now)).toEqual([barber]);
    expect(permittedBarbers(data, day, 660, 120, now, now)).toEqual([barber, 'member-b']);
    expect(permittedBarbers(data, day, 615, 60, now, now)).toEqual([]);
    expect(permittedBarbers(data, day, 1020, 120, now, now)).toEqual([]);
    data.business = [{ ...monday, endMinute: 660 }, { ...monday, startMinute: 720 }];
    expect(permittedBarbers(data, day, 600, 120, now, now)).toEqual([]);
  });
  it('accounts for breaks, exceptions and notice without conflating full and closed', () => {
    const data = schedule();
    data.blocked.push({ barberId: barber, startsAt: atLocal(day, 660), endsAt: atLocal(day, 720) });
    expect(showDay(data, day, 60, now, 150, 31).times).toEqual([720,780,840,900,960,1020]);
    data.exceptions.push({ date: day, barberId: null, intervals: [] });
    expect(showDay(data, day, 60, now, 0, 31).status).toBe('closed');
    data.exceptions.pop();
    data.appointments.push({ barberId: barber, startsAt: atLocal(day, 600), endsAt: atLocal(day, 1080), status: 'CONFIRMED', expiresAt: null });
    expect(showDay(data, day, 60, now, 0, 31).status).toBe('full');
    expect(showDay(data, addDays(day, -1), 60, now, 0, 31).status).toBe('past');
    expect(showDay(data, addDays(day, 32), 60, now, 0, 31).status).toBe('outside');
  });
  it('updates inherited hours while respecting individual exceptions and service duration', () => {
    const data = schedule();
    data.barbers.push({ id: 'inherited', hours: [], inheritBusinessHours: true });
    const rules = { startIntervalMinutes: 30, preparationMinutes: 15, cleanupMinutes: 15 };
    data.business = [{ ...monday, startMinute: 660, endMinute: 840 }];
    expect(permittedBarbers(data, day, 690, 90, now, now, rules)).toEqual([barber, 'inherited']);
    data.exceptions.push({ date: day, barberId: 'inherited', intervals: [{ startMinute: 720, endMinute: 840 }] });
    expect(permittedBarbers(data, day, 690, 90, now, now, rules)).toEqual([barber]);
    expect(permittedBarbers(data, day, 750, 90, now, now, rules)).toEqual([]);
    expect(permittedBarbers(data, day, 750, 60, now, now, rules)).toEqual([barber, 'inherited']);
  });
  it('ignores expired holds and allows adjoining half-open intervals', () => {
    const data = schedule();
    const hold = { barberId: barber, startsAt: atLocal(day, 600), endsAt: atLocal(day, 660), status: 'HELD' as const, expiresAt: new Date(now.getTime() + 60_000) };
    data.appointments.push(hold);
    expect(overlap(hold.startsAt, hold.endsAt, hold.endsAt, atLocal(day, 720))).toBe(false);
    expect(permittedBarbers(data, day, 600, 60, now, now)).toEqual([]);
    expect(permittedBarbers(data, day, 600, 60, hold.expiresAt, now)).toEqual([barber]);
  });
  it('rejects impossible administrative intervals', () => {
    expect(parseIntervals('10:00–14:00, 15:00-19:00')).toEqual([{ startMinute:600,endMinute:840 },{ startMinute:900,endMinute:1140 }]);
    expect(() => parseIntervals('10:00-9:00')).toThrow();
    expect(() => parseIntervals('10:00–14:00 extra')).toThrow();
  });
});

describe('booking and payment rules', () => {
  it('preserves integer cents and rounds percentages to cents', () => {
    expect(paymentAmount(32149, 'FULL', 0, 0)).toBe(32149);
    expect(paymentAmount(32149, 'PERCENT', 0, 25)).toBe(8037);
    expect(paymentAmount(32151, 'PERCENT', 0, 50)).toBe(16076);
    expect(paymentAmount(20000, 'FIXED', 25000, 0)).toBe(20000);
    expect(paymentAmount(32149, 'IN_SHOP', 0, 0)).toBe(0);
    expect(exactCents('421.9')).toBe(42190);
    expect(exactCents('421.019')).toBe(-1);
  });
  it('keeps pending money out of receipts and accounts for refunds and chargebacks', () => {
    expect(ledger([{ amountCents: 5000, refundedCents: 0, status: 'PENDING' }], 9000, true)).toMatchObject({ paid: 0, status: 'PENDING' });
    expect(ledger([{ amountCents: 5000, refundedCents: 0, status: 'CAPTURED' }], 9000, false)).toMatchObject({ paid: 5000, balance: 4000, status: 'PARTIALLY_PAID' });
    expect(ledger([{ amountCents: 9000, refundedCents: 4000, status: 'CAPTURED' }], 9000, false)).toMatchObject({ paid: 5000, status: 'PARTIALLY_REFUNDED' });
    expect(ledger([{ amountCents: 9000, refundedCents: 0, status: 'CHARGEBACK' }], 9000, false)).toMatchObject({ paid: 0, reversed: 9000, status: 'CHARGEBACK' });
  });
  it('enforces customer deadlines and terminal states', () => {
    expect(customerWindow(atLocal(day, 600), now, 120)).toBe(true);
    expect(customerWindow(atLocal(day, 600), now, 121)).toBe(false);
    expect(customerWindow(now, now, 0)).toBe(false);
    expect(transitions.HELD).toContain('EXPIRED');
    expect(transitions.EXPIRED).not.toContain('CONFIRMED');
    expect(transitions.CANCELLED).toHaveLength(0);
  });
  it('rejects invalid contacts and off-hour booking inputs', () => {
    const value = { key: 'd9c08c31-3e11-4b8c-8a08-04410f2118de', serviceId: 'd9c08c31-3e11-4b8c-8a08-04410f2118de',
      customerName: 'Una persona', phone: '81 1234 5678', day, minute: 600, method: 'shop' };
    expect(bookingInput.parse(value).phone).toBe('+528112345678');
    expect(bookingInput.safeParse({ ...value, phone: '1234' }).success).toBe(false);
    expect(bookingInput.safeParse({ ...value, minute: 610 }).success).toBe(false);
    expect(bookingInput.safeParse({ ...value, email: 'invalido' }).success).toBe(false);
  });
});

describe('security and media', () => {
  const secret = 'a-very-long-fixture-secret-for-unit-tests';
  it('binds sessions to literal credentials, rotation, expiry and a signature', () => {
    const expires = Date.now() + 60_000;
    const password = ' &á$EXAMPLE!# ';
    const key = adminCredentialKey(secret, 'owner', password);
    expect(fixedCompare(key, adminCredentialKey(secret, 'owner', password))).toBe(true);
    expect(fixedCompare(key, adminCredentialKey(secret, 'owner', password.trim()))).toBe(false);
    const session = createSession(secret, 'owner', key, expires);
    expect(verifySession(session, secret, 'owner', key)).toBe(true);
    expect(verifySession(session, secret, 'owner', adminCredentialKey(secret, 'owner', 'different password'))).toBe(false);
    expect(verifySession(session, secret, 'other', key)).toBe(false);
    expect(verifySession(session, secret, 'owner', key, expires)).toBe(false);
    expect(verifySession(`0${session.slice(1)}`, secret, 'owner', key)).toBe(false);
  });
  it('generates stable idempotent tokens with independent hashed storage', () => {
    const token = bookingToken(secret, 'this-key');
    expect(validToken(token)).toBe(true);
    expect(token).toBe(bookingToken(secret, 'this-key'));
    expect(token).not.toBe(bookingToken(secret, 'other-key'));
    expect(sha256(token)).not.toBe(token);
  });
  it('verifies Mercado Pago provider manifests with request ID and freshness', () => {
    const ts = '1796664000000';
    const signature = hmac(secret, `id:31;request-id:r-123;ts:${ts};`);
    const header = `ts=${ts},v1=${signature}`;
    expect(verifyWebhook(secret, header, 'r-123', '31', Number(ts))).toBe(true);
    expect(verifyWebhook(secret, header + '=extra', 'r-123', '31', Number(ts))).toBe(false);
    expect(verifyWebhook(secret, header + ',v1=' + signature, 'r-123', '31', Number(ts))).toBe(false);
    expect(verifyWebhook(secret, header, 'r-124', '31', Number(ts))).toBe(false);
    expect(verifyWebhook(secret, header, 'r-123', '32', Number(ts))).toBe(false);
    expect(verifyWebhook(secret, header, 'r-123', '31', Number(ts) + 50 * 3600_000)).toBe(false);
  });
  it('preserves color and strips metadata before serving WebP', async () => {
    const source = await sharp({ create: { width: 14, height: 20, channels: 3, background: '#aa1100' } }).jpeg().withMetadata().toBuffer();
    const result = await prepareImage(source);
    const image = await sharp(result.data).metadata();
    expect(image.format).toBe('webp');
    expect(image.exif).toBeUndefined();
    expect(image.width).toBe(14);
    const [red, green, blue] = await sharp(result.data).raw().toBuffer();
    expect(red - Math.max(green, blue)).toBeGreaterThan(100);
    await expect(prepareImage(Buffer.from('<svg/>'))).rejects.toThrow('JPEG, PNG o WebP');
    await expect(prepareImage(Buffer.from([0xff, 0xd8, 0xff, 0, 0]))).rejects.toThrow('leer');
  });
});

describe('HTTP and slot input validation', () => {
  it('accepts the documented production checkout hostname and separates test links', () => {
    const prod = 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=123';
    const test = 'https://sandbox.mercadopago.com/mla/checkout/pay?pref_id=123';
    expect(checkoutLink(prod, 'production')).toBe(prod);
    expect(checkoutLink(test, 'sandbox')).toBe(test);
    expect(checkoutLink(prod, 'sandbox')).toBeNull();
    expect(checkoutLink(test, 'production')).toBeNull();
    expect(checkoutLink('https://www.example.com/checkout/pay', 'production')).toBeNull();
  });

  it('distinguishes midnight from a missing or malformed start time', () => {
    expect(hourInput.parse('0')).toBe(0);
    expect(hourInput.parse(0)).toBe(0);
    for (const value of [null, '', false, '  ', '61', '0x0']) expect(hourInput.safeParse(value).success).toBe(false);
  });

  it('returns actionable client errors for malformed JSON and oversized bodies', async () => {
    const request = (body: string, type = 'application/json') => new Request('http://localhost', {
      method: 'POST', headers: { 'Content-Type': type }, body,
    });
    await expect(bookingBody(request('{"service":"fixture"}'))).resolves.toEqual({ service: 'fixture' });
    await expect(bookingBody(request('{'))).rejects.toMatchObject({ status: 400 });
    await expect(bookingBody(request('a'.repeat(8_300)))).rejects.toMatchObject({ status: 413 });
    await expect(bookingBody(request('{}', 'text/plain'))).rejects.toMatchObject({ status: 415 });
  });

  it('accepts a bounded multipart upload and rejects a bad boundary', async () => {
    const data = new FormData();
    data.set('alt', 'Foto de prueba');
    data.set('image', new File(['sample'], 'sample.png', { type: 'image/png' }));
    const request = new Request('http://localhost', { method: 'POST', body: data });
    expect((await mediaBody(request)).get('alt')).toBe('Foto de prueba');
    await expect(mediaBody(new Request('http://localhost', {
      method: 'POST', headers: { 'Content-Type': 'multipart/form-data; boundary=test' }, body: 'bad',
    }))).rejects.toMatchObject({ status: 400 });
  });
});

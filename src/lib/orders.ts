import { MercadoPagoConfig, Order } from 'mercadopago';
import { z } from 'zod';
import type { CardOrder, PaymentTransaction } from '@/generated/prisma/client';
import { db, serialized, type Db } from './db';
import { orderConfig, paymentAvailable, paymentConfig } from './config';
import { effectiveStatus, privateAppointment, audit } from './bookings';
import { operationalSettings } from './settings';
import { canHonorHold } from './schedule';
import { exactCents, proLink } from './payment-security';
import { updatePaymentSummary } from './payments';
import { enqueue } from './outbox';
import { Problem } from './problem';
import { HOUR, MINUTE } from './dates';

export const orderId = z.string().regex(/^ORD[A-Z0-9]{10,48}$/);
export const cardInput = z.strictObject({
  generation: z.number().int().min(0).max(4),
  token: z.string().regex(/^(?!\d+$)[a-zA-Z0-9_-]{20,200}$/),
  method: z.string().regex(/^[a-z0-9_]{2,32}$/),
  type: z.enum(['credit_card', 'debit_card']),
  email: z.email().max(150),
});
type Card = z.infer<typeof cardInput>;
const decimal = (cents: number) => (cents / 100).toFixed(2);
const unavailable = () => new Problem('No pudimos verificar el pago. Consulta su estado antes de volver a intentar.', 503);
function provider() {
  const config = paymentConfig();
  if (!config) throw unavailable();
  const sdk = new Order(new MercadoPagoConfig({ accessToken: config.token, options: { timeout: 6000, maxRetries: 0 } }));
  return { config, sdk };
}

export async function checkMerchant() {
  const { config } = provider();
  const response = await fetch('https://api.mercadopago.com/users/me', { cache: 'no-store', redirect: 'error',
    headers: { Authorization: 'Bearer ' + config.token }, signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw unavailable();
  const user = z.object({ id: z.union([z.string(), z.number().int()]), site_id: z.string(), tags: z.array(z.string()) }).parse(await response.json());
  if (String(user.id) !== config.merchantId || user.site_id !== 'MLM' || user.tags.includes('test_user') !== (config.mode === 'sandbox')) {
    throw new Problem('La cuenta de cobro no corresponde al entorno configurado.', 503);
  }
}

const reversal = z.object({
  id: z.string().regex(/^REF[A-Z0-9]+$/), status: z.string(), amount: z.string().min(1),
  transaction_id: z.string().optional(), created_date: z.iso.datetime({ offset: true }).optional(),
});
const snapshot = z.object({
  processing_mode: z.string().optional(), checkout_url: z.string().nullish(),
  id: orderId, type: z.string(), external_reference: z.string(), user_id: z.union([z.string(), z.number().int()]).transform(String),
  total_amount: z.string(), total_paid_amount: z.string().nullish(), currency: z.string().optional(), currency_id: z.string().optional(),
  country_code: z.string().optional(), live_mode: z.boolean().optional(), status: z.string(), status_detail: z.string().optional(),
  created_date: z.iso.datetime({ offset: true }), last_updated_date: z.iso.datetime({ offset: true }),
  transactions: z.object({
    payments: z.array(z.object({
      id: z.string().regex(/^PAY[A-Z0-9]{8,48}$/), amount: z.string(), paid_amount: z.string().nullish(),
      status: z.string(), status_detail: z.string().optional(),
      reference: z.object({ id: z.union([z.string(), z.number().int()]).transform(String) }).nullish(),
      payment_method: z.object({ type: z.string(), transaction_security: z.object({ url: z.string().nullish() }).nullish() }),
    })).default([]),
    refunds: z.array(reversal).nullish(),
  }).nullish().transform(value => value ?? { payments: [], refunds: [] }),
});
type Snapshot = z.infer<typeof snapshot>;
const challengeUrl = (value?: string | null) => {
  const url = URL.parse(value ?? '');
  return url && ['https://www.mercadopago.com', 'https://www.mercadopago.com.mx'].includes(url.origin) &&
    !url.username && !url.password && url.pathname.startsWith('/auth/') ? url.href : undefined;
};

async function review(tx: Db, id: string, row?: { id: string; attempt: { appointmentId: string } } | null) {
  await tx.webhookEvent.upsert({ where: { id: 'review:' + id }, update: { outcome: 'VERIFY_DETAILS' },
    create: { id: 'review:' + id, providerId: id, topic: 'order', outcome: 'VERIFY_DETAILS' } });
  if (row) {
    await tx.cardOrder.update({ where: { id: row.id }, data: { state: 'REVIEW', nextRun: new Date(Date.now() + HOUR) } });
    const a = await tx.appointment.update({ where: { id: row.attempt.appointmentId }, data: { causedAttention: true } });
    await enqueue(tx, a, 'review', new Date());
  }
}

async function applyRefunds(tx: Db, line: PaymentTransaction, data: Snapshot) {
  let total = 0;
  for (const item of data.transactions.refunds ?? []) {
    if (!['processed','approved'].includes(item.status)) continue;
    const amount = exactCents(item.amount);
    if (amount <= 0 || (item.transaction_id && item.transaction_id !== line.providerId)) throw unavailable();
    const providerId = 'mp:' + item.id;
    const existing = await tx.paymentRefund.findUnique({ where: { providerId } });
    if (existing && (existing.transactionId !== line.id || existing.amountCents !== amount)) throw unavailable();
    const request = existing ?? await tx.paymentRefund.findFirst({
      where: { transactionId: line.id, amountCents: amount, completedAt: null, providerId: null, baselineCents: line.refundedCents },
    });
    const completedAt = new Date(item.created_date ?? data.last_updated_date);
    if (!request) await tx.paymentRefund.create({ data: { transactionId: line.id, providerId, amountCents: amount, completedAt } });
    else if (!request.completedAt) await tx.paymentRefund.update({ where: { id: request.id }, data: { providerId, completedAt } });
    total += amount;
  }
  if (total > line.amountCents) throw unavailable();
  if (data.status === 'refunded' || data.status_detail === 'refunded') total = line.amountCents;
  if (total <= line.refundedCents) return;
  await tx.paymentTransaction.update({ where: { id: line.id }, data: { refundedCents: total } });
  await audit(tx, 'mercadopago', 'payment.refund.complete', line.appointmentId);
  return line.id + '-' + total;
}

export async function syncOrder(id: string, expected?: string) {
  orderId.parse(id);
  const { sdk, config } = provider();
  await checkMerchant();
  const parsed = snapshot.safeParse(await sdk.get({ id }));
  // The single-order endpoint may omit currency. Search by the same reference for explicit currency evidence.
  const data = parsed.data;
  let currency = data?.currency ?? data?.currency_id;
  if (data && !currency && z.uuid().safeParse(data.external_reference).success) {
    const listing = await search(data.external_reference, new Date(data.created_date));
    currency = listing.find(item => item.id === id)?.currency;
  }
  return serialized(async (tx, now) => {
    const row = await tx.cardOrder.findFirst({ where: { OR: [{ providerId: id },
      { id: expected ?? data?.external_reference ?? '' }] }, include: { attempt: true, transaction: true } });
    const pro = row?.attempt.flow === 'pro_orders';
    const payments = data?.transactions.payments ?? [];
    const p = payments[0];
    const old = row?.transaction;
    if (data && old?.providerUpdatedAt && old.providerUpdatedAt > new Date(data.last_updated_date)) {
      return { state: row!.state };
    }
    if (!row || !data || data.id !== id || data.type !== 'online' || data.external_reference !== row.id ||
        (expected && expected !== row.id) || (row.providerId && row.providerId !== id) ||
        data.user_id !== config.merchantId || (data.live_mode !== undefined && data.live_mode !== (config.mode === 'production')) ||
        (data.country_code && data.country_code !== 'MEX') || currency !== 'MXN' || (data.currency_id && data.currency_id !== 'MXN') ||
        (pro && (data.processing_mode !== 'manual' || row.method !== 'checkout_pro')) ||
        (!pro && (row.attempt.flow !== 'orders' || data.processing_mode === 'manual')) ||
        exactCents(data.total_amount) !== row.attempt.amountCents) {
      await review(tx, id, row);
      return { state: 'REVIEW' };
    }
    const updated = new Date(data.last_updated_date);
    if (pro && old && !payments.length) return { state: row.state };
    const rejected = ['failed', 'cancelled', 'canceled', 'expired'].includes(data.status);
    if (pro && !payments.length && !old && ['created', 'processing', 'action_required', 'expired', 'cancelled', 'canceled', 'failed'].includes(data.status)) {
      const url = proLink(data.checkout_url ?? row.checkoutUrl, id);
      const state = rejected ? 'REJECTED' : data.status === 'created' && url ? 'READY' : 'PENDING';
      if (row.state === 'REJECTED' || (row.state === 'PENDING' && state === 'READY')) return { state: row.state };
      await tx.cardOrder.update({ where: { id: row.id }, data: { providerId: id, state, checkoutUrl: url, nextRun: new Date(+now + MINUTE) } });
      return { state };
    }
    if (payments.length !== 1 || !p || exactCents(p.amount) !== row.attempt.amountCents ||
        (pro ? !['credit_card','debit_card','prepaid_card','account_money','wallet','digital_currency'].includes(p.payment_method.type)
          : p.payment_method.type !== row.method) || (old && old.providerId !== p.id)) {
      await review(tx, id, row);
      return { state: 'REVIEW' };
    }
    const detail = p.status_detail ?? data.status_detail;
    const chargeback = [p.status, data.status, detail, data.status_detail].includes('charged_back');
    const disputed = [p.status, data.status, detail, data.status_detail].includes('in_mediation');
    if (disputed && !chargeback) {
      if (old) await tx.paymentTransaction.update({ where: { id: old.id }, data: { disputed: true, providerUpdatedAt: updated } });
      await review(tx, id, row);
      return { state: 'REVIEW' };
    }
    const refund = [p.status, data.status, detail, data.status_detail].some(s => s === 'refunded' || s === 'partially_refunded');
    const approved = (!pro || (data.status_detail === 'accredited' && p.status_detail === 'accredited')) && data.status === 'processed' && p.status === 'processed' && detail === 'accredited' &&
      (!data.status_detail || data.status_detail === 'accredited' || refund);
    if (pro && rejected && !['failed', 'canceled', 'cancelled', 'expired'].includes(p.status)) {
      await review(tx, id, row);
      return { state: 'REVIEW' };
    }
    const status = chargeback ? 'CHARGEBACK' : approved || refund ? 'CAPTURED' : rejected ? 'FAILED' : 'PENDING';
    if (old?.status === 'CHARGEBACK' && !chargeback ||
        old?.status === 'CAPTURED' && ['FAILED','PENDING'].includes(status) ||
        old?.status === 'FAILED' && status === 'PENDING') return { state: row.state };
    if ((approved && !refund && (exactCents(data.total_paid_amount ?? '') !== row.attempt.amountCents ||
        (pro && p.paid_amount == null) || (p.paid_amount != null && exactCents(p.paid_amount) !== row.attempt.amountCents))) ||
        (refund && !data.transactions.refunds?.some(r => ['processed','approved'].includes(r.status)) && !old?.refundedCents)) {
      await review(tx, id, row);
      return { state: 'REVIEW' };
    }
    const values = { status, providerPaymentId: p.reference?.id, providerUpdatedAt: updated, occurredAt: old?.status === 'CAPTURED' ? old.occurredAt : updated } as const;
    const line = old ? await tx.paymentTransaction.update({ where: { id: old.id }, data: values }) :
      await tx.paymentTransaction.create({ data: { ...values, provider: 'MERCADO_PAGO', providerId: p.id,
        appointmentId: row.attempt.appointmentId, amountCents: row.attempt.amountCents } });
    const refundEvent = await applyRefunds(tx, line, data);
    const pendingRefund = await tx.paymentRefund.findFirst({ where: { transactionId: line.id, completedAt: null } });
    const state = status === 'FAILED' ? 'REJECTED' : status;
    const newlyDisputed = chargeback && old?.status !== 'CHARGEBACK';
    await tx.cardOrder.update({ where: { id: row.id }, data: { state, providerId: id, transactionId: line.id,
      nextRun: new Date(+now + (status === 'PENDING' || pendingRefund ? MINUTE : 24 * HOUR)) } });
    if (!old || old.status !== status) await audit(tx, 'mercadopago', 'order.' + state.toLowerCase(), line.appointmentId);
    await updatePaymentSummary(tx, line.appointmentId, now, {
      approved: approved && !refund && !chargeback && !line.refundedCents, dispute: newlyDisputed || detail === 'in_mediation',
      receipt: approved && !refund && old?.status !== 'CAPTURED' ? line.id : undefined, refund: refundEvent,
    });
    await tx.webhookEvent.updateMany({ where: { providerId: id, outcome: 'VERIFY_DETAILS' }, data: { outcome: 'APPLIED' } });
    return { state, challenge: status === 'PENDING' && detail === 'pending_challenge'
      ? challengeUrl(p.payment_method.transaction_security?.url) : undefined };
  });
}

async function search(reference: string, created: Date) {
  const result = await provider().sdk.search({ options: {
    external_reference: reference, type: 'online', begin_date: new Date(+created - HOUR).toISOString(),
    end_date: new Date(Math.min(Date.now(), +created + 24 * HOUR)).toISOString(), page_size: 20,
  } });
  return z.array(z.object({ id: orderId, external_reference: z.literal(reference), currency: z.string().optional() })).parse(result.data);
}

export async function reconcileOrder(row: CardOrder) {
  if (row.providerId) return syncOrder(row.providerId, row.id);
  const found = await search(row.id, row.createdAt);
  if (!found.length) {
    if (Date.now() - +row.createdAt > 2 * MINUTE) {
      await serialized(async (tx, now) => {
        const current = await tx.cardOrder.findUniqueOrThrow({ where: { id: row.id }, include: { attempt: true } });
        if (current.providerId) return;
        const a = await tx.appointment.update({ where: { id: current.attempt.appointmentId }, data: { causedAttention: true } });
        await enqueue(tx, a, 'review', now);
        await tx.cardOrder.update({ where: { id: row.id }, data: { state: 'REVIEW', nextRun: new Date(+now + 10 * MINUTE) } });
      });
    }
    return { state: 'SUBMITTED' };
  }
  const result = await syncOrder(found[0].id, row.id);
  for (const extra of found.slice(1)) await syncOrder(extra.id, row.id);
  return result;
}

export async function reconcileOrders(attemptId: string) {
  for (const row of await db().cardOrder.findMany({ where: { attemptId } })) await reconcileOrder(row);
  await db().paymentAttempt.update({ where: { id: attemptId }, data: { reconciledAt: new Date() } });
}

export async function reconcileDueOrders(now: Date) {
  if (!paymentConfig()) return { checked: 0, failed: 0 };
  const due = await db().cardOrder.findMany({ where: { nextRun: { lte: now }, OR: [
    { state: { in: ['SUBMITTED','PENDING','READY','REVIEW'] } },
    { transaction: { refunds: { some: { completedAt: null } } } },
    { state: 'CAPTURED', createdAt: { gt: new Date(+now - 90 * 24 * HOUR) } },
  ] }, orderBy: { nextRun: 'asc' }, take: 5 });
  const results = await Promise.allSettled(due.map(async row => {
    const claim = await db().cardOrder.updateMany({ where: { id: row.id, nextRun: row.nextRun },
      data: { nextRun: new Date(+now + 3 * MINUTE) } });
    if (claim.count) await reconcileOrder(row);
    return claim.count;
  }));
  return { checked: results.filter(r => r.status === 'fulfilled' && r.value).length,
    failed: results.filter(r => r.status === 'rejected').length };
}

export async function submitCard(token: string, input: Card) {
  // Historical adapter retained for sandbox regression coverage only. No public endpoint submits card tokens.
  if (orderConfig()?.mode !== 'sandbox' || !paymentAvailable()) throw unavailable();
  const { sdk } = provider();
  const owner = await privateAppointment(token);
  if (!owner || owner.attempt?.flow !== 'orders' || effectiveStatus(owner, new Date()) !== 'HELD') throw new Problem('Apartado no disponible.', 409);
  await checkMerchant();
  const claim = await serialized(async (tx, now) => {
    const a = await privateAppointment(token, tx);
    if (!a?.attempt || a.attempt.flow !== 'orders' || !a.expiresAt || a.expiresAt <= now || a.status !== 'HELD' ||
        a.causedAttention || a.requiredCents !== a.attempt.amountCents || !(await operationalSettings(tx)).onlineEnabled ||
        !await canHonorHold(tx, a, now)) throw new Problem('El apartado ya no admite pagos. Actualiza la página.', 409);
    const previous = a.attempt.orders;
    if (previous.length !== input.generation || previous.some(r => r.state !== 'REJECTED')) {
      throw new Problem('Ya hay un intento de pago. Actualiza el estado antes de continuar.', 409);
    }
    if (a.expiresAt.getTime() <= Date.now()) throw new Problem('El apartado ya venció.', 409);
    const row = await tx.cardOrder.create({ data: { generation: input.generation, attemptId: a.attempt.id,
      method: input.type, nextRun: new Date(+now + MINUTE) } });
    await audit(tx, 'customer', 'order.submit', a.id);
    return { id: row.id, total: decimal(a.requiredCents) };
  });

  // No card token is persisted. Network retries within this submission use the same key and payload.
  try {
    const response = await sdk.create({
      requestOptions: { idempotencyKey: claim.id, maxRetries: 1 },
      body: {
        type: 'online', processing_mode: 'automatic', capture_mode: 'automatic_async',
        external_reference: claim.id, total_amount: claim.total, currency: 'MXN', payer: { email: input.email },
        config: { online: { transaction_security: { validation: 'on_fraud_risk', liability_shift: 'required' } } },
        transactions: { payments: [{ amount: claim.total, payment_method: {
          id: input.method, type: input.type, token: input.token, installments: 1,
        } }] },
      },
    });
    const id = orderId.parse(response.id);
    await db().cardOrder.updateMany({ where: { id: claim.id, providerId: null }, data: { providerId: id } });
    return await syncOrder(id, claim.id);
  } catch {
    // Includes an indeterminate write or commit failure. Never create a replacement order on timeout.
    return { state: 'SUBMITTED' };
  }
}

export async function refundOrder(row: CardOrder, line: PaymentTransaction, cents: number, key: string) {
  if (!row.providerId || row.state !== 'CAPTURED' || row.transactionId !== line.id) throw unavailable();
  await checkMerchant();
  await db().cardOrder.update({ where: { id: row.id }, data: { nextRun: new Date(Date.now() + MINUTE) } });
  const result = await provider().sdk.refund({ id: row.providerId, requestOptions: { idempotencyKey: key },
    body: cents === line.amountCents ? undefined : { transactions: [{ id: line.providerId, amount: decimal(cents) }] } });
  if (result.id !== row.providerId) throw unavailable();
  // Some GET snapshots lag the authenticated refund response or omit its details.
  const responseItems = z.array(reversal).safeParse(result.transactions?.refunds);
  const matching = responseItems.data?.filter(item => item.transaction_id === line.providerId &&
    ['processed','approved'].includes(item.status) && exactCents(item.amount) === cents);
  if (matching?.length === 1) {
    const refund = matching[0];
    await serialized(async (tx, now) => {
      const current = await tx.paymentTransaction.findUniqueOrThrow({ where: { id: line.id } });
      const request = await tx.paymentRefund.findUniqueOrThrow({ where: { id: key } });
      if (request.completedAt || current.status !== 'CAPTURED' || current.refundedCents !== request.baselineCents) return;
      const providerId = 'mp:' + refund.id;
      if (await tx.paymentRefund.findUnique({ where: { providerId } })) return;
      await tx.paymentRefund.update({ where: { id: key }, data: { providerId, completedAt: now } });
      await tx.paymentTransaction.update({ where: { id: line.id }, data: { refundedCents: { increment: cents } } });
      await updatePaymentSummary(tx, line.appointmentId, now, { refund: key });
      await audit(tx, 'mercadopago', 'payment.refund.complete', line.appointmentId);
    });
  }
  await db().cardOrder.update({ where: { id: row.id }, data: { nextRun: new Date() } });
  await syncOrder(row.providerId, row.id);
  const saved = await db().paymentRefund.findUniqueOrThrow({ where: { id: key } });
  if (!saved.completedAt) throw new Problem('Reembolso por verificar. Consulta el estado en Mercado Pago antes de reintentar.', 409);
}

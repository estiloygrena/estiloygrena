import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { paymentConfig } from './config';
import { appUrl } from './app-url';
import { db, serialized, type Db } from './db';
import { audit, effectiveStatus, privateAppointment } from './bookings';
import { ledger } from './rules';
import { canHonorHold, expireHolds } from './schedule';
import { checkoutLink, exactCents } from './payment-security';
import { Problem } from './problem';
import { sha256 } from './security';
import { demoMode, requireDemoDatabase } from './demo-config';

function provider() {
  try {
    const config = paymentConfig();
    if (config) return config;
  } catch { /* The owner can check the provider configuration in the deployment. */ }
  throw new Problem('El pago en línea no está disponible en este momento.', 503);
}

async function api(path: string, body?: unknown, options?: { key?: string; includeCaller?: boolean }) {
  const config = provider();
  const res = await fetch(`https://api.mercadopago.com${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json',
      ...(options?.key ? { 'X-Idempotency-Key': options.key } : {}),
      ...(options?.includeCaller ? { 'X-Caller-Id': config.merchantId } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8_000),
    cache: 'no-store',
    redirect: 'error',
  });
  if (!res.ok) throw new Problem('Mercado Pago no respondió correctamente. Intenta de nuevo.', 502);
  return res.json() as Promise<unknown>;
}

const preferenceResponse = z.object({ id: z.string().min(1), init_point: z.url(), sandbox_init_point: z.url().optional() });
const demoPreference = (id: string) => `demo:${id}`;
const demoCheckout = (id: string) => appUrl(`/pago/demo/${id}`);

export async function checkout(token: string) {
  const config = demoMode() ? null : provider();
  const owner = randomUUID();
  const claim = await serialized(async (tx, now) => {
    const current = await privateAppointment(token, tx);
    if (!current?.attempt || !current.expiresAt || effectiveStatus(current, now) !== 'HELD') {
      throw new Problem('El apartado ya no está disponible.', 409);
    }
    if (!await canHonorHold(tx, current, now)) {
      await tx.appointment.update({ where: { id: current.id }, data: { status: 'EXPIRED', paymentStatus: 'UNPAID' } });
      return null;
    }
    if (current.attempt.checkoutUrl) {
      const url = config ? checkoutLink(current.attempt.checkoutUrl, config.mode)
        : current.attempt.preferenceId === demoPreference(current.attempt.id) ? demoCheckout(current.attempt.id) : null;
      if (!url) throw new Problem('El enlace de pago ya no está disponible. Contacta a la barbería.', 502);
      return { current, url, now };
    }
    if (current.attempt.leaseUntil && current.attempt.leaseUntil > now) throw new Problem('El pago se está preparando. Intenta de nuevo en unos segundos.', 409);
    await tx.paymentAttempt.update({ where: { id: current.attempt.id }, data: { leaseOwner: owner, leaseUntil: new Date(now.getTime() + 20_000) } });
    return { current, url: null, now };
  });
  if (!claim) throw new Problem('La barbería actualizó sus horarios. El apartado ya no está disponible.', 409);
  const attemptId = claim.current.attempt!.id;
  if (claim.url) return { url: claim.url, attemptId };
  const returnUrl = appUrl(`/pago/resultado?referencia=${attemptId}`);
  try {
    const data = config ? preferenceResponse.parse(await api('/checkout/preferences', {
      items: [{ id: claim.current.serviceId, title: claim.current.serviceName, quantity: 1, currency_id: 'MXN', unit_price: claim.current.requiredCents / 100 }],
      external_reference: attemptId,
      back_urls: { success: returnUrl, pending: returnUrl, failure: returnUrl },
      ...(returnUrl.startsWith('https://') ? {
        auto_return: 'approved',
        notification_url: appUrl('/api/mercado-pago/webhook?source_news=webhooks'),
      } : {}),
      ...(claim.current.email ? { payer: { email: claim.current.email } } : {}),
      expires: true, expiration_date_from: claim.now.toISOString(), expiration_date_to: claim.current.expiresAt!.toISOString(),
      binary_mode: true, payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'bank_transfer' }, { id: 'atm' }] },
    })) : { id: demoPreference(attemptId), init_point: demoCheckout(attemptId) };
    const url = config ? checkoutLink(config.mode === 'sandbox' ? data.sandbox_init_point : data.init_point, config.mode) : data.init_point;
    if (!url) {
      throw new Problem('Mercado Pago devolvió un enlace no válido.', 502);
    }
    const ready = await serialized(async (tx, now) => {
      const current = await privateAppointment(token, tx);
      if (!current?.attempt || current.attempt.leaseOwner !== owner || effectiveStatus(current, now) !== 'HELD') {
        throw new Problem('El apartado ya no está disponible.', 409);
      }
      if (!await canHonorHold(tx, current, now)) {
        await tx.appointment.update({ where: { id: current.id }, data: { status: 'EXPIRED', paymentStatus: 'UNPAID' } });
        return null;
      }
      await tx.paymentAttempt.update({ where: { id: attemptId }, data: { preferenceId: data.id, checkoutUrl: url, leaseOwner: null, leaseUntil: null } });
      return { url, attemptId };
    });
    if (!ready) throw new Problem('La barbería actualizó sus horarios. El apartado ya no está disponible.', 409);
    return ready;
  } catch (error) {
    await db().paymentAttempt.updateMany({ where: { id: attemptId, leaseOwner: owner }, data: { leaseOwner: null, leaseUntil: null } });
    throw error;
  }
}

const providerId = z.union([z.string().regex(/^\d{1,25}$/), z.number().int().safe().nonnegative()]).transform(String);
const providerRefund = z.object({
  id: providerId, amount: z.union([z.number(), z.string()]), status: z.string().optional(),
  date_created: z.iso.datetime({ offset: true }).optional(),
});
const createdRefund = providerRefund.extend({ payment_id: providerId, status: z.literal('approved') });
const providerPayment = z.object({
  id: providerId, status: z.string(), currency_id: z.string(), collector_id: providerId,
  external_reference: z.string().nullish(), transaction_amount: z.union([z.number(), z.string()]),
  transaction_amount_refunded: z.union([z.number(), z.string()]).nullish(),
  live_mode: z.boolean(),
  date_created: z.iso.datetime({ offset: true }), date_approved: z.iso.datetime({ offset: true }).nullish(),
  date_last_updated: z.iso.datetime({ offset: true }),
  refunds: z.array(providerRefund).nullish(),
});

async function updatePaymentSummary(tx: Db, appointmentId: string, now: Date, options: { approved?: boolean; dispute?: boolean } = {}) {
  const current = await tx.appointment.findUniqueOrThrow({ where: { id: appointmentId }, include: { transactions: true } });
  const status = effectiveStatus(current, now);
  const totals = ledger(current.transactions, current.priceCents, status === 'HELD');
  const fundedHold = options.approved && status === 'HELD' && totals.paid >= current.requiredCents && current.requiredCents > 0;
  const nextStatus = fundedHold ? await canHonorHold(tx, current, now) ? 'CONFIRMED' : 'EXPIRED' : status;
  const onlineCaptures = current.transactions.filter(p => p.provider === 'MERCADO_PAGO' && p.status === 'CAPTURED' && p.amountCents > p.refundedCents);
  const needsReview = Boolean(options.dispute) || totals.paid > current.priceCents || onlineCaptures.length > 1 || totals.reversed > 0 ||
    (totals.paid > 0 && (nextStatus === 'EXPIRED' || nextStatus === 'CANCELLED')) ||
    (nextStatus === 'CONFIRMED' && totals.paid < current.requiredCents);
  await tx.appointment.update({ where: { id: current.id }, data: {
    status: nextStatus, paymentStatus: totals.status, causedAttention: needsReview || current.causedAttention,
  } });
  return totals;
}

export async function demoPaymentAppointment(token: string, id: string, tx?: Db) {
  if (!demoMode() || !process.env.DATABASE_URL) return null;
  const current = await privateAppointment(token, tx);
  return current?.attempt?.id === id && current.attempt.preferenceId === demoPreference(id) ? current : null;
}

export async function settleDemoPayment(token: string, id: string, result: 'approved' | 'pending' | 'rejected' | 'expired') {
  requireDemoDatabase(process.env.DATABASE_URL);
  await serialized(async (tx, now) => {
    const current = await demoPaymentAppointment(token, id, tx);
    if (!current) throw new Problem('No encontramos el apartado de prueba.', 404);
    await expireHolds(tx, now);
    if (effectiveStatus(current, now) !== 'HELD') return;
    const providerId = demoPreference(id);
    if (result === 'expired') {
      await tx.paymentTransaction.updateMany({ where: { providerId, provider: 'DEMO', status: 'PENDING' }, data: { status: 'FAILED' } });
      await tx.appointment.update({ where: { id: current.id }, data: { status: 'EXPIRED', paymentStatus: 'UNPAID' } });
      return;
    }
    const status = result === 'approved' ? 'CAPTURED' : result === 'pending' ? 'PENDING' : 'FAILED';
    await tx.paymentTransaction.upsert({ where: { providerId }, update: { status, providerUpdatedAt: now }, create: {
      appointmentId: current.id, provider: 'DEMO', providerId, status, amountCents: current.requiredCents,
      providerUpdatedAt: now, occurredAt: now,
    } });
    await updatePaymentSummary(tx, current.id, now, { approved: result === 'approved' });
  });
}

export async function syncPayment(paymentId: string, eventId?: string, dispute = false) {
  const config = provider();
  providerId.parse(paymentId);
  if (eventId && await db().webhookEvent.findUnique({ where: { id: eventId } })) return;
  const data = providerPayment.parse(await api(`/v1/payments/${paymentId}`));
  return serialized(async (tx, now) => {
    if (eventId && await tx.webhookEvent.findUnique({ where: { id: eventId } })) return;
    const attempt = data.external_reference && z.uuid().safeParse(data.external_reference).success
      ? await tx.paymentAttempt.findUnique({ where: { id: data.external_reference } }) : null;
    const amountCents = exactCents(data.transaction_amount);
    const providerRefunded = exactCents(data.transaction_amount_refunded ?? (data.status === 'refunded' ? data.transaction_amount : 0));
    const finish = (outcome: string, id = eventId) => id && tx.webhookEvent.upsert({
      where: { id }, update: { outcome }, create: { id, providerId: paymentId, outcome },
    });
    if (!attempt || data.id !== paymentId || data.collector_id !== config.merchantId || data.currency_id !== 'MXN' ||
        data.live_mode !== (config.mode === 'production') || amountCents !== attempt.amountCents ||
        providerRefunded < 0 || providerRefunded > amountCents) {
      await finish('VERIFY_DETAILS', eventId ?? `review:${paymentId}`);
      if (attempt) await tx.appointment.update({ where: { id: attempt.appointmentId }, data: { causedAttention: true } });
      return;
    }
    const existing = await tx.paymentTransaction.findUnique({ where: { providerId: paymentId } });
    const updated = new Date(data.date_last_updated);
    const status = data.status === 'charged_back' ? 'CHARGEBACK'
      : ['approved', 'refunded', 'in_mediation'].includes(data.status) ? 'CAPTURED'
      : ['pending', 'authorized', 'in_process'].includes(data.status) ? 'PENDING' : 'FAILED';
    if (existing?.appointmentId && existing.appointmentId !== attempt.appointmentId) {
      await finish('VERIFY_DETAILS', eventId ?? `review:${paymentId}`);
      return;
    }
    if (existing && (existing.providerUpdatedAt! > updated || existing.providerUpdatedAt?.getTime() === updated.getTime() &&
        ((existing.status === 'CAPTURED' && status !== 'CHARGEBACK' && status !== 'CAPTURED') ||
          (existing.status === 'CHARGEBACK' && status !== 'CHARGEBACK')))) {
      await finish('STALE');
      return;
    }
    if (existing && ['CAPTURED', 'CHARGEBACK'].includes(existing.status) && ['PENDING', 'FAILED'].includes(status)) {
      await finish('VERIFY_DETAILS', eventId ?? `review:${paymentId}`);
      await tx.appointment.update({ where: { id: attempt.appointmentId }, data: { causedAttention: true } });
      return;
    }
    const refundedCents = Math.max(providerRefunded, existing?.refundedCents ?? 0);
    await expireHolds(tx, now);
    const transaction = await tx.paymentTransaction.upsert({
      where: { providerId: paymentId },
      create: { providerId: paymentId, appointmentId: attempt.appointmentId, provider: 'MERCADO_PAGO',
        status, amountCents, refundedCents, providerUpdatedAt: updated, occurredAt: new Date(data.date_approved ?? data.date_created) },
      update: { status, refundedCents, providerUpdatedAt: updated, occurredAt: new Date(data.date_approved ?? data.date_created) },
    });
    for (const refund of data.refunds ?? []) {
      const cents = exactCents(refund.amount);
      if (cents <= 0 || cents > amountCents || (refund.status && refund.status !== 'approved')) continue;
      const key = `mp:${refund.id}`;
      await tx.paymentRefund.upsert({ where: { providerId: key }, update: {}, create: {
        transactionId: transaction.id, providerId: key, amountCents: cents, completedAt: new Date(refund.date_created ?? data.date_last_updated),
      } });
    }
    await updateRefundBalance(tx, transaction.id);
    await updatePaymentSummary(tx, attempt.appointmentId, now, {
      approved: data.status === 'approved' && !dispute, dispute: dispute || data.status === 'in_mediation',
    });
    await tx.webhookEvent.updateMany({ where: { providerId: paymentId, outcome: 'VERIFY_DETAILS' }, data: { outcome: 'APPLIED' } });
    await finish('APPLIED');
  });
}

export async function reconcileAttempt(attemptId: string) {
  if (demoMode()) {
    requireDemoDatabase(process.env.DATABASE_URL);
    await serialized(async (tx, now) => {
      const attempt = await tx.paymentAttempt.findUniqueOrThrow({ where: { id: attemptId } });
      if (attempt.preferenceId !== demoPreference(attemptId)) throw new Problem('No hay un pago de prueba para conciliar.', 409);
      const payment = await tx.paymentTransaction.findUnique({ where: { providerId: demoPreference(attemptId) } });
      await expireHolds(tx, now);
      await updatePaymentSummary(tx, attempt.appointmentId, now, { approved: payment?.provider === 'DEMO' && payment.status === 'CAPTURED' });
      await tx.paymentAttempt.update({ where: { id: attemptId }, data: { reconciledAt: now } });
    });
    return;
  }
  const data = z.object({ results: z.array(z.object({ id: providerId })) }).parse(
    await api(`/v1/payments/search?external_reference=${encodeURIComponent(attemptId)}&limit=20`));
  for (const item of data.results) await syncPayment(item.id);
  await db().paymentAttempt.update({ where: { id: attemptId }, data: { reconciledAt: new Date() } });
}

export async function reconcileRecent(now: Date) {
  try { if (!paymentConfig()) return 0; }
  catch { console.error('Mercado Pago configuration is incomplete'); return 0; }
  const attempts = await db().paymentAttempt.findMany({
    where: { preferenceId: { not: null }, createdAt: { gte: new Date(now.getTime() - 48 * 3_600_000) },
      OR: [{ reconciledAt: null }, { reconciledAt: { lt: new Date(now.getTime() - 23 * 3_600_000) } }],
      appointment: { OR: [{ status: { in: ['HELD','EXPIRED'] } }, { paymentStatus: 'PENDING' }] },
    },
    orderBy: { createdAt: 'asc' }, take: 3, select: { id: true },
  });
  const results = await Promise.allSettled(attempts.map(attempt => reconcileAttempt(attempt.id)));
  if (results.some(result => result.status === 'rejected')) console.error('Some pending payments could not be reconciled');
  return results.filter(result => result.status === 'fulfilled').length;
}

export async function syncChargeback(caseId: string, eventId: string) {
  const config = provider();
  if (await db().webhookEvent.findUnique({ where: { id: eventId } })) return;
  providerId.parse(caseId);
  const payments = z.union([providerId, z.object({ id: providerId }).transform(item => item.id),
    z.object({ payment_id: providerId }).transform(item => item.payment_id)]);
  const chargeback = z.object({ id: providerId, payments: z.array(payments).min(1).max(20), live_mode: z.boolean() })
    .parse(await api(`/v1/chargebacks/${caseId}`, undefined, { includeCaller: true }));
  if (chargeback.id !== caseId || chargeback.live_mode !== (config.mode === 'production')) {
    throw new Problem('El contracargo requiere conciliación.', 409);
  }
  for (const id of new Set(chargeback.payments)) await syncPayment(id, sha256(`${eventId}:${id}`), true);
  await db().webhookEvent.upsert({
    where: { id: eventId }, update: {}, create: { id: eventId, providerId: caseId, outcome: 'DISPUTE_APPLIED' },
  });
}

export async function recordCash(id: string, cents: number, key: string, actor: string) {
  return serialized(async (tx, now) => {
    const current = await tx.appointment.findUniqueOrThrow({ where: { id }, include: { transactions: true } });
    const cashId = `cash:${key}`;
    if (current.transactions.some(line => line.providerId === cashId)) return;
    const balance = ledger(current.transactions, current.priceCents, false).balance;
    if (!['CONFIRMED', 'COMPLETED', 'NO_SHOW'].includes(current.status) || cents > balance || cents <= 0) {
      throw new Problem('El pago excede el saldo o la cita ya no admite cobros.', 409);
    }
    await tx.paymentTransaction.create({ data: { appointmentId: id, amountCents: cents, provider: 'CASH', providerId: cashId, status: 'CAPTURED', occurredAt: now } });
    await updatePaymentSummary(tx, id, now);
    await audit(tx, actor, 'payment.cash', id);
  });
}

export async function refundPayment(transactionId: string, cents: number, key: string, actor: string) {
  const claim = await serialized(async (tx) => {
    const payment = await tx.paymentTransaction.findUniqueOrThrow({ where: { id: transactionId }, include: { refunds: true } });
    const prior = await tx.paymentRefund.findUnique({ where: { id: key } });
    if (prior && (prior.transactionId !== transactionId || prior.amountCents !== cents)) throw new Problem('Ya se usó esa solicitud.', 409);
    if (!prior) {
      if (payment.provider !== 'MERCADO_PAGO' || payment.status !== 'CAPTURED' || cents <= 0 ||
        cents > payment.amountCents - payment.refundedCents || payment.refunds.some(refund => !refund.completedAt)) {
        throw new Problem('No se puede aplicar ese reembolso. Revisa el importe o la solicitud pendiente.', 409);
      }
      await tx.paymentRefund.create({ data: { id: key, transactionId, amountCents: cents, baselineCents: payment.refundedCents } });
      await audit(tx, actor, 'payment.refund.request', payment.appointmentId);
    }
    return { payment, done: Boolean(prior?.completedAt) };
  });
  if (claim.done) return;
  const body = cents === claim.payment.amountCents ? {} : { amount: cents / 100 };
  const refund = createdRefund.parse(await api(`/v1/payments/${claim.payment.providerId}/refunds`, body, { key }));
  if (refund.payment_id !== claim.payment.providerId || exactCents(refund.amount) !== cents) {
    throw new Problem('El reembolso requiere conciliación en Mercado Pago.', 409);
  }
  await serialized(async (tx, now) => {
    const request = await tx.paymentRefund.findUniqueOrThrow({ where: { id: key } });
    if (request.completedAt) return;
    const mirror = await tx.paymentRefund.findUnique({ where: { providerId: `mp:${refund.id}` } });
    if (mirror && mirror.transactionId !== transactionId) throw new Problem('El reembolso requiere conciliación en Mercado Pago.', 409);
    if (mirror && mirror.id !== key) await tx.paymentRefund.delete({ where: { id: mirror.id } });
    await tx.paymentRefund.update({ where: { id: key }, data: {
      providerId: `mp:${refund.id}`, completedAt: new Date(refund.date_created ?? now),
    } });
    await updateRefundBalance(tx, transactionId, request.baselineCents === null ? 0 : request.baselineCents + cents);
    await updatePaymentSummary(tx, claim.payment.appointmentId, now);
    await audit(tx, actor, 'payment.refund.complete', claim.payment.appointmentId);
  });
}

async function updateRefundBalance(tx: Db, transactionId: string, minimum = 0) {
  const transaction = await tx.paymentTransaction.findUniqueOrThrow({ where: { id: transactionId } });
  const details = await tx.paymentRefund.aggregate({
    where: { transactionId, completedAt: { not: null } }, _sum: { amountCents: true },
  });
  const refundedCents = Math.max(transaction.refundedCents, Math.min(transaction.amountCents, Math.max(minimum, details._sum.amountCents ?? 0)));
  if (refundedCents > transaction.refundedCents) {
    await tx.paymentTransaction.update({ where: { id: transactionId }, data: { refundedCents } });
  }
}

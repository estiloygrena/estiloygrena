import { z } from 'zod';
import { db, serialized } from './db';
import { paymentConfig } from './config';
import { syncOrder, orderId } from './orders';
import { syncPayment } from './payments';
import { enqueue } from './outbox';
import { MINUTE } from './dates';

const identifier = z.union([z.number().int(), z.string()]).transform(String);

async function dispute(topic: string, id: string) {
  const config = paymentConfig();
  if (!config || !/^\d+$/.test(id)) throw Error();
  const path = topic === 'claims' ? '/post-purchase/v1/claims/' : '/v1/chargebacks/';
  const res = await fetch('https://api.mercadopago.com' + path + id, {
    headers: { Authorization: 'Bearer ' + config.token, 'X-Caller-Id': config.merchantId },
    signal: AbortSignal.timeout(6000), redirect: 'error', cache: 'no-store',
  });
  if (!res.ok) throw Error();
  const data = z.object({
    id: identifier, live_mode: z.boolean().optional(), resource_id: identifier.optional(), order_id: identifier.optional(),
    payments: z.array(z.union([identifier, z.object({ id: identifier }).transform(x => x.id),
      z.object({ payment_id: identifier }).transform(x => x.payment_id)])).max(15).optional(),
  }).parse(await res.json());
  if (data.id !== id || data.live_mode !== undefined && data.live_mode !== (config.mode === 'production')) throw Error();
  const refs = [data.order_id, data.resource_id, ...(data.payments ?? [])].filter((value): value is string => !!value);
  const lines = await db().paymentTransaction.findMany({ where: { provider: 'MERCADO_PAGO',
    OR: [{ providerId: { in: refs } }, { providerPaymentId: { in: refs } }, { cardOrder: { providerId: { in: refs } } }] }, include: { cardOrder: true } });
  for (const line of lines) {
    if (line.cardOrder?.providerId) await syncOrder(line.cardOrder.providerId, line.cardOrder.id);
    else if (/^\d+$/.test(line.providerId)) await syncPayment(line.providerId, undefined, true);
    await serialized(async (tx, now) => {
      await tx.paymentTransaction.update({ where: { id: line.id }, data: { disputed: true } });
      const a = await tx.appointment.update({ where: { id: line.appointmentId }, data: { causedAttention: true } });
      await enqueue(tx, a, 'review', now);
    });
  }
  return lines.length ? 'DISPUTE_APPLIED' : 'VERIFY_DETAILS';
}

export async function processEvent(id: string) {
  const now = new Date();
  const claimed = await db().webhookEvent.updateMany({ where: { id, outcome: 'QUEUED', nextRun: { lte: now } },
    data: { nextRun: new Date(+now + 2 * MINUTE), retries: { increment: 1 } } });
  if (!claimed.count) return;
  const event = await db().webhookEvent.findUniqueOrThrow({ where: { id } });
  try {
    let outcome = 'APPLIED';
    if (event.topic === 'order') {
      const result = await syncOrder(orderId.parse(event.providerId));
      if (result.state === 'REVIEW') outcome = 'VERIFY_DETAILS';
    }
    else if (event.topic === 'payment') await syncPayment(event.providerId);
    else outcome = await dispute(event.topic, event.providerId);
    await db().webhookEvent.update({ where: { id }, data: { outcome } });
  } catch {
    await db().webhookEvent.update({ where: { id }, data: {
      outcome: event.retries >= 10 ? 'VERIFY_DETAILS' : 'QUEUED',
      nextRun: new Date(+now + Math.min(60, 2 ** event.retries) * MINUTE),
    } });
  }
}
export async function processBacklog() {
  const rows = await db().webhookEvent.findMany({ where: { outcome: 'QUEUED', nextRun: { lte: new Date() } },
    orderBy: { nextRun: 'asc' }, take: 4 });
  await Promise.allSettled(rows.map(row => processEvent(row.id)));
  return rows.length;
}

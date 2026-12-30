import { z } from 'zod';
import { appUrl } from './app-url';
import { audit, effectiveStatus, privateAppointment } from './bookings';
import { paymentAvailable, paymentConfig, securitySecret } from './config';
import { db, serialized } from './db';
import { MINUTE } from './dates';
import { checkMerchant, orderId, reconcileOrder } from './orders';
import { exactCents, proLink, returnKey } from './payment-security';
import { Problem } from './problem';
import { canHonorHold } from './schedule';
import { operationalSettings } from './settings';

const created = z.object({
  id: orderId, processing_mode: z.literal('manual'), type: z.literal('online'), status: z.literal('created'),
  user_id: z.union([z.number().int(), z.string()]).transform(String), external_reference: z.string(),
  total_amount: z.string(), currency: z.literal('MXN'), checkout_url: z.string(), live_mode: z.boolean().optional(),
});
const pending = () => new Problem('Estamos verificando tu pago. Actualiza el estado y evita pagar de nuevo.', 409);
const unavailable = () => new Problem('El apartado ya no admite pagos. Revisa el estado de tu cita.', 409);

export async function openProCheckout(token: string, generation: number) {
  const config = paymentConfig();
  if (!config || !paymentAvailable()) throw unavailable();
  const owner = await privateAppointment(token);
  if (!owner || owner.attempt?.flow !== 'pro_orders' || effectiveStatus(owner, new Date()) !== 'HELD') throw unavailable();
  const last = owner.attempt.orders[0];
  // A return, refresh or second tab must never mint a replacement for an unresolved charge.
  if (last && last.state !== 'REJECTED') {
    await reconcileOrder(last);
  } else await checkMerchant();
  const claim = await serialized(async (tx, now) => {
    const a = await privateAppointment(token, tx);
    if (!a?.attempt || a.attempt.flow !== 'pro_orders' || !a.guestNonce || !a.email || !a.expiresAt ||
        effectiveStatus(a, now) !== 'HELD' || a.causedAttention || a.requiredCents !== a.attempt.amountCents ||
        !(await operationalSettings(tx)).onlineEnabled || !await canHonorHold(tx, a, now)) throw unavailable();
    const rows = a.attempt.orders;
    if (rows.length !== generation || generation > 5) throw pending();
    const previous = rows[0];
    if (previous && previous.state !== 'REJECTED') {
      const url = previous.providerId && proLink(previous.checkoutUrl, previous.providerId);
      if (previous.state !== 'READY' || !url) throw pending();
      return { url, attemptId: a.attempt.id };
    }
    if (generation >= 5 || rows.some(row => row.state !== 'REJECTED')) throw pending();
    const row = await tx.cardOrder.create({ data: { generation, attemptId: a.attempt.id,
      method: 'checkout_pro', nextRun: new Date(+now + MINUTE) } });
    await audit(tx, 'customer', 'order.submit', a.id);
    return { row, attemptId: a.attempt.id, expires: +a.expiresAt, email: a.email, nonce: a.guestNonce,
      cents: a.requiredCents, title: (a.requiredCents < a.priceCents ? 'Anticipo · ' : '') + a.serviceName };
  });
  if (claim.url) return { url: claim.url, attemptId: claim.attemptId };
  if (!claim.row) throw pending();
  const { row, attemptId } = claim;
  const proof = returnKey(securitySecret(), attemptId, claim.nonce);
  const back = appUrl(`/pago/resultado?referencia=${attemptId}&consulta=${proof}`);
  const amount = (claim.cents / 100).toFixed(2);
  const seconds = Math.floor((claim.expires - Date.now()) / 1000) - 8;
  if (seconds <= 0) {
    await db().cardOrder.update({ where: { id: row.id }, data: { state: 'REJECTED' } });
    throw unavailable();
  }
  const payload = {
    type: 'online', processing_mode: 'manual', capture_mode: 'automatic', external_reference: row.id,
    total_amount: amount, expiration_time: 'PT' + seconds + 'S', payer: { email: claim.email },
    items: [{ title: claim.title, quantity: 1, unit_price: amount }],
    config: {
      online: { success_url: back, failure_url: back, pending_url: back, auto_return: 'all' },
      payment_method: { not_allowed_types: ['ticket', 'bank_transfer', 'atm'], max_installments: 1 },
    },
  };
  try {
    const response = await fetch('https://api.mercadopago.com/v1/orders', { method: 'POST', cache: 'no-store',
      redirect: 'error', signal: AbortSignal.timeout(7000), body: JSON.stringify(payload),
      headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json', 'X-Idempotency-Key': row.id } });
    if (!response.ok) throw pending();
    const data = created.parse(await response.json());
    const url = proLink(data.checkout_url, data.id);
    if (!url || data.user_id !== config.merchantId || data.external_reference !== row.id ||
        exactCents(data.total_amount) !== claim.cents ||
        (data.live_mode !== undefined && data.live_mode !== (config.mode === 'production'))) throw pending();
    await serialized(async (tx, now) => {
      const a = await privateAppointment(token, tx);
      const current = a?.attempt?.orders[0];
      if (!a || current?.id !== row.id || a.causedAttention || effectiveStatus(a, now) !== 'HELD' ||
          !['READY','SUBMITTED'].includes(current.state) || (current.providerId && current.providerId !== data.id) ||
          !(await operationalSettings(tx)).onlineEnabled || !await canHonorHold(tx, a, now)) throw unavailable();
      await tx.cardOrder.update({ where: { id: row.id }, data: { checkoutUrl: url, providerId: data.id, state: 'READY' } });
    });
    return { url, attemptId };
  } catch {
    // SUBMITTED survives crashes and lost responses. The worker searches by UUID before any further action.
    throw pending();
  }
}

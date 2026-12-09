import { db } from './db';
import { addDays, atLocal, dayKey, weekday } from './dates';
import { ledger } from './rules';

export async function finance(now: Date) {
  const today = dayKey(now);
  const starts = { Día: atLocal(today, 0), Semana: atLocal(addDays(today, -(weekday(today) + 6) % 7), 0), Mes: atLocal(`${today.slice(0, 7)}-01`, 0) };
  const earliest = new Date(Math.min(...Object.values(starts).map(d => d.getTime())));
  const [receipts, refunds, reversals, outstanding, pending] = await Promise.all([
    db().paymentTransaction.findMany({ where: { occurredAt: { gte: earliest }, status: { in: ['CAPTURED','CHARGEBACK'] } },
      select: { occurredAt: true, amountCents: true, refundedCents: true, providerUpdatedAt: true, status: true } }),
    db().paymentRefund.findMany({ where: { completedAt: { gte: earliest } }, select: { amountCents: true, completedAt: true } }),
    db().paymentTransaction.findMany({ where: { status: 'CHARGEBACK', providerUpdatedAt: { gte: earliest } },
      select: { amountCents: true, refundedCents: true, providerUpdatedAt: true } }),
    db().appointment.findMany({ where: { status: { in: ['CONFIRMED','COMPLETED','NO_SHOW'] }, paymentStatus: { not: 'PAID' } },
      select: { priceCents: true, transactions: true } }),
    db().appointment.count({ where: { status: 'HELD', expiresAt: { gt: now } } }),
  ]);
  return {
    periods: Object.entries(starts).map(([period, start]) => {
      const collected = receipts.filter(row => row.occurredAt >= start).reduce((total, row) => total + row.amountCents, 0);
      const refunded = refunds.filter(row => row.completedAt && row.completedAt >= start).reduce((total, row) => total + row.amountCents, 0);
      const chargebacks = reversals.filter(row => row.providerUpdatedAt && row.providerUpdatedAt >= start)
        .reduce((total, row) => total + row.amountCents - row.refundedCents, 0);
      return { period, collected, refunded, chargebacks, net: collected - refunded - chargebacks };
    }),
    outstanding: outstanding.reduce((sum, row) => sum + ledger(row.transactions, row.priceCents, false).balance, 0),
    pending,
  };
}

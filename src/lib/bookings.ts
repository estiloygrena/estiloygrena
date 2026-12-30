import { randomUUID } from 'node:crypto';
import { normalizePhone } from './phone';
import { consentVersion, enqueue, suppress } from './outbox';
import { demoMode } from './demo-config';
import { whatsappReady } from './whatsapp-config';
import { z } from 'zod';
import { db, serialized, type Db } from './db';
import { paymentAvailable, securitySecret } from './config';
import { operationalSettings, settings } from './settings';
import { bookingToken, reference, sha256, validToken } from './security';
import { assignSlot, dayInput, expireHolds, hourInput } from './schedule';
import { canMove, customerWindow, ledger, paymentAmount, transitions } from './rules';
import { MINUTE, dayKey, minuteLocal } from './dates';
import { Problem } from './problem';
import type { Appointment, AppointmentStatus, Service } from '@/generated/prisma/client';

export const customerInput = z.object({
  customerName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(30).transform(normalizePhone).pipe(z.string()),
  email: z.union([z.email().max(150), z.literal('')]).optional(),
  notes: z.string().trim().max(500).optional(),
});
export const slotInput = z.object({ day: dayInput, minute: hourInput, barberId: z.uuid().optional() });
export const bookingInput = customerInput.extend(slotInput.shape).extend({
  serviceId: z.uuid(), key: z.uuid(), method: z.enum(['shop', 'online', 'full']),
  whatsappConsent: z.boolean().optional(),
  termsAccepted: z.literal(true).optional(),
  expectedPrice: z.number().int().min(0).optional(), expectedDue: z.number().int().min(0).optional(),
});
type BookingInput = z.output<typeof bookingInput>;
type Config = Pick<Awaited<ReturnType<typeof settings>>, 'defaultPolicy' | 'depositCents' | 'depositPercent' | 'onlineEnabled' | 'allowInShop'>;

// Current MX credit and debit card limits, in centavos.
export const validOnlineAmount = (amount: number) => Number.isSafeInteger(amount) && amount >= 500 && amount <= 30_000_000;

export function offer(service: Service, config: Config, provider: boolean) {
  const price = service.priceCents ?? 0;
  const policy = service.policy ?? config.defaultPolicy;
  const fixed = service.depositCents ?? config.depositCents;
  const percent = service.depositPercent ?? config.depositPercent;
  const due = paymentAmount(price, policy, fixed, percent);
  const enabled = provider && config.onlineEnabled && policy !== 'IN_SHOP';
  const valid = policy === 'PERCENT' ? percent >= 1 && percent <= 100 : policy !== 'FIXED' || fixed > 0;
  const online = enabled && valid && validOnlineAmount(due);
  const full = enabled && service.allowFullAlternative && due < price && validOnlineAmount(price);
  return { due, online, full, policy, fixed, percent,
    shop: config.allowInShop && (!service.policy || policy === 'IN_SHOP' || service.allowShopAlternative || price === 0) };
}

export async function reserve(input: BookingInput, source: 'PUBLIC' | 'ADMIN' | 'WALK_IN' = 'PUBLIC', actor?: string) {
  const secret = securitySecret();
  const idempotencyHash = sha256(input.key);
  const requestHash = sha256(JSON.stringify([
    input.serviceId, input.barberId, input.day, input.minute, input.method,
    input.expectedPrice, input.expectedDue, input.customerName, input.phone, input.email, input.notes, source, ...(input.whatsappConsent ? [true] : [])]));
  return serialized(async (tx, now) => {
    await expireHolds(tx, now);
    const prior = await tx.appointment.findUnique({ where: { idempotencyHash } });
    const nonce = prior ? prior.guestNonce : randomUUID();
    const token = bookingToken(secret, nonce ?? input.key);
    if (prior) {
      if (prior.requestHash !== requestHash || prior.tokenHash !== sha256(token)) throw new Problem('Inicia una nueva solicitud para hacer cambios.', 409);
      return { appointment: prior, token };
    }
    const config = await operationalSettings(tx);
    if (source === 'PUBLIC' && !config.bookingEnabled) throw new Problem('Las reservaciones en línea están cerradas por ahora.', 409);
    if (source === 'PUBLIC' && !input.termsAccepted) throw new Problem('Acepta los términos para reservar.');
    const service = await tx.service.findUnique({ where: { id: input.serviceId } });
    if (!service?.active || service.consultationOnly || service.priceCents === null) throw new Problem('El servicio no está disponible para reservar.', 409);
    const hosted = source === 'PUBLIC' && input.method !== 'shop';
    const options = offer(service, config, hosted && paymentAvailable());
    const full = input.method === 'full';
    const due = full ? service.priceCents : options.due;
    if (source === 'PUBLIC' && ((hosted && !(full ? options.full : options.online)) || (!hosted && !options.shop))) {
      throw new Problem('La forma de pago cambió. Vuelve a revisar el servicio.', 409, 'offer-changed');
    }
    if (source === 'PUBLIC' && (input.expectedPrice !== service.priceCents || input.expectedDue !== (hosted ? due : 0))) {
      throw new Problem('El precio cambió. Vuelve a revisar el servicio.', 409, 'offer-changed');
    }
    if (hosted && !demoMode() && !input.email) throw new Problem('Agrega tu correo para pagar con Mercado Pago.');
    // The lock covers the subsequent identity check as well as allocation.
    const slot = await assignSlot(tx, { ...input, duration: service.durationMinutes }, {
      ...config, now, minimum: source === 'PUBLIC' ? config.minimumNoticeMinutes : 0, horizon: config.bookingHorizon, mode: source,
    });
    if (source === 'PUBLIC' && await tx.appointment.findFirst({ where: {
      serviceId: service.id, startsAt: slot.startsAt, phone: input.phone, customerName: input.customerName,
      status: { in: ['CONFIRMED','HELD'] },
    }, select: { id: true } })) throw new Problem('Ya existe una solicitud para esta cita. Revisa tu enlace privado.', 409);
    const expiresAt = hosted ? new Date(Math.min(now.getTime() + config.holdMinutes * MINUTE, slot.startsAt.getTime())) : null;
    const consent = source === 'PUBLIC' && input.whatsappConsent && config.customerWhatsApp && whatsappReady();
    const appointment = await tx.appointment.create({ data: {
      ...slot, source, guestNonce: nonce,
      ...(consent ? { consentAt: now, consentSource: 'reservar', consentVersion } : {}), idempotencyHash, requestHash, tokenHash: sha256(token), reference: reference(),
      serviceId: service.id, serviceName: service.name, durationMinutes: service.durationMinutes,
      preparationMinutes: config.preparationMinutes, cleanupMinutes: config.cleanupMinutes,
      priceCents: service.priceCents, requiredCents: hosted ? due : 0,
      customerName: input.customerName, phone: input.phone, email: input.email || null, notes: input.notes || null,
      termsAcceptedAt: source === 'PUBLIC' ? now : null,
      status: hosted ? 'HELD' : 'CONFIRMED', paymentStatus: hosted ? 'PENDING' : 'UNPAID', expiresAt,
      attempt: hosted ? { create: { amountCents: due, flow: demoMode() ? 'demo' : 'pro_orders',
        snapshot: { currency: 'MXN', price: service.priceCents, due, serviceId: service.id, barberId: slot.barberId,
          duration: service.durationMinutes, startsAt: slot.startsAt.toISOString(), expiresAt: expiresAt!.toISOString(),
          policy: options.policy, fixed: options.fixed, percent: options.percent, choice: due === service.priceCents ? 'full' : 'deposit' },
      } } : undefined,
    } });
    if (!hosted) await enqueue(tx, appointment, 'confirmed', now, '', config);
    await audit(tx, actor ?? 'customer', 'appointment.create', appointment.id);
    return { appointment, token };
  });
}

export async function privateAppointment(token: string, tx: Db = db()) {
  if (!validToken(token)) return null;
  return tx.appointment.findUnique({
    where: { tokenHash: sha256(token) },
    include: { barber: { select: { name: true } }, transactions: true, attempt: { include: { orders: { orderBy: { generation: 'desc' } } } } },
  });
}

export const effectiveStatus = (appointment: Appointment, now: Date): AppointmentStatus =>
  appointment.status === 'HELD' && appointment.expiresAt && appointment.expiresAt <= now ? 'EXPIRED' : appointment.status;

export async function audit(tx: Db, actor: string, action: string, targetId?: string) {
  await tx.adminAuditLog.create({ data: { actor, action, targetId } });
}

async function findAppointment(tx: Db, selector: { token: string } | { id: string }) {
  const appointment = 'token' in selector
    ? (validToken(selector.token) ? await tx.appointment.findUnique({ where: { tokenHash: sha256(selector.token) } }) : null)
    : await tx.appointment.findUnique({ where: { id: selector.id } });
  if (!appointment) throw new Problem('No encontramos la cita.', 404);
  return appointment;
}

export async function moveAppointment(selector: { token: string } | { id: string }, input: z.output<typeof slotInput>, actor?: string) {
  return serialized(async (tx, now) => {
    const current = await findAppointment(tx, selector);
    const config = await settings(tx);
    const publicMove = 'token' in selector;
    if (!canMove(current.status) || (publicMove && (!config.allowReschedule ||
      !customerWindow(current.startsAt, now, config.rescheduleMinutes)))) {
      throw new Problem('La cita no se puede cambiar en línea.', 409);
    }
    const slot = await assignSlot(tx, { ...input, duration: current.durationMinutes, serviceId: current.serviceId,
      barberId: publicMove ? current.barberId : input.barberId, exclude: current.id }, {
      ...config, preparationMinutes: current.preparationMinutes, cleanupMinutes: current.cleanupMinutes,
      now, minimum: publicMove ? config.minimumNoticeMinutes : 0, horizon: config.bookingHorizon, mode: publicMove ? 'PUBLIC' : 'ADMIN',
    });
    const moved = await tx.appointment.update({ where: { id: current.id }, data: { ...slot, calendarSequence: { increment: 1 } } });
    await suppress(tx, current.id);
    await enqueue(tx, moved, 'moved', now, '', config);
    await audit(tx, actor ?? 'customer', 'appointment.move', current.id);
  });
}

export async function replaceService(id: string, serviceId: string, revision: number, price: number, actor: string) {
  return serialized(async (tx, now) => {
    const a = await tx.appointment.findUniqueOrThrow({ where: { id }, include: { transactions: true } });
    const service = await tx.service.findUniqueOrThrow({ where: { id: serviceId } });
    if (a.status !== 'CONFIRMED' || a.calendarSequence !== revision || serviceId === a.serviceId ||
        !service.active || service.consultationOnly || service.priceCents !== price) {
      throw new Problem('La cita o el precio cambió. Actualiza y revisa el saldo.', 409);
    }
    const config = await settings(tx);
    const slot = await assignSlot(tx, { day: dayKey(a.startsAt), minute: minuteLocal(a.startsAt), barberId: a.barberId,
      serviceId, duration: service.durationMinutes, exclude: id }, { ...config, preparationMinutes: a.preparationMinutes,
      cleanupMinutes: a.cleanupMinutes, now, minimum: 0, horizon: 366, mode: 'ADMIN' });
    const totals = ledger(a.transactions, price, false);
    const requiredCents = Math.min(a.requiredCents, price);
    await tx.serviceChange.create({ data: { appointmentId: id, revision: revision + 1,
      before: [a.serviceId, a.serviceName, a.durationMinutes, a.priceCents, a.requiredCents],
      after: [service.id, service.name, service.durationMinutes, price, requiredCents] } });
    const changed = await tx.appointment.update({ where: { id }, data: {
      ...slot, serviceId, serviceName: service.name, durationMinutes: service.durationMinutes, priceCents: price,
      requiredCents, paymentStatus: totals.status, causedAttention: a.causedAttention || totals.paid > price,
      calendarSequence: { increment: 1 },
    } });
    await suppress(tx, id);
    await enqueue(tx, changed, 'moved', now, '', config);
    if (totals.paid > price) await enqueue(tx, changed, 'review', now);
    await audit(tx, actor, 'appointment.service', id);
  });
}

export async function changeAppointment(selector: { token: string } | { id: string }, target: 'CANCELLED' | 'COMPLETED' | 'NO_SHOW',
  reason: string, actor?: string) {
  return serialized(async (tx, now) => {
    const current = await findAppointment(tx, selector);
    const config = await settings(tx);
    const status = effectiveStatus(current, now);
    if (status === target) return;
    if (!transitions[status].includes(target)) throw new Problem('La cita ya no admite ese cambio.', 409);
    if ('token' in selector && (target !== 'CANCELLED' || status !== 'HELD' && !customerWindow(current.startsAt, now, config.cancellationMinutes))) {
      throw new Problem('El plazo de cancelación en línea terminó. Escríbenos por WhatsApp.', 409);
    }
    if (target !== 'CANCELLED' && current.startsAt > now) throw new Problem('La cita todavía no empieza.', 409);
    const lines = await tx.paymentTransaction.findMany({ where: { appointmentId: current.id } });
    const totals = ledger(lines, current.priceCents, false);
    const changed = await tx.appointment.update({ where: { id: current.id }, data: {
      status: target, paymentStatus: totals.status,
      ...(target === 'CANCELLED' ? {
        cancelledAt: now, cancellationReason: reason || null, calendarSequence: { increment: 1 },
        causedAttention: current.causedAttention || lines.some(p => p.provider === 'MERCADO_PAGO' && p.status === 'CAPTURED' && p.amountCents > p.refundedCents),
      } : {}),
    } });
    if (target === 'CANCELLED') {
      await suppress(tx, current.id);
      await enqueue(tx, changed, 'cancelled', now, '', config);
    }
    await audit(tx, actor ?? 'customer', `appointment.${target.toLowerCase()}`, current.id);
  });
}

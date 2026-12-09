import { z } from 'zod';
import { db, serialized, type Db } from './db';
import { paymentAvailable, securitySecret } from './config';
import { operationalSettings, settings } from './settings';
import { bookingToken, reference, sha256, validToken } from './security';
import { assignSlot, dayInput, expireHolds, hourInput } from './schedule';
import { canMove, customerWindow, ledger, paymentAmount, transitions } from './rules';
import { MINUTE } from './dates';
import { Problem } from './problem';
import type { Appointment, AppointmentStatus, Service } from '@/generated/prisma/client';

export const customerInput = z.object({
  customerName: z.string().trim().min(2).max(100),
  phone: z.string().trim().regex(/^\+?[\d ()-]{10,22}$/).transform(value => value.replace(/[^+\d]/g, '')).refine(value => /^\+?\d{10,15}$/.test(value)),
  email: z.union([z.email().max(150), z.literal('')]).optional(),
  notes: z.string().trim().max(500).optional(),
});
export const slotInput = z.object({ day: dayInput, minute: hourInput, barberId: z.uuid().optional() });
export const bookingInput = customerInput.extend(slotInput.shape).extend({
  serviceId: z.uuid(), key: z.uuid(), method: z.enum(['shop', 'online']),
  termsAccepted: z.literal(true).optional(),
  expectedPrice: z.number().int().min(0).optional(), expectedDue: z.number().int().min(0).optional(),
});
type BookingInput = z.output<typeof bookingInput>;
type Config = Pick<Awaited<ReturnType<typeof settings>>, 'defaultPolicy' | 'depositCents' | 'depositPercent' | 'onlineEnabled' | 'allowInShop'>;

export function offer(service: Service, config: Config, provider: boolean) {
  const price = service.priceCents ?? 0;
  const policy = service.policy ?? config.defaultPolicy;
  const due = paymentAmount(price, policy, service.depositCents ?? config.depositCents, service.depositPercent ?? config.depositPercent);
  return { due, online: Boolean(provider && config.onlineEnabled && policy !== 'IN_SHOP' && due > 0),
    shop: config.allowInShop && (policy === 'IN_SHOP' || service.allowShopAlternative || price === 0) };
}

export async function reserve(input: BookingInput, source: 'PUBLIC' | 'ADMIN' | 'WALK_IN' = 'PUBLIC', actor?: string) {
  const token = bookingToken(securitySecret(), input.key);
  const idempotencyHash = sha256(input.key);
  const requestHash = sha256(JSON.stringify([input.serviceId, input.barberId, input.day, input.minute, input.method,
    input.expectedPrice, input.expectedDue, input.customerName, input.phone, input.email, input.notes, source]));
  return serialized(async (tx, now) => {
    await expireHolds(tx, now);
    const prior = await tx.appointment.findUnique({ where: { idempotencyHash } });
    if (prior) {
      if (prior.requestHash !== requestHash || prior.tokenHash !== sha256(token)) throw new Problem('Inicia una nueva solicitud para hacer cambios.', 409);
      return { appointment: prior, token };
    }
    const config = await operationalSettings(tx);
    if (source === 'PUBLIC' && !config.bookingEnabled) throw new Problem('Las reservaciones en línea están cerradas por ahora.', 409);
    if (source === 'PUBLIC' && !input.termsAccepted) throw new Problem('Acepta los términos para reservar.');
    const service = await tx.service.findUnique({ where: { id: input.serviceId } });
    if (!service?.active || service.consultationOnly || service.priceCents === null) throw new Problem('El servicio no está disponible para reservar.', 409);
    const hosted = source === 'PUBLIC' && input.method === 'online';
    const options = offer(service, config, hosted && paymentAvailable());
    if (source === 'PUBLIC' && ((hosted && !options.online) || (!hosted && !options.shop))) {
      throw new Problem('La forma de pago cambió. Vuelve a revisar el servicio.', 409, 'offer-changed');
    }
    if (source === 'PUBLIC' && (input.expectedPrice !== service.priceCents || input.expectedDue !== (hosted ? options.due : 0))) {
      throw new Problem('El precio cambió. Vuelve a revisar el servicio.', 409, 'offer-changed');
    }
    const slot = await assignSlot(tx, { ...input, duration: service.durationMinutes }, {
      ...config, now, minimum: source === 'PUBLIC' ? config.minimumNoticeMinutes : 0, horizon: config.bookingHorizon, mode: source,
    });
    const expiresAt = hosted ? new Date(Math.min(now.getTime() + config.holdMinutes * MINUTE, slot.startsAt.getTime())) : null;
    const appointment = await tx.appointment.create({ data: {
      ...slot, source, idempotencyHash, requestHash, tokenHash: sha256(token), reference: reference(),
      serviceId: service.id, serviceName: service.name, durationMinutes: service.durationMinutes,
      preparationMinutes: config.preparationMinutes, cleanupMinutes: config.cleanupMinutes,
      priceCents: service.priceCents, requiredCents: hosted ? options.due : 0,
      customerName: input.customerName, phone: input.phone, email: input.email || null, notes: input.notes || null,
      termsAcceptedAt: source === 'PUBLIC' ? now : null,
      status: hosted ? 'HELD' : 'CONFIRMED', paymentStatus: hosted ? 'PENDING' : 'UNPAID', expiresAt,
      attempt: hosted ? { create: { amountCents: options.due } } : undefined,
    } });
    if (actor) await audit(tx, actor, 'appointment.create', appointment.id);
    return { appointment, token };
  });
}

export async function privateAppointment(token: string, tx: Db = db()) {
  if (!validToken(token)) return null;
  return tx.appointment.findUnique({
    where: { tokenHash: sha256(token) },
    include: { barber: { select: { name: true } }, transactions: true, attempt: true },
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
    await tx.appointment.update({ where: { id: current.id }, data: { ...slot, calendarSequence: { increment: 1 } } });
    await audit(tx, actor ?? 'customer', 'appointment.move', current.id);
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
    await tx.appointment.update({ where: { id: current.id }, data: {
      status: target, paymentStatus: totals.status,
      ...(target === 'CANCELLED' ? {
        cancelledAt: now, cancellationReason: reason || null, calendarSequence: { increment: 1 },
        causedAttention: current.causedAttention || lines.some(p => p.provider === 'MERCADO_PAGO' && p.status === 'CAPTURED' && p.amountCents > p.refundedCents),
      } : {}),
    } });
    await audit(tx, actor ?? 'customer', `appointment.${target.toLowerCase()}`, current.id);
  });
}

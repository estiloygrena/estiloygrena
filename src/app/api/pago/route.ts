import { db } from '@/lib/db';
import { fixedCompare } from '@/lib/security';
import { securitySecret } from '@/lib/config';
import { returnKey } from '@/lib/payment-security';
import { z } from 'zod';
import { limit, requireOrigin } from '@/lib/auth';
import { bookingBody } from '@/lib/request-body';
import { privateAppointment, effectiveStatus } from '@/lib/bookings';
import { reconcileOrder } from '@/lib/orders';
import { errorResponse, Problem } from '@/lib/problem';

const statusBody = z.strictObject({ attempt: z.uuid(), proof: z.string().regex(/^[a-f0-9]{64}$/) });
const requestBody = z.strictObject({ guest: z.string().regex(/^[a-f0-9]{64}$/) });
export async function POST(req: Request) {
  try {
    await requireOrigin();
    await limit('order-status', 90, 60);
    const body = await bookingBody(req);
    const probe = statusBody.safeParse(body);
    if (probe.success) {
      const { attempt, proof } = probe.data;
      const row = await db().paymentAttempt.findUnique({ where: { id: attempt },
        include: { appointment: { select: { guestNonce: true } }, orders: { orderBy: { generation: 'desc' }, take: 1 } } });
      if (row?.flow !== 'pro_orders' || !row.appointment.guestNonce ||
          !fixedCompare(proof, returnKey(securitySecret(), attempt, row.appointment.guestNonce))) {
        throw new Problem('No encontramos el apartado.', 404);
      }
      const last = row.orders[0];
      if (last && ['READY','SUBMITTED','PENDING'].includes(last.state)) await reconcileOrder(last);
      return new Response(null, { status: 204 });
    }
    const { guest } = requestBody.parse(body);
    const current = await privateAppointment(guest);
    if (!current || current.attempt?.flow !== 'orders') throw new Problem('No encontramos el apartado.', 404);
    const last = current.attempt.orders[0];
    // Previously submitted tokenized orders can finish authentication, but no new card submission is accepted.
    const result = last && ['PENDING','SUBMITTED'].includes(last.state) ? await reconcileOrder(last) : undefined;
    const updated = await privateAppointment(guest);
    if (!updated) throw new Problem('El enlace ya no está vigente.', 404);
    return Response.json({ status: effectiveStatus(updated, new Date()), state: updated.attempt?.orders[0]?.state,
      challenge: result && 'challenge' in result ? result.challenge : undefined }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return errorResponse(error instanceof Problem || error instanceof z.ZodError ? error :
      new Problem('No pudimos verificar el pago. Vuelve a consultar su estado.', 503));
  }
}

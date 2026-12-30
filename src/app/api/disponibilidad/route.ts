import { z } from 'zod';
import { db } from '@/lib/db';
import { effectiveStatus, offer, privateAppointment } from '@/lib/bookings';
import { monthAvailability, monthInput } from '@/lib/schedule';
import { operationalSettings } from '@/lib/settings';
import { customerWindow } from '@/lib/rules';
import { getAdmin, limit } from '@/lib/auth';
import { errorResponse, Problem } from '@/lib/problem';
import { paymentAvailable } from '@/lib/config';
import { bookingNotice } from '@/lib/public-booking';
import { reportOperation } from '@/lib/operations';

export async function GET(req: Request) {
  try {
    const query = new URL(req.url).searchParams;
    const month = monthInput.parse(query.get('mes'));
    await limit('availability', 240, 300);
    const token = req.headers.get('x-appointment-token');
    const admin = query.get('admin') === '1';
    if (admin && !await getAdmin()) throw new Problem('Inicia sesión para consultar horarios de administración.', 401);
    const data = await db().$transaction(async tx => {
      const now = new Date();
      const config = await operationalSettings(tx);
      if (token) {
        const appointment = await privateAppointment(token, tx);
        if (!appointment || effectiveStatus(appointment, now) !== 'CONFIRMED') throw new Problem('No encontramos la cita.', 404);
        if (!config.allowReschedule || !customerWindow(appointment.startsAt, now, config.rescheduleMinutes)) throw new Problem('El plazo para cambiar la cita terminó.', 409);
        return monthAvailability(tx, now, month, appointment.serviceId, appointment.barberId,
          { ...config, durationMinutes: appointment.durationMinutes, preparationMinutes: appointment.preparationMinutes,
            cleanupMinutes: appointment.cleanupMinutes }, appointment.id);
      }
      if (!admin && !config.bookingEnabled) throw new Problem('Las reservaciones en línea están cerradas.', 409);
      const id = z.uuid().parse(query.get('servicio'));
      const rawBarber = query.get('barbero');
      const barber = rawBarber ? z.uuid().parse(rawBarber) : undefined;
      const service = await tx.service.findUnique({ where: { id } });
      if (!service?.active || service.consultationOnly || service.priceCents === null) throw new Problem('Este servicio ya no está disponible.', 409);
      const methods = offer(service, config, paymentAvailable());
      if (!admin && !methods.shop && !methods.online && !methods.full) throw new Problem('Este servicio ya no está disponible.', 409);
      return monthAvailability(tx, now, month, id, barber, { ...config, durationMinutes: service.durationMinutes,
        ...(admin ? { minimumNoticeMinutes: 0, bookingHorizon: 366 } : {}) });
    }, { isolationLevel: 'RepeatableRead', timeout: 8_000 });
    return Response.json(data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof Problem || error instanceof z.ZodError) return errorResponse(error);
    reportOperation('booking.availability', error);
    return errorResponse(new Problem(bookingNotice.unavailable, 503));
  }
}

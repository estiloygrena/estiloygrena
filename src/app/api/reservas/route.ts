import { z } from 'zod';
import { demoMode } from '@/lib/demo-config';
import { cookies } from 'next/headers';
import { limit, recentCookie, recentOptions, requireOrigin } from '@/lib/auth';
import { bookingInput, reserve } from '@/lib/bookings';
import { checkMerchant } from '@/lib/orders';
import { paymentAvailable } from '@/lib/config';
import { checkout } from '@/lib/payments';
import { errorResponse, Problem } from '@/lib/problem';
import { bookingBody } from '@/lib/request-body';
import { appOrigin, appointmentUrl } from '@/lib/app-url';
import { bookingNotice } from '@/lib/public-booking';
import { reportOperation } from '@/lib/operations';

export async function POST(req: Request) {
  try {
    const origin = await requireOrigin();
    await limit('booking', 18, 900);
    const input = bookingInput.parse(await bookingBody(req));
    if (!demoMode() && input.method !== 'shop' && paymentAvailable()) {
      try { await checkMerchant(); }
      catch { throw new Problem('Mercado Pago no está disponible. Elige pago en el local si aparece esa opción.', 503); }
    }
    const { appointment, token } = await reserve(input);
    let url: string | undefined;
    // The return cookie must be set by the origin that receives the payment callback.
    if (demoMode() && appointment.status === 'HELD' && origin === appOrigin()) {
      try {
        const payment = await checkout(token);
        (await cookies()).set(recentCookie(payment.attemptId), token, recentOptions());
        url = payment.url;
      } catch { /* The private page lets the customer retry the same hold. */ }
    }
    return Response.json({ manage: appointmentUrl(token), checkout: url }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof Problem || error instanceof z.ZodError) return errorResponse(error);
    reportOperation('booking.reserve', error);
    return errorResponse(new Problem(bookingNotice.unavailable, 503));
  }
}

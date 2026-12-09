import { cookies } from 'next/headers';
import { limit, recentCookie, recentOptions, requireOrigin } from '@/lib/auth';
import { bookingInput, reserve } from '@/lib/bookings';
import { checkout } from '@/lib/payments';
import { errorResponse } from '@/lib/problem';
import { bookingBody } from '@/lib/request-body';

export async function POST(req: Request) {
  try {
    await requireOrigin();
    await limit('booking', 18, 900);
    const input = bookingInput.parse(await bookingBody(req));
    const { appointment, token } = await reserve(input);
    let url: string | undefined;
    if (appointment.status === 'HELD') {
      try {
        const payment = await checkout(token);
        (await cookies()).set(recentCookie(payment.attemptId), token, recentOptions());
        url = payment.url;
      } catch { /* The private page lets the customer retry the same hold. */ }
    }
    return Response.json({ manage: `/reservacion/${token}`, checkout: url }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return errorResponse(error); }
}

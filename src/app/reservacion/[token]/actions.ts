'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { changeAppointment, moveAppointment, slotInput } from '@/lib/bookings';
import { limit, recentCookie, recentOptions, requireOrigin } from '@/lib/auth';
import { checkout } from '@/lib/payments';
import { errorMessage } from '@/lib/problem';
import { appOrigin, appointmentUrl } from '@/lib/app-url';

export type ManageState = { error?: string; success?: string };
export async function manage(token: string, _previous: ManageState, data: FormData): Promise<ManageState> {
  let url: string | undefined;
  let success = '';
  try {
    const origin = await requireOrigin();
    await limit('manage', 24, 900);
    const action = z.enum(['cancel', 'move', 'pay']).parse(data.get('action'));
    if (action === 'cancel') {
      await changeAppointment({ token }, 'CANCELLED', '');
      success = 'Se canceló la cita.';
    } else if (action === 'move') {
      await moveAppointment({ token }, slotInput.parse({ day: data.get('day'), minute: data.get('minute') }));
      success = 'Se actualizó el horario.';
    } else if (origin === appOrigin()) {
      const payment = await checkout(token);
      (await cookies()).set(recentCookie(payment.attemptId), token, recentOptions());
      url = payment.url;
    } else {
      url = appointmentUrl(token);
    }
  } catch (error) { return { error: errorMessage(error) }; }
  if (url) redirect(url);
  revalidatePath(`/reservacion/${token}`);
  return { success };
}

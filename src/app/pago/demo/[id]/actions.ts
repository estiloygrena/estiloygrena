'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { recentCookie, limit, requireOrigin } from '@/lib/auth';
import { demoMode } from '@/lib/demo-config';
import { settleDemoPayment } from '@/lib/payments';
import { errorMessage } from '@/lib/problem';

export async function simulate(id: string, _state: { error?: string }, data: FormData): Promise<{ error?: string }> {
  if (!demoMode()) return { error: 'El simulador está cerrado.' };
  try {
    await requireOrigin();
    const key = z.uuid().parse(id);
    const token = (await cookies()).get(recentCookie(key))?.value;
    if (!token) return { error: 'Abre el simulador desde el enlace privado de tu cita.' };
    await limit('payment-demo', 30, 900);
    const result = z.enum(['approved', 'pending', 'rejected', 'expired']).parse(data.get('result'));
    await settleDemoPayment(token, key, result);
  } catch (error) {
    return { error: errorMessage(error) };
  }
  redirect(`/pago/resultado?referencia=${id}`);
}

import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { z } from 'zod';
import { FlowPage } from '@/components/flow-page';
import { DemoPaymentForm } from '@/components/demo-payment-form';
import { effectiveStatus } from '@/lib/bookings';
import { recentCookie } from '@/lib/auth';
import { money } from '@/lib/dates';
import { demoMode } from '@/lib/demo-config';
import { demoPaymentAppointment } from '@/lib/payments';
import { simulate } from './actions';

export const metadata = { title: 'Pago de prueba', robots: { index: false, follow: false } };

export default async function DemoPayment({ params }: { params: Promise<{ id: string }> }) {
  if (!demoMode()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const token = (await cookies()).get(recentCookie(id))?.value;
  const appointment = token && await demoPaymentAppointment(token, id);
  if (!appointment) notFound();
  return <FlowPage>
    <h1>Pago de prueba</h1>
    <p className="lead">Simula el pago de {money(appointment.requiredCents)} MXN por {appointment.serviceName}. No se realizará ningún cargo.</p>
    {effectiveStatus(appointment, new Date()) === 'HELD'
      ? <DemoPaymentForm action={simulate.bind(null, id)}/>
      : <div className="actions"><Link className="button" href={`/pago/resultado?referencia=${id}`}>Ver resultado</Link></div>}
  </FlowPage>;
}

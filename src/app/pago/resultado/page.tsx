import { cookies } from 'next/headers';
import Link from 'next/link';
import { z } from 'zod';
import { recentCookie } from '@/lib/auth';
import { privateAppointment, effectiveStatus } from '@/lib/bookings';
import { appointmentLabels } from '@/lib/labels';
import { FlowPage } from '@/components/flow-page';
import { demoMode } from '@/lib/demo-config';
import { appointmentUrl } from '@/lib/app-url';

export const metadata = { title: 'Estado del pago', robots: { index: false, follow: false } };
export default async function Result({ searchParams }: { searchParams: Promise<{ referencia?: string }> }) {
  const reference = z.uuid().safeParse((await searchParams).referencia).data;
  const token = reference ? (await cookies()).get(recentCookie(reference))?.value : undefined;
  const current = token && process.env.DATABASE_URL ? await privateAppointment(token) : null;
  const appointment = current?.attempt?.id === reference ? current : null;
  const status = appointment ? effectiveStatus(appointment, new Date()) : null;
  const isDemo = demoMode();
  const rejected = status === 'HELD' && appointment?.paymentStatus === 'FAILED';
  return <FlowPage><h1>{rejected ? 'Pago rechazado' : status ? appointmentLabels[status] : 'Estado del pago'}</h1>
    <p className="lead">{rejected ? 'Puedes volver a intentar el pago mientras siga vigente el apartado.'
      : status === 'HELD' ? (isDemo ? 'El pago de prueba sigue pendiente. Puedes cambiar su estado desde el enlace de tu cita.'
        : 'Estamos esperando la confirmación de Mercado Pago. Revisa el estado desde el enlace de tu cita.')
      : status === 'CONFIRMED' ? 'Consulta los detalles de tu cita y el saldo, si aplica.'
      : 'Consulta el estado con el enlace privado de tu cita.'}</p>
    <div className="actions">{appointment && token ? <Link className="button" href={appointmentUrl(token)}>Ver mi cita</Link>
      : <Link href="/" className="button button-outline">Volver al inicio</Link>}</div>
  </FlowPage>;
}

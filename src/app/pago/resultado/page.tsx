import { db } from '@/lib/db';
import { securitySecret } from '@/lib/config';
import { fixedCompare, validToken } from '@/lib/security';
import { returnKey } from '@/lib/payment-security';
import { dateLabel, money, timeLabel } from '@/lib/dates';
import { ledger } from '@/lib/rules';
import { RefreshStatus } from '@/components/pro-status';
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
export default async function Result({ searchParams }: { searchParams: Promise<{ referencia?: string; consulta?: string }> }) {
  const query = await searchParams;
  const reference = z.uuid().safeParse(query.referencia).data;
  const token = reference ? (await cookies()).get(recentCookie(reference))?.value : undefined;
  const current = token && process.env.DATABASE_URL ? await privateAppointment(token) : null;
  let appointment = current?.attempt?.id === reference && reference ? current : null;
  const manage = appointment && token ? appointmentUrl(token) : undefined;
  // A return proof is independent of cookies and bound to the current guest nonce.
  // Ignore all payment IDs, statuses and other parameters supplied by the browser.
  if (!appointment && reference && typeof query.consulta === 'string' && validToken(query.consulta)) {
    const attempt = await db().paymentAttempt.findUnique({ where: { id: reference }, include: { appointment: { include: {
      barber: { select: { name: true } }, transactions: true, attempt: { include: { orders: { orderBy: { generation: 'desc' } } } },
    } } } });
    const nonce = attempt?.appointment.guestNonce;
    if (attempt?.flow === 'pro_orders' && nonce && fixedCompare(query.consulta, returnKey(securitySecret(), reference, nonce))) {
      appointment = attempt.appointment;
    }
  }
  const status = appointment ? effectiveStatus(appointment, new Date()) : null;
  const isDemo = demoMode();
  const totals = appointment && ledger(appointment.transactions, appointment.priceCents, status === 'HELD');
  const latest = appointment?.attempt?.orders[0];
  const rejected = status === 'HELD' && (latest ? latest.state === 'REJECTED' : appointment?.paymentStatus === 'FAILED');
  const probe = appointment?.attempt?.flow === 'pro_orders' && appointment.guestNonce
    ? { attempt: appointment.attempt.id, proof: returnKey(securitySecret(), appointment.attempt.id, appointment.guestNonce) } : undefined;
  return <FlowPage><h1>{rejected ? 'Pago rechazado' : status ? appointmentLabels[status] : 'Estado del pago'}</h1>
    <p className="lead" role="status">{appointment?.causedAttention || status === 'CANCELLED' || status === 'EXPIRED'
      ? 'Si pagaste, no vuelvas a pagar. Escríbenos con tu folio para revisar el movimiento y el horario.'
      : rejected ? 'El pago no se completó. Abre el enlace privado de tu cita para consultar las opciones disponibles.'
      : status === 'HELD' ? (isDemo ? 'El pago de prueba sigue pendiente. Puedes cambiar su estado desde el enlace de tu cita.'
        : 'Estamos verificando el pago con Mercado Pago. No vuelvas a pagar. El horario se libera al vencer el apartado.')
      : status === 'CONFIRMED' ? 'Tu cita está confirmada. Guarda el folio y el enlace privado.'
      : 'Consulta el estado con el enlace privado de tu cita.'}</p>
    {appointment && totals && <dl className="details-list">
      <div><dt>Folio</dt><dd>{appointment.reference}</dd></div>
      <div><dt>Servicio</dt><dd>{appointment.serviceName}</dd></div>
      <div><dt>Fecha y hora de Monterrey</dt><dd>{dateLabel(appointment.startsAt)} · {timeLabel(appointment.startsAt)}</dd></div>
      <div><dt>Importe pagado</dt><dd>{money(totals.paid)} MXN</dd></div>
      {status === 'CONFIRMED' && <div><dt>Saldo en el local</dt><dd>{money(totals.balance)} MXN</dd></div>}
      {status === 'HELD' && appointment.expiresAt && <div><dt>Apartado hasta</dt><dd>{timeLabel(appointment.expiresAt)}</dd></div>}
    </dl>}
    {status === 'HELD' && appointment?.expiresAt && <RefreshStatus probe={probe} until={+appointment.expiresAt}/>}
    <div className="actions">{manage ? <Link className="button" href={manage}>Ver mi cita</Link>
      : appointment ? <Link href="/ubicacion" className="button">Contactar a la barbería</Link>
      : <Link href="/" className="button button-outline">Volver al inicio</Link>}</div>
  </FlowPage>;
}

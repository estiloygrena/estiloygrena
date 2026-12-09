import { notFound } from 'next/navigation';
import { privateAppointment, effectiveStatus } from '@/lib/bookings';
import { validToken } from '@/lib/security';
import { appointmentLabels, paymentLabels } from '@/lib/labels';
import { addDays, dateLabel, dayKey, money, timeLabel } from '@/lib/dates';
import { ledger, customerWindow } from '@/lib/rules';
import { publicContent } from '@/lib/settings';
import { whatsapp } from '@/lib/brand';
import { FlowPage } from '@/components/flow-page';
import { ManageControls } from '@/components/manage-controls';
import { CopyLink } from '@/components/copy-link';
import { demoMode } from '@/lib/demo-config';
import { paymentAvailable } from '@/lib/config';
import { appointmentUrl } from '@/lib/app-url';

export const metadata = { title: 'Tu cita', robots: { index: false, follow: false } };
export default async function Appointment({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!validToken(token) || !process.env.DATABASE_URL) notFound();
  const [current, { settings }] = await Promise.all([privateAppointment(token), publicContent()]);
  if (!current) notFound();
  const now = new Date();
  const today = dayKey(now);
  const status = effectiveStatus(current, now);
  const totals = ledger(current.transactions, current.priceCents, status === 'HELD');
  const isConfirmed = status === 'CONFIRMED';
  return <FlowPage>
    <h1>{appointmentLabels[status]}</h1>
    <p className="lead">{status === 'HELD' && current.expiresAt
      ? `Tu horario está apartado hasta las ${timeLabel(current.expiresAt)}. La cita se confirma cuando se acredita el pago.`
      : status === 'EXPIRED' ? (demoMode() ? 'El horario de prueba ya se liberó.' : 'El horario ya se liberó. Si hiciste un pago, contacta a la barbería con tu folio.')
      : 'Guarda el enlace privado para consultar tu cita.'}</p>
    <dl className="details-list">
      <div><dt>Folio</dt><dd>{current.reference}</dd></div>
      <div><dt>Cliente</dt><dd>{current.customerName}</dd></div>
      <div><dt>Servicio</dt><dd>{current.serviceName} · {current.durationMinutes} min</dd></div>
      <div><dt>Barbero</dt><dd>{current.barber.name}</dd></div>
      <div><dt>Fecha</dt><dd>{dateLabel(current.startsAt)}</dd></div>
      <div><dt>Hora</dt><dd>{timeLabel(current.startsAt)}–{timeLabel(current.endsAt)}</dd></div>
      <div><dt>Total</dt><dd>{money(current.priceCents)} MXN</dd></div>
      <div><dt>Forma de pago</dt><dd>{current.attempt ? 'Pago en línea' : 'Pago en barbería'}</dd></div>
      <div><dt>Pago</dt><dd>{paymentLabels[totals.status]}</dd></div>
      <div><dt>Importe pagado</dt><dd>{money(totals.paid)} MXN</dd></div>
      {!['CANCELLED','EXPIRED'].includes(status) && <div><dt>Saldo pendiente</dt><dd>{money(totals.balance)} MXN</dd></div>}
      <div><dt>Dirección</dt><dd>{settings.address}</dd></div>
    </dl>
    <div className="actions">
      {isConfirmed && <a className="button" href={`/reservacion/${token}/calendario`}>Agregar al calendario</a>}
      <CopyLink href={appointmentUrl(token)}/>
      <a className="button button-outline" href={settings.directions}>Cómo llegar</a>
      {!demoMode() && <a className="text-link" href={whatsapp(settings.phone, `Hola, tengo una pregunta sobre mi cita ${current.reference}.`)}>Ayuda por WhatsApp</a>}
    </div>
    <hr className="divider"/>
    <ManageControls token={token} today={today} lastDay={addDays(today, settings.bookingHorizon)}
      canCancel={status === 'HELD' || isConfirmed && customerWindow(current.startsAt, now, settings.cancellationMinutes)}
      canReschedule={isConfirmed && settings.allowReschedule && customerWindow(current.startsAt, now, settings.rescheduleMinutes)}
      canPay={status === 'HELD' && paymentAvailable()} refund={totals.paid ? settings.paidCancellation : 'Se liberará el horario de tu cita.'}/>
  </FlowPage>;
}

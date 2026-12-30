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
import { ProStatus } from '@/components/pro-status';
import { CardCheckout } from '@/components/card-checkout';
import { calendarLinks } from '@/lib/calendar-links';
import { optedIn } from '@/lib/outbox';
import { returnKey } from '@/lib/payment-security';
import { canReconcile, paymentAvailable, securitySecret } from '@/lib/config';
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
  const links = calendarLinks(current, settings);
  const orders = current.attempt?.orders ?? [];
  const card = !demoMode() && current.attempt?.flow === 'orders' &&
    ['PENDING','SUBMITTED'].includes(orders[0]?.state) && canReconcile();
  return <FlowPage>
    <h1>{appointmentLabels[status]}</h1>
    <p className="lead">{status === 'HELD' && current.expiresAt
      ? `Tu horario está apartado hasta las ${timeLabel(current.expiresAt)}. La cita se confirma cuando se acredita el pago.`
      : status === 'EXPIRED' ? (demoMode() ? 'El horario de prueba ya se liberó.' : 'El horario ya se liberó. Si hiciste un pago, contacta a la barbería con tu folio.')
      : 'Guarda el enlace privado para consultar tu cita.'}</p>
    {status === 'HELD' && current.expiresAt && (current.attempt?.flow === 'pro_orders' ?
      <ProStatus probe={current.guestNonce ? { attempt: current.attempt.id,
          proof: returnKey(securitySecret(), current.attempt.id, current.guestNonce) } : undefined} token={token} generation={orders.length} state={orders[0]?.state} amount={current.requiredCents}
        serverNow={+now} until={+current.expiresAt} enabled={!current.causedAttention && settings.onlineEnabled && paymentAvailable()}/>
      : card ?
      <CardCheckout key={orders.length} guest={token}
        initial={orders[0]?.state ?? 'READY'} serverNow={+now} expires={+current.expiresAt} amount={current.requiredCents}/>
      : !demoMode() && current.attempt?.flow !== 'legacy' && <p className="notice">El pago en línea no está disponible. Si ya pagaste, contáctanos con tu folio.</p>)}
    {current.causedAttention && <p className="notice">Tu pago requiere revisión. No vuelvas a pagar. Contáctanos con tu folio.</p>}
    <dl className="details-list">
      <div><dt>Folio</dt><dd>{current.reference}</dd></div>
      <div><dt>Cliente</dt><dd>{current.customerName}</dd></div>
      <div><dt>Servicio</dt><dd>{current.serviceName} · {current.durationMinutes} min</dd></div>
      <div><dt>Barbero</dt><dd>{current.barber.name}</dd></div>
      <div><dt>Fecha</dt><dd>{dateLabel(current.startsAt)}</dd></div>
      <div><dt>Hora</dt><dd>{timeLabel(current.startsAt)}–{timeLabel(current.endsAt)}</dd></div>
      <div><dt>Total</dt><dd>{money(current.priceCents)} MXN</dd></div>
      <div><dt>Forma de pago</dt><dd>{current.attempt ? 'Pago en línea' : 'Pago en barbería'}</dd></div>
      <div><dt>Pago</dt><dd>{!current.attempt && totals.status === 'UNPAID' && isConfirmed ? 'Pago pendiente en establecimiento' : paymentLabels[totals.status]}</dd></div>
      <div><dt>Importe pagado</dt><dd>{money(totals.paid)} MXN</dd></div>
      {status === 'HELD' && <div><dt>Pagas hoy</dt><dd>{money(current.requiredCents)} MXN</dd></div>}
      {!['CANCELLED','EXPIRED'].includes(status) && <div><dt>{status === 'HELD' ? 'Saldo en el local' : 'Saldo pendiente'}</dt>
        <dd>{money(status === 'HELD' ? current.priceCents - current.requiredCents : totals.balance)} MXN</dd></div>}
      <div><dt>Dirección</dt><dd>{settings.address}</dd></div>
    </dl>
    {isConfirmed && <div className="actions">
      <a className="text-link" href={links.google} target="_blank" rel="noreferrer">Google Calendar</a>
      <a className="text-link" href={links.outlook} target="_blank" rel="noreferrer">Outlook</a>
      <span className="muted">Para Apple Calendar, descarga el archivo .ics</span>
    </div>}
    <div className="actions">
      {isConfirmed && <a className="button" href={`/reservacion/${token}/calendario`}>Agregar al calendario</a>}
      <CopyLink href={appointmentUrl(token)}/>
      <a className="button button-outline" href={settings.directions}>Cómo llegar</a>
      {!demoMode() && <a className="text-link" href={whatsapp(settings.phone, `Hola, tengo una pregunta sobre mi cita ${current.reference}.`)}>Ayuda por WhatsApp</a>}
    </div>
    <hr className="divider"/>
    <h2 id="administrar">Administrar mi cita</h2>
    <ManageControls consent={optedIn(current)} token={token} today={today} lastDay={addDays(today, settings.bookingHorizon)}
      canCancel={status === 'HELD' || isConfirmed && customerWindow(current.startsAt, now, settings.cancellationMinutes)}
      canReschedule={isConfirmed && settings.allowReschedule && customerWindow(current.startsAt, now, settings.rescheduleMinutes)}
      canPay={status === 'HELD' && (demoMode() && paymentAvailable() || current.attempt?.flow === 'legacy' && paymentAvailable() && settings.onlineEnabled &&
        !!current.attempt.checkoutUrl && !current.causedAttention && current.transactions.every(t => t.status === 'FAILED'))} refund={totals.paid ? settings.paidCancellation : 'Se liberará el horario de tu cita.'}/>
  </FlowPage>;
}

import { noticeLabels, type Notice } from '@/lib/templates';
import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { demoMode } from '@/lib/demo-config';
import { canReconcile } from '@/lib/config';
import { paymentProviderLabels } from '@/lib/labels';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { effectiveStatus } from '@/lib/bookings';
import { ledger } from '@/lib/rules';
import { dateLabel, timeLabel, dayKey, minuteLocal, money } from '@/lib/dates';
import { appointmentLabels, paymentLabels, transactionLabels } from '@/lib/labels';
import { AdminForm } from '@/components/admin-form';
import { AdminHeading, Field, HourSelect, Select, TextArea, save } from '@/components/admin-fields';
import { ContactFields } from '@/components/admin-appointment';
import { settings } from '@/lib/settings';

const states: Record<string, string> = {
  QUEUED: 'En cola', SENDING: 'En proceso', FAILED: 'Fallido', SENT: 'Enviado', DELIVERED: 'Entregado', READ: 'Leído',
  SKIPPED: 'Omitido', SUBMITTED: 'Por verificar', CAPTURED: 'Cobrado', REJECTED: 'Rechazado', PENDING: 'Pendiente',
  REVIEW: 'En revisión', CHARGEBACK: 'Contracargo',
};
const actions: Record<string, string> = {
  'appointment.create': 'Cita registrada', 'appointment.move': 'Horario actualizado', 'appointment.cancelled': 'Cancelación',
  'appointment.contact': 'Contacto actualizado', 'appointment.rotate': 'Enlace renovado', 'appointment.completed': 'Servicio completado',
  'appointment.service': 'Cambio de servicio', 'appointment.no_show': 'Inasistencia', 'order.submit': 'Solicitud de pago', 'order.captured': 'Cargo verificado',
  'order.pending': 'Pago pendiente', 'order.rejected': 'Pago rechazado', 'order.chargeback': 'Contracargo',
  'payment.refund.request': 'Reembolso solicitado', 'payment.refund.complete': 'Reembolso registrado',
  'payment.resolve': 'Pago revisado', 'payment.reconcile': 'Conciliación', 'payment.cash': 'Efectivo recibido',
  'notification.retry': 'Reintento de aviso', 'consent.withdraw': 'Baja de avisos',
};
export default async function AppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const current = await db().appointment.findUnique({ where: { id }, include: {
    changes: true, barber: true, attempt: { include: { orders: { orderBy: { generation: 'asc' } } } },
    jobs: { orderBy: { scheduledAt: 'desc' } }, transactions: { include: { refunds: true }, orderBy: { occurredAt: 'desc' } },
  } });
  if (!current) notFound();
  const [members, config, history, alternatives] = await Promise.all([
    db().barber.findMany({ where: { active: true, services: { some: { serviceId: current.serviceId } } }, orderBy: { name: 'asc' } }), settings(),
    db().adminAuditLog.findMany({ where: { targetId: id }, orderBy: { createdAt: 'desc' } }),
    db().service.findMany({ where: { active: true, id: { not: current.serviceId }, priceCents: { not: null },
      consultationOnly: false, barbers: { some: { barberId: current.barberId } } } }),
  ]);
  const status = effectiveStatus(current, new Date());
  const totals = ledger(current.transactions, current.priceCents, status === 'HELD');
  return <><AdminHeading title={current.customerName} description={`Folio ${current.reference} · ${appointmentLabels[status]}`}
    action={<Link href="/admin/citas" className="button button-outline">Todas las citas</Link>}/>
    <div className="admin-two">
      <section className="admin-card stack"><h2>Datos de la cita</h2>
        <dl className="details-list">
          <div><dt>Servicio</dt><dd>{current.serviceName} · {current.durationMinutes} min</dd></div>
          <div><dt>Barbero</dt><dd>{current.barber.name}</dd></div>
          <div><dt>Fecha y hora</dt><dd>{dateLabel(current.startsAt)} · {timeLabel(current.startsAt)}–{timeLabel(current.endsAt)}</dd></div>
          <div><dt>Origen</dt><dd>{current.source === 'WALK_IN' ? 'Sin cita previa' : current.source === 'ADMIN' ? 'Registro manual' : 'En línea'}</dd></div>
          <div><dt>Total</dt><dd>{money(current.priceCents)} MXN</dd></div>
          <div><dt>Pago</dt><dd>{paymentLabels[totals.status]} · {money(totals.paid)} MXN</dd></div>
          <div><dt>Reembolsado</dt><dd>{money(totals.refunds)} MXN</dd></div>
          <div><dt>Importe en disputa</dt><dd>{money(totals.disputed)} MXN</dd></div>
          <div><dt>Contracargos</dt><dd>{money(totals.reversed)} MXN</dd></div>
          {totals.paid > current.priceCents && <div><dt>A favor del cliente</dt><dd>{money(totals.paid - current.priceCents)} MXN</dd></div>}
          <div><dt>Saldo</dt><dd>{money(totals.balance)} MXN</dd></div>
          {current.cancellationReason && <div><dt>Motivo de cancelación</dt><dd>{current.cancellationReason}</dd></div>}
        </dl>
        {current.causedAttention && <div className="notice"><p>Esta cita requiere conciliación.</p>
          <AdminForm command="resolve" id={id}>
            {totals.disputed > 0 && <label className="check"><input type="checkbox" required name="resolveDispute"/>Verifiqué la resolución del reclamo en Mercado Pago.</label>}{save('Marcar como revisada')}</AdminForm></div>}
      </section>
      <section className="admin-card stack"><h2>Cliente y notas</h2>
        <AdminForm command="appointment-edit" id={id}><div className="stack"><ContactFields appointment={current}/>
          <TextArea name="internalNotes" label="Notas internas" value={current.internalNotes} maxLength={1500}/>{save()}</div></AdminForm>
      </section>
    </div>
    {status === 'CONFIRMED' && alternatives.length > 0 && <details className="admin-card admin-detail"><summary>Cambiar servicio</summary>
      <AdminForm command="appointment-service" id={id}>
        <input type="hidden" name="revision" value={current.calendarSequence}/>
        <Select name="replacement" label="Nuevo servicio para el mismo horario y barbero" options={alternatives.map(s => {
          const difference = s.priceCents! - totals.paid;
          return { id: s.id + '/' + s.priceCents, name: s.name + ' · ' + s.durationMinutes + ' min · ' + money(s.priceCents!) +
            (difference < 0 ? ' · A favor ' : ' · Saldo ') + money(Math.abs(difference)) };
        })}/>
        <p>Se conservan los pagos. El cambio no genera cargos ni reembolsos automáticos.</p>{save('Confirmar cambio de servicio')}
      </AdminForm>
    </details>}
    {status === 'CONFIRMED' && <details className="admin-card admin-detail"><summary>Cambiar horario o barbero</summary>
      <AdminForm command="appointment-move" id={id}><div className="stack">
        <div className="form-grid"><Field name="day" label="Fecha" value={dayKey(current.startsAt)} type="date" required/><HourSelect value={minuteLocal(current.startsAt)} interval={config.startIntervalMinutes}/>
          <Select name="barberId" label="Barbero" options={members} value={current.barberId} empty="Sin preferencia"/></div>{save('Guardar nuevo horario')}
      </div></AdminForm>
    </details>}
    {(status === 'CONFIRMED' || status === 'HELD') && <details className="admin-card admin-detail"><summary>Cambiar estado</summary>
      <AdminForm command="appointment-status" id={id}><div className="stack">
        <Select name="status" label="Acción" options={[
          { id: 'CANCELLED', name: 'Cancelar cita' }, ...(status === 'CONFIRMED' && current.startsAt <= new Date()
            ? [{ id: 'COMPLETED', name: 'Completar cita' }, { id: 'NO_SHOW', name: 'Marcar como no presentado' }] : []),
        ]}/><Field name="reason" label="Motivo (opcional)" maxLength={320}/>{save('Confirmar cambio')}
      </div></AdminForm>
    </details>}
    <section className="admin-card stack"><h2>Historial de pagos</h2>
      {current.changes.map(change => <p key={change.id}>Cambio de servicio · {String((change.before as unknown[])[1])} → {String((change.after as unknown[])[1])}</p>)}
      {current.attempt && <p>Importe original en línea · {money(current.attempt.amountCents)} MXN</p>}
      {current.attempt?.orders.map(row => <p key={row.id} className="muted">
        Intento {row.generation + 1} · {row.method === 'checkout_pro' ? 'Checkout Pro' : row.method === 'credit_card' ? 'Crédito' : 'Débito'} · {row.state === 'READY' ? 'Listo para pagar' : states[row.state]} · {row.providerId ?? 'Sin ID de orden'}
      </p>)}
      {current.attempt && canReconcile() && <AdminForm command="reconcile" id={id}>{save(demoMode() ? 'Conciliar pago de prueba' : 'Consultar Mercado Pago')}</AdminForm>}
      {['CONFIRMED','COMPLETED','NO_SHOW'].includes(status) && !current.causedAttention && totals.balance > 0 && <details className="control-details"><summary>Registrar pago en efectivo</summary>
        <AdminForm command="cash" id={id}><input type="hidden" name="baseline" value={totals.balance}/><div className="stack"><input type="hidden" name="key" value={randomUUID()}/>
          <Field name="amount" label="Importe en MXN" type="number" min=".01" max={totals.balance / 100} step=".01" value={totals.balance / 100} required/>{save('Registrar efectivo')}</div></AdminForm>
      </details>}
      {!current.transactions.length && <p>No hay pagos registrados.</p>}
      {current.transactions.map(item => {
        const pending = item.refunds.find(refund => !refund.completedAt);
        return <div className="admin-row" key={item.id}>
          <div><strong>{paymentProviderLabels[item.provider]} · {money(item.amountCents)}</strong>
            <p>{transactionLabels[item.status]} · {dateLabel(item.occurredAt)} · {timeLabel(item.occurredAt)}</p>
            {item.provider === 'MERCADO_PAGO' && <p>ID de pago {item.providerId}</p>}
            {item.refunds.map(r => <p key={r.id}>{r.completedAt ? dateLabel(r.completedAt) : 'Por verificar'} · Reembolso de {money(r.amountCents)}</p>)}
            {!!item.refundedCents && <p>Reembolsado {money(item.refundedCents)}</p>}</div>
          {canReconcile() && !item.disputed && item.provider === 'MERCADO_PAGO' && item.status === 'CAPTURED' && (pending || item.amountCents > item.refundedCents) &&
            <details className="control-details"><summary>{pending ? 'Reintentar reembolso' : 'Emitir reembolso'}</summary>
              <AdminForm command="refund" id={item.id}><input type="hidden" name="baseline" value={item.refundedCents}/><div className="stack"><input type="hidden" name="key" value={pending?.id ?? randomUUID()}/>
                <Field name="amount" label="Importe en MXN" value={pending ? pending.amountCents / 100 : undefined} type="number" min=".01"
                  max={(pending?.amountCents ?? item.amountCents - item.refundedCents) / 100} step=".01" required/>
                <label className="check"><input type="checkbox" name="confirmRefund" required/>Confirmo el importe y autorizo el reembolso.</label>
                {save('Confirmar reembolso en Mercado Pago')}</div></AdminForm>
            </details>}
        </div>;
      })}
    </section>
    <section className="admin-card stack">
      <h2>Avisos por WhatsApp</h2>
      <p>{current.withdrawnAt ? 'Permiso retirado' : current.consentAt ? 'Autorizado el ' + dateLabel(current.consentAt) : 'Sin autorización del cliente'}</p>
      {current.jobs.map(job => <div className="admin-row" key={job.id}>
        <div><strong>{noticeLabels[job.kind as Notice]} · {job.business ? 'Equipo' : 'Cliente'}</strong>
          <p>{dateLabel(job.scheduledAt)} · {timeLabel(job.scheduledAt)} · {states[job.status]} · Intentos {job.attempts}</p>
          {job.lastError && <p>{job.lastError}</p>}</div>
        {job.status === 'FAILED' && <AdminForm command="notice-retry" id={job.id}>{save('Reintentar envío')}</AdminForm>}
      </div>)}
    </section>
    <section className="admin-card stack"><h2>Historial de la cita</h2>
      <p>{dateLabel(current.createdAt)} · {timeLabel(current.createdAt)} · Registro inicial</p>
      {history.map(row => <p key={row.id}>{dateLabel(row.createdAt)} · {timeLabel(row.createdAt)} · {actions[row.action] ?? 'Actualización'}</p>)}
      <details className="control-details"><summary>Reemplazar el enlace privado</summary>
        <AdminForm command="rotate-link" id={id}>{save('Revocar enlace anterior y generar uno nuevo')}</AdminForm>
      </details>
    </section>
  </>;
}

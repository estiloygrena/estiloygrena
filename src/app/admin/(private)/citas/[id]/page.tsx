import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { demoMode } from '@/lib/demo-config';
import { paymentAvailable } from '@/lib/config';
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

export default async function AppointmentPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const current = await db().appointment.findUnique({ where: { id }, include: {
    barber: true, attempt: true, transactions: { include: { refunds: true }, orderBy: { occurredAt: 'desc' } },
  } });
  if (!current) notFound();
  const [members, config] = await Promise.all([
    db().barber.findMany({ where: { active: true, services: { some: { serviceId: current.serviceId } } }, orderBy: { name: 'asc' } }), settings(),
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
          <div><dt>Saldo</dt><dd>{money(totals.balance)} MXN</dd></div>
          {current.cancellationReason && <div><dt>Motivo de cancelación</dt><dd>{current.cancellationReason}</dd></div>}
        </dl>
        {current.causedAttention && <div className="notice"><p>Esta cita requiere conciliación.</p>
          <AdminForm command="resolve" id={id}>{save('Marcar como revisada')}</AdminForm></div>}
      </section>
      <section className="admin-card stack"><h2>Cliente y notas</h2>
        <AdminForm command="appointment-edit" id={id}><div className="stack"><ContactFields appointment={current}/>
          <TextArea name="internalNotes" label="Notas internas" value={current.internalNotes} maxLength={1500}/>{save()}</div></AdminForm>
      </section>
    </div>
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
      {current.attempt && paymentAvailable() && <AdminForm command="reconcile" id={id}>{save(demoMode() ? 'Conciliar pago de prueba' : 'Consultar Mercado Pago')}</AdminForm>}
      {['CONFIRMED','COMPLETED','NO_SHOW'].includes(status) && totals.balance > 0 && <details className="control-details"><summary>Registrar pago en efectivo</summary>
        <AdminForm command="cash" id={id}><div className="stack"><input type="hidden" name="key" value={randomUUID()}/>
          <Field name="amount" label="Importe en MXN" type="number" min=".01" max={totals.balance / 100} step=".01" value={totals.balance / 100} required/>{save('Registrar efectivo')}</div></AdminForm>
      </details>}
      {!current.transactions.length && <p>No hay pagos registrados.</p>}
      {current.transactions.map(item => {
        const pending = item.refunds.find(refund => !refund.completedAt);
        return <div className="admin-row" key={item.id}>
          <div><strong>{paymentProviderLabels[item.provider]} · {money(item.amountCents)}</strong>
            <p>{transactionLabels[item.status]} · {dateLabel(item.occurredAt)} · {timeLabel(item.occurredAt)}</p>
            {item.provider === 'MERCADO_PAGO' && <p>ID de pago {item.providerId}</p>}
            {!!item.refundedCents && <p>Reembolsado {money(item.refundedCents)}</p>}</div>
          {paymentAvailable() && item.provider === 'MERCADO_PAGO' && item.status === 'CAPTURED' && (pending || item.amountCents > item.refundedCents) &&
            <details className="control-details"><summary>{pending ? 'Reintentar reembolso' : 'Emitir reembolso'}</summary>
              <AdminForm command="refund" id={item.id}><div className="stack"><input type="hidden" name="key" value={pending?.id ?? randomUUID()}/>
                <Field name="amount" label="Importe en MXN" value={pending ? pending.amountCents / 100 : undefined} type="number" min=".01"
                  max={(pending?.amountCents ?? item.amountCents - item.refundedCents) / 100} step=".01" required/>
                {save('Confirmar reembolso en Mercado Pago')}</div></AdminForm>
            </details>}
        </div>;
      })}
    </section>
  </>;
}

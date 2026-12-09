import Link from 'next/link';
import { randomUUID } from 'node:crypto';
import { AdminForm } from './admin-form';
import { Check, Field, TextArea, save } from './admin-fields';
import { appointmentLabels, paymentLabels } from '@/lib/labels';
import { dateLabel, timeLabel, money, dayKey } from '@/lib/dates';
import type { Appointment } from '@/generated/prisma/client';
import { ManualSlotFields } from './manual-slot-fields';

export function ContactFields({ appointment }: { appointment?: Appointment }) {
  return <div className="form-grid">
    <Field name="customerName" label="Nombre del cliente" value={appointment?.customerName} required maxLength={100}/>
    <Field name="phone" label="Teléfono" value={appointment?.phone} type="tel" required maxLength={22}/>
    <Field name="email" label="Correo (opcional)" value={appointment?.email} type="email" maxLength={150}/>
    <TextArea name="notes" label="Notas de la cita" value={appointment?.notes ?? ''}/>
  </div>;
}

export function ManualBooking({ services, barbers, date, interval, service, barber, minute }: {
  services: { id: string; name: string }[]; barbers: { id: string; name: string }[];
  date?: string; interval: number; service?: string; barber?: string; minute?: number;
}) {
  return <section className="admin-card stack"><h2>Nueva cita</h2>
    {!services.length ? <p>Agrega un servicio activo con precio y un barbero asignado para registrar una cita.</p>
      : <AdminForm command="appointment-new"><div className="stack">
        <input type="hidden" name="key" value={randomUUID()}/>
        <ManualSlotFields services={services} barbers={barbers} date={date ?? dayKey()} today={dayKey()} interval={interval}
          initialService={service} initialBarber={barber} initialMinute={minute}/>
        <ContactFields/>
        <Check name="walkIn" label="Registrar llegada sin cita"/>
        {save('Registrar cita')}
      </div></AdminForm>}
  </section>;
}
export function AppointmentRows({ items, hideDate = false }: { items: (Appointment & { barber: { name: string } })[]; hideDate?: boolean }) {
  if (!items.length) return <p className="muted">No hay citas para mostrar.</p>;
  return <div className="admin-table" role="table" aria-label="Citas">
    <div role="row" className="admin-table-header"><span role="columnheader">Fecha y hora</span><span role="columnheader">Cliente y servicio</span><span role="columnheader">Barbero</span><span role="columnheader">Estado</span></div>
    {items.map(item => {
      const status = item.status === 'HELD' && item.expiresAt && item.expiresAt <= new Date() ? 'EXPIRED' : item.status;
      return <div role="row" className="admin-table-row" key={item.id}>
        <div role="cell">{!hideDate && <span>{dateLabel(item.startsAt)}<br/></span>}{timeLabel(item.startsAt)}–{timeLabel(item.endsAt)}</div>
        <div role="cell"><Link className="admin-item-link" href={`/admin/citas/${item.id}`}>{item.customerName}</Link><br/>{item.serviceName} · {money(item.priceCents)}</div>
        <div role="cell">{item.barber.name}</div><div role="cell">{appointmentLabels[status]}<br/><span className="muted">{paymentLabels[item.paymentStatus]}</span></div>
      </div>;
    })}
  </div>;
}

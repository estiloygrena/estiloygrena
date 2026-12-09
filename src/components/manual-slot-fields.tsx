'use client';

import { useState } from 'react';
import { Calendar, type Selection } from './calendar';
import { addDays, formatMinute } from '@/lib/dates';

type Choice = { id: string; name: string };
export function ManualSlotFields({ services, barbers, date, today, interval, initialService, initialBarber, initialMinute }: {
  services: Choice[]; barbers: Choice[]; date: string; today: string; interval: number;
  initialService?: string; initialBarber?: string; initialMinute?: number;
}) {
  const [service, setService] = useState(initialService ?? '');
  const [barber, setBarber] = useState(initialBarber ?? '');
  const [selection, select] = useState<Selection>({ day: date, minute: initialMinute });
  const [calendar, showCalendar] = useState(false);
  return <>
    <div className="form-grid">
      <label className="field">Servicio<select name="serviceId" required value={service} onChange={event => {
        setService(event.target.value); select({ day: selection.day });
      }}><option value="">Selecciona un servicio</option>
        {services.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="field">Barbero<select name="barberId" value={barber} onChange={event => {
        setBarber(event.target.value); select({ day: selection.day });
      }}><option value="">Sin preferencia</option>
        {barbers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="field">Fecha<input name="day" type="date" required value={selection.day} onChange={event => {
        select({ day: event.target.value });
      }}/></label>
      <label className="field">Hora de inicio<select name="minute" required value={selection.minute ?? ''} onChange={event => {
        select({ day: selection.day, minute: event.target.value === '' ? undefined : Number(event.target.value) });
      }}><option value="">Selecciona una hora</option>
        {Array.from({ length: 1440 / interval }, (_, index) => index * interval).map(value =>
          <option key={value} value={value}>{formatMinute(value)}</option>)}
      </select></label>
    </div>
    <details className="control-details" onToggle={event => showCalendar(event.currentTarget.open)}>
      <summary>Consultar horarios disponibles</summary>
      {!service && <p className="muted">Selecciona un servicio para consultar su disponibilidad.</p>}
      {calendar && service && <Calendar key={`${service}:${barber}`} service={service} barber={barber} today={today}
        lastDay={addDays(today, 366)} admin value={selection.day ? selection : null} onChange={value => select(value ?? { day: selection.day })}/>}
    </details>
  </>;
}

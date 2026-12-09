'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { Calendar, type Selection } from './calendar';
import { atLocal, dateLabel, formatMinute } from '@/lib/dates';
import type { BookingOption } from '@/lib/public-booking';

export function AvailabilityPicker({ options, today, lastDay, catalogOnly, open = false }: {
  options: BookingOption[]; today: string; lastDay: string; catalogOnly: boolean; open?: boolean;
}) {
  const [serviceId, setServiceId] = useState(options[0]?.id ?? '');
  const [barber, setBarber] = useState('');
  const [slot, setSlot] = useState<Selection | null>(null);
  const id = useId();
  const service = options.find(item => item.id === serviceId);

  if (!service) return <div className="availability-empty">
    <p>{catalogOnly ? 'La agenda de prueba requiere la base de datos local.' : open
      ? 'Por ahora no hay servicios disponibles para reservar.' : 'Las reservaciones en línea están cerradas por ahora.'}</p>
    <Link href="/reservar" className="text-link">Ir a reservaciones</Link>
  </div>;

  const query = slot?.minute === undefined ? undefined : new URLSearchParams({
    servicio: serviceId, ...(barber ? { barbero: barber } : {}), fecha: slot.day, hora: String(slot.minute),
  });

  return <div className="availability-picker">
    <div className="availability-options">
      <div className="field"><label htmlFor={`${id}-servicio`}>Servicio</label><select id={`${id}-servicio`} value={serviceId} onChange={event => {
        setServiceId(event.target.value); setBarber(''); setSlot(null);
      }}>{options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></div>
      <div className="field"><label htmlFor={`${id}-barbero`}>Barbero</label><select id={`${id}-barbero`} value={barber} onChange={event => {
        setBarber(event.target.value); setSlot(null);
      }}>
        <option value="">Sin preferencia</option>
        {service.barbers.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select></div>
    </div>
    <Calendar key={`${serviceId}:${barber}`} today={today} lastDay={lastDay} service={serviceId} barber={barber} value={slot} onChange={setSlot}/>
    <div className="availability-summary">
      <p aria-live="polite">{slot?.minute !== undefined
        ? <><strong>{service.name}</strong>{barber && <> · {service.barbers.find(person => person.id === barber)?.name}</>}
            <br/>{dateLabel(atLocal(slot.day, slot.minute))} · {formatMinute(slot.minute)}</>
        : 'Selecciona una fecha y una hora para continuar.'}</p>
      {query ? <Link className="button" href={`/reservar?${query}`} prefetch={false}>Continuar a la reservación</Link>
        : <button className="button" type="button" disabled>Continuar a la reservación</button>}
    </div>
  </div>;
}

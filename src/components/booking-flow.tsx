'use client';

import { useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { motion, useReducedMotion } from 'motion/react';
import { Calendar, type Selection } from './calendar';
import { atLocal, dateLabel, formatMinute, money } from '@/lib/dates';
import type { BookingOption, BookingPreset } from '@/lib/public-booking';

type Person = { customerName: string; phone: string; email: string; notes: string };
const stepNames = ['Servicio', 'Fecha y hora', 'Contacto', 'Revisión'];
const subscribeToHydration = () => () => {};
function cancellationText(minutes: number) {
  if (minutes === 0) return 'Puedes cancelar antes de que empiece la cita.';
  const format = (value: number, unit: 'day' | 'hour' | 'minute') => new Intl.NumberFormat('es-MX', { style: 'unit', unit, unitDisplay: 'long' }).format(value);
  const notice = minutes % 1440 === 0 ? format(minutes / 1440, 'day') : minutes % 60 === 0 ? format(minutes / 60, 'hour') : format(minutes, 'minute');
  return `Puedes cancelar hasta ${notice} antes de la cita.`;
}

export function BookingFlow({ options, preset, today, lastDay, cancellation, address, paidCancellation, demo }: {
  options: BookingOption[]; preset: BookingPreset; today: string; lastDay: string; cancellation: number; address: string;
  paidCancellation: string; demo: boolean;
}) {
  const interactive = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const preferred = options.find(item => item.id === preset.serviceId);
  const [step, setStep] = useState(preset.slot?.minute !== undefined ? 2 : preset.changed ? 1 : 0);
  const [serviceId, select] = useState(preferred?.id ?? '');
  const [barber, setBarber] = useState(preset.barberId ?? '');
  const [slot, setSlot] = useState<Selection | null>(preset.slot ?? null);
  const [method, setMethod] = useState<'online' | 'shop'>(preferred && !preferred.shop ? 'online' : 'shop');
  const [changed, setChanged] = useState(Boolean(preset.changed));
  const [agree, setAgree] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ message: string; code?: string }>();
  const [contact, setContact] = useState<Person>();
  const request = useRef<{ key: string; serialized: string } | null>(null);
  const inFlight = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const reduced = useReducedMotion();
  const { register, handleSubmit, formState: { errors } } = useForm<Person>({ defaultValues: { customerName: '', phone: '', email: '', notes: '' } });
  const service = options.find(item => item.id === serviceId);
  const choose = (id: string) => {
    select(id); setBarber(''); setSlot(null); setAgree(false); setChanged(false);
    setMethod(options.find(option => option.id === id)?.shop ? 'shop' : 'online');
  };
  const go = (next: number) => {
    setStep(next); setError(undefined);
    requestAnimationFrame(() => title.current?.focus());
  };
  async function submit() {
    if (inFlight.current || !agree || !service || slot?.minute === undefined || !contact) return;
    inFlight.current = true;
    setSending(true); setError(undefined);
    const data = { ...contact, day: slot.day, minute: slot.minute, serviceId, barberId: barber || undefined,
      method, termsAccepted: true, expectedPrice: service.price, expectedDue: method === 'online' ? service.due : 0 };
    const serialized = JSON.stringify(data);
    if (request.current?.serialized !== serialized) request.current = { key: crypto.randomUUID(), serialized };
    try {
      const result = await fetch('/api/reservas', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30_000), body: JSON.stringify({ ...data, key: request.current.key }) });
      const response = await result.json();
      if (!result.ok) {
        setError({ message: response.error || 'No se pudo agendar la cita.', code: response.code });
        return;
      }
      window.location.assign(response.checkout ?? response.manage);
    } catch {
      setError({ message: 'No pudimos confirmar el estado de tu cita. Intenta de nuevo para consultar la misma solicitud.' });
    } finally {
      inFlight.current = false; setSending(false);
    }
  }
  return <>
    <ol className="flow-step" aria-label="Pasos de la reservación">{stepNames.map((name, i) =>
      <li key={name} aria-current={step === i ? 'step' : undefined}>{i + 1}. {name}</li>)}</ol>
    <motion.div key={step} inert={!interactive} initial={{ opacity: reduced ? 1 : .65 }} animate={{ opacity: 1 }} transition={{ duration: .15 }}>
      {step === 0 && <>
        <h2 ref={title} tabIndex={-1}>Elige un servicio</h2>
        <div className="choices" role="group" aria-label="Servicios">{options.map(item => <label key={item.id} className="choice">
          <input type="radio" name="service" value={item.id} checked={serviceId === item.id} onChange={() => choose(item.id)}/>
          <span><strong>{item.name}</strong><small>{money(item.price)} MXN · {item.duration} min{item.description ? ` · ${item.description}` : ''}</small></span>
        </label>)}</div>
        {service && <label className="field">Elige a tu barbero<select value={barber} onChange={e => { setBarber(e.target.value); setSlot(null); }}>
          <option value="">Sin preferencia</option>{service.barbers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
        <div className="flow-controls"><button type="button" className="button" disabled={!service} onClick={() => {
          if (service && !service.shop && method === 'shop') setMethod('online');
          go(1);
        }}>Continuar</button></div>
      </>}
      {step === 1 && service && <>
        <h2 ref={title} tabIndex={-1}>Selecciona un día</h2>
        {changed && <p className="notice" role="status">Revisa la disponibilidad y elige un horario para tu cita.</p>}
        <Calendar today={today} lastDay={lastDay} service={service.id} barber={barber} value={slot} onChange={value => {
          setSlot(value); setChanged(false);
        }}/>
        <div className="flow-controls"><button className="button button-outline" onClick={() => go(0)}>Atrás</button><button className="button" disabled={slot?.minute === undefined} onClick={() => go(2)}>Continuar</button></div>
      </>}
      {step === 2 && <form onSubmit={event => {
        void handleSubmit(values => { setContact(values); go(3); })(event);
      }}>
        <h2 ref={title} tabIndex={-1}>Tus datos de contacto</h2>
        {service && slot?.minute !== undefined && <p className="contact-summary">
          {service.name} · {dateLabel(atLocal(slot.day, slot.minute))} · {formatMinute(slot.minute)}
          {barber && <> · {service.barbers.find(person => person.id === barber)?.name}</>}
        </p>}
        <div className="form-grid" style={{ marginTop: 14 }}>
          <label className="field">Nombre<input autoComplete="name" maxLength={100} aria-invalid={Boolean(errors.customerName)} aria-describedby={errors.customerName ? 'name-error' : undefined}
            {...register('customerName', { validate: text => text.trim().length >= 2 || 'Escribe tu nombre.' })}/>
            {errors.customerName && <span className="field-error" id="name-error">{errors.customerName.message}</span>}</label>
          <label className="field">Teléfono<input type="tel" autoComplete="tel" maxLength={22} aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? 'tel-error' : undefined}
            {...register('phone', { validate: value => /^\+?\d{10,15}$/.test(value.trim().replace(/[^+\d]/g, '')) || 'Escribe un teléfono válido.' })}/>
            {errors.phone && <span className="field-error" id="tel-error">{errors.phone.message}</span>}</label>
          <label className="field">Correo (opcional)<input type="email" autoComplete="email" maxLength={150} {...register('email')}/></label>
          <label className="field span-all">Notas para tu cita (opcional)<textarea maxLength={500} {...register('notes')}/></label>
        </div>
        <div className="flow-controls"><button type="button" className="button button-outline" onClick={() => go(1)}>Atrás</button><button className="button" type="submit">Revisar cita</button></div>
      </form>}
      {step === 3 && service && slot?.minute !== undefined && <>
        <h2 ref={title} tabIndex={-1}>Revisa tu cita</h2>
        <dl className="details-list">
          <div><dt>Servicio</dt><dd>{service.name} · {service.duration} min</dd></div>
          <div><dt>Barbero</dt><dd>{service.barbers.find(item => item.id === barber)?.name ?? 'Sin preferencia'}</dd></div>
          <div><dt>Fecha y hora</dt><dd>{dateLabel(atLocal(slot.day, slot.minute))} · {formatMinute(slot.minute)}</dd></div>
          <div><dt>Dirección</dt><dd>{address}</dd></div>
          <div><dt>Contacto</dt><dd>{contact?.customerName} · {contact?.phone}</dd></div>
          <div><dt>Total</dt><dd>{money(service.price)} MXN</dd></div>
          {method === 'online' && <><div><dt>Pago en línea</dt><dd>{money(service.due)} MXN</dd></div><div><dt>Saldo en barbería</dt><dd>{money(service.price - service.due)} MXN</dd></div></>}
        </dl>
        <div className="choices" role="group" aria-label="Forma de pago">
          {service.shop && <label className="choice"><input type="radio" name="method" checked={method === 'shop'} onChange={() => setMethod('shop')}/> Pagar en la barbería</label>}
          {service.online && <label className="choice"><input type="radio" name="method" checked={method === 'online'} onChange={() => setMethod('online')}/> {demo ? 'Simular pago en línea' : 'Pagar con Mercado Pago'}</label>}
        </div>
        <p className="muted">{cancellationText(cancellation)} {method === 'online' && paidCancellation}</p>
        <label className="check"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)}/>
          <span>Acepto los <Link className="underline" target="_blank" rel="noopener" href="/terminos">términos de reservación</Link> y leí el <Link className="underline" target="_blank" rel="noopener" href="/privacidad">aviso de privacidad</Link>.</span></label>
        {error && <div className="notice">
          <p role="alert">{error.message}</p>
          {error.code === 'slot-unavailable' && <button type="button" className="text-link" onClick={() => {
            setSlot(slot ? { day: slot.day } : null); setAgree(false); go(1);
          }}>Elegir otro horario</button>}
          {error.code === 'offer-changed' && <button type="button" className="text-link" onClick={() => window.location.reload()}>Cargar servicios actualizados</button>}
        </div>}
        <div className="flow-controls"><button className="button button-outline" disabled={sending} onClick={() => go(2)}>Atrás</button><button className="button" onClick={submit} disabled={!agree || sending}>{sending ? 'Guardando…' : method === 'online' ? 'Continuar al pago' : 'Confirmar cita'}</button></div>
      </>}
    </motion.div>
  </>;
}

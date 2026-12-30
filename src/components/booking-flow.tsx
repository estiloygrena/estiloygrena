'use client';

import { useRef, useState, useSyncExternalStore } from 'react';
import { normalizePhone } from '@/lib/phone';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { motion, useReducedMotion } from 'motion/react';
import { Calendar, type Selection } from './calendar';
import { atLocal, dateLabel, formatMinute, money } from '@/lib/dates';
import type { BookingOption, BookingPreset } from '@/lib/public-booking';

type Person = { customerName: string; phone: string; email: string; notes: string };
const stepNames = ['Servicio', 'Fecha y hora', 'Datos personales', 'Revisión y pago'];
const subscribeToHydration = () => () => {};
function cancellationText(minutes: number, verb = 'cancelar') {
  if (minutes === 0) return `Puedes ${verb} antes de que empiece la cita.`;
  const format = (value: number, unit: 'day' | 'hour' | 'minute') => new Intl.NumberFormat('es-MX', { style: 'unit', unit, unitDisplay: 'long' }).format(value);
  const notice = minutes % 1440 === 0 ? format(minutes / 1440, 'day') : minutes % 60 === 0 ? format(minutes / 60, 'hour') : format(minutes, 'minute');
  return `Puedes ${verb} hasta ${notice} antes de la cita.`;
}

export function BookingFlow({ hold, options, preset, today, lastDay, cancellation, reschedule, address, consent, paidCancellation, demo }: {
  hold: number; address: string; consent: boolean; reschedule: number | null;
  options: BookingOption[]; preset: BookingPreset; today: string; lastDay: string; cancellation: number; paidCancellation: string; demo: boolean;
}) {
  const router = useRouter();
  const interactive = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const preferred = options.find(item => item.id === preset.serviceId);
  const [step, setStep] = useState(preset.slot?.minute !== undefined ? 2 : preset.changed ? 1 : 0);
  const [serviceId, select] = useState(preferred?.id ?? '');
  const [barber, setBarber] = useState(preset.barberId ?? '');
  const [slot, setSlot] = useState<Selection | null>(preset.slot ?? null);
  const [method, setMethod] = useState<'online' | 'shop' | 'full'>(preferred && !preferred.shop ? preferred.online ? 'online' : 'full' : 'shop');
  const [changed, setChanged] = useState(Boolean(preset.changed));
  const [whatsappConsent, optIn] = useState(false);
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
  const due = method === 'shop' ? 0 : method === 'full' ? service?.price ?? 0 : service?.due ?? 0;
  const choose = (id: string) => {
    select(id); setBarber(''); setSlot(null); setAgree(false); setChanged(false);
    const option = options.find(item => item.id === id);
    setMethod(option?.shop ? 'shop' : option?.online ? 'online' : 'full');
  };
  const go = (next: number) => {
    setStep(next); setError(undefined);
    requestAnimationFrame(() => title.current?.focus());
  };
  async function submit() {
    if (inFlight.current || !agree || !service || slot?.minute === undefined || !contact) return;
    if (due && !demo && !contact.email) {
      setError({ message: 'Para pagar en línea, regresa a tus datos y agrega tu correo.' });
      return;
    }
    inFlight.current = true;
    setSending(true); setError(undefined);
    const data = { ...contact, whatsappConsent, day: slot.day, minute: slot.minute, serviceId, barberId: barber || undefined,
      method, termsAccepted: true, expectedPrice: service.price, expectedDue: due };
    const serialized = JSON.stringify(data);
    if (request.current?.serialized !== serialized) request.current = { key: crypto.randomUUID(), serialized };
    try {
      const result = await fetch('/api/reservas', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(30_000), body: JSON.stringify({ ...data, key: request.current.key }) });
      const response = await result.json();
      if (!result.ok) {
        if (response.code === 'offer-changed') setAgree(false);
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
          if (service && !service.shop && method === 'shop') setMethod(service.online ? 'online' : 'full');
          go(1);
        }}>Continuar</button></div>
      </>}
      {step === 1 && service && <>
        <h2 ref={title} tabIndex={-1}>Selecciona un día</h2>
        <p className="contact-summary">{service.name} · {service.duration} min · {money(service.price)} MXN</p>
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
            {...register('phone', { validate: value => !!normalizePhone(value) || 'Escribe un teléfono válido. Para otro país, incluye el prefijo internacional.' })}/>
            {errors.phone && <span className="field-error" id="tel-error">{errors.phone.message}</span>}</label>
          <label className="field">Correo {service && (service.online || service.full) && !demo ? '(necesario para pagar en línea)' : '(opcional)'}<input type="email" autoComplete="email" maxLength={150} {...register('email')}/></label>
          <label className="field span-all">Notas para tu cita (opcional)<textarea maxLength={500} {...register('notes')}/></label>
        </div>
        {consent && <label className="check"><input type="checkbox" checked={whatsappConsent} onChange={e => optIn(e.target.checked)}/>
          Quiero recibir por WhatsApp avisos de esta cita, pagos y recordatorios. Es opcional y puedo darme de baja en cualquier momento.</label>}
        <div className="flow-controls"><button type="button" className="button button-outline" onClick={() => go(1)}>Atrás</button><button className="button" type="submit">Revisar cita</button></div>
      </form>}
      {step === 3 && service && slot?.minute !== undefined && <>
        <h2 ref={title} tabIndex={-1}>Revisa tu cita</h2>
        <dl className="details-list">
          <div><dt>Servicio</dt><dd>{service.name} · {service.duration} min</dd></div>
          <div><dt>Barbero</dt><dd>{service.barbers.find(item => item.id === barber)?.name ?? 'Sin preferencia'}</dd></div>
          <div><dt>Fecha y hora de Monterrey</dt><dd>{dateLabel(atLocal(slot.day, slot.minute))} · {formatMinute(slot.minute)}</dd></div>
          <div><dt>Dirección</dt><dd>{address}</dd></div>
          <div><dt>Contacto</dt><dd>{contact?.customerName} · {contact?.phone}</dd></div>
          <div><dt>Total</dt><dd>{money(service.price)} MXN</dd></div>
          <div aria-live="polite"><dt>Pagas hoy</dt><dd>{money(due)} MXN</dd></div>
          <div><dt>Saldo en el local</dt><dd>{money(service.price - due)} MXN</dd></div>
        </dl>
        <div className="choices" role="radiogroup" aria-label="Forma de pago">
          {service.shop && <label className="choice"><input type="radio" name="method" disabled={sending} checked={method === 'shop'}
            onChange={() => { setMethod('shop'); setAgree(false); setError(undefined); }}/> Pagar en el local</label>}
          {service.online && <label className="choice"><input type="radio" name="method" disabled={sending} checked={method === 'online'}
            onChange={() => { setMethod('online'); setAgree(false); setError(undefined); }}/>
            {demo ? 'Simular pago en línea' : service.due < service.price ? 'Pagar anticipo' : 'Pagar el total'} · {money(service.due)} MXN</label>}
          {service.full && <label className="choice"><input type="radio" name="method" disabled={sending} checked={method === 'full'}
            onChange={() => { setMethod('full'); setAgree(false); setError(undefined); }}/> Pagar el total · {money(service.price)} MXN</label>}
        </div>
        {due > 0 && <p className="hold-notice" role="status">Apartamos tu horario por hasta {hold} minutos o hasta el inicio de tu cita, lo que ocurra primero.
          {demo ? ' Es una simulación.' : ' Verás la hora límite antes de ir a Mercado Pago.'} Confirmamos tu cita cuando se acredite el pago.</p>}
        <p className="muted">{cancellationText(cancellation, reschedule === cancellation ? 'cancelar o cambiar el horario' : 'cancelar')} {reschedule === null ? 'Para cambiar tu cita, contáctanos.' : reschedule !== cancellation && cancellationText(reschedule, 'cambiar el horario')} {due > 0 && paidCancellation}</p>
        <label className="check"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)}/>
          <span>Acepto los <Link className="underline" target="_blank" rel="noopener" href="/terminos">términos de reservación</Link> y leí el <Link className="underline" target="_blank" rel="noopener" href="/privacidad">aviso de privacidad</Link>.</span></label>
        {error && <div className="notice">
          <p role="alert">{error.message}</p>
          {error.code === 'slot-unavailable' && <button type="button" className="text-link" onClick={() => {
            setSlot(slot ? { day: slot.day } : null); setAgree(false); go(1);
          }}>Elegir otro horario</button>}
          {error.code === 'offer-changed' && <button type="button" className="text-link" onClick={() => { setSlot(null); select(''); setAgree(false); go(0); router.refresh(); }}>Cargar servicios actualizados</button>}
        </div>}
        <div className="flow-controls review-actions"><button className="button button-outline" disabled={sending} onClick={() => go(2)}>Atrás</button><button className="button" onClick={submit} disabled={!agree || sending}>{sending ? 'Guardando…' : due > 0 ? demo ? 'Continuar al pago' : 'Apartar y pagar ' + money(due) + ' MXN' : 'Confirmar cita · $0 hoy'}</button></div>
      </>}
    </motion.div>
  </>;
}

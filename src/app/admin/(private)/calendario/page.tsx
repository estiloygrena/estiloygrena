import Link from 'next/link';
import { z } from 'zod';
import { AdminHeading, Field, Select } from '@/components/admin-fields';
import { AppointmentRows } from '@/components/admin-appointment';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { addDays, addMonths, atLocal, dayKey, daysInMonth, formatMinute, formatMonth, timeLabel, validDay, weekday } from '@/lib/dates';
import { appointmentLabels, blockLabels } from '@/lib/labels';
import type { AppointmentStatus } from '@/generated/prisma/client';
import { scheduleFor } from '@/lib/schedule';
import { showDay } from '@/lib/rules';
import { settings } from '@/lib/settings';

export const metadata = { title: 'Calendario' };
export default async function CalendarAdmin({ searchParams }: { searchParams: Promise<Record<string,string | undefined>> }) {
  await requireAdmin();
  const q = await searchParams;
  const view = z.enum(['dia','semana','mes','lista']).catch('semana').parse(q.vista);
  const selected = typeof q.fecha === 'string' && validDay(q.fecha) ? q.fecha : dayKey();
  const month = selected.slice(0, 7);
  const weekStart = addDays(selected, -(weekday(selected) + 6) % 7);
  const list = view === 'mes' ? daysInMonth(month) : view === 'dia' ? [selected]
    : Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const from = atLocal(list[0], 0);
  const through = atLocal(addDays(list.at(-1)!, 1), 0);
  const barberId = z.uuid().safeParse(q.barbero).data;
  const serviceId = z.uuid().safeParse(q.servicio).data;
  const status = Object.hasOwn(appointmentLabels, q.estado ?? '') ? q.estado as AppointmentStatus : undefined;
  const now = new Date();
  const [appointments, barbers, blocks, services, config] = await Promise.all([
    db().appointment.findMany({ where: { startsAt: { gte: from, lt: through }, barberId, serviceId,
      ...(status === 'EXPIRED' ? { OR: [{ status }, { status: 'HELD', expiresAt: { lte: now } }] }
        : status ? { status, ...(status === 'HELD' ? { expiresAt: { gt: now } } : {}) }
        : view === 'lista' ? {} : { status: { notIn: ['CANCELLED','EXPIRED'] },
          OR: [{ status: { not: 'HELD' } }, { expiresAt: { gt: now } }] }),
    }, include: { barber: true }, orderBy: { startsAt: 'asc' } }),
    db().barber.findMany({ orderBy: { name: 'asc' } }),
    db().blockedPeriod.findMany({ where: { startsAt: { lt: through }, endsAt: { gt: from }, ...(barberId ? { OR: [{ barberId }, { barberId: null }] } : {}) },
      include: { barber: true }, orderBy: { startsAt: 'asc' } }),
    db().service.findMany({ orderBy: [{ position: 'asc' }, { name: 'asc' }] }),
    settings(),
  ]);
  const bookable = services.filter(service => service.active && !service.consultationOnly && service.priceCents !== null);
  const slotService = serviceId ? bookable.find(service => service.id === serviceId) : bookable[0];
  const schedule = slotService && (view === 'dia' || view === 'semana')
    ? await scheduleFor(db(), list[0], list.at(-1)!, { serviceId: slotService.id, barberId }) : null;
  const dayFormat = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Monterrey' });
  const href = (date: string, mode = view) => `/admin/calendario?${new URLSearchParams({ fecha: date, vista: mode,
    ...(barberId ? { barbero: barberId } : {}), ...(serviceId ? { servicio: serviceId } : {}), ...(status ? { estado: status } : {}) })}`;
  const manual = (day: string, minute?: number) => `/admin/citas?${new URLSearchParams({ nueva: '1', fecha: day,
    ...(slotService ? { servicio: slotService.id } : {}), ...(barberId ? { barbero: barberId } : {}),
    ...(minute === undefined ? {} : { hora: String(minute) }) })}`;
  const block = (day: string) => `/admin/horarios?${new URLSearchParams({ nuevo: 'bloqueo', fecha: day, ...(barberId ? { barbero: barberId } : {}) })}`;
  const move = (delta: number) => view === 'mes' ? `${addMonths(month, delta)}-01` : addDays(selected, delta * (view === 'dia' ? 1 : 7));
  const grouped = Map.groupBy(appointments, item => dayKey(item.startsAt));
  return <><AdminHeading title="Calendario" action={<div className="actions"><Link className="button" href={manual(selected)}>Nueva cita</Link>
    <Link className="button button-outline" href={block(selected)}>Bloquear horario</Link></div>}/>
    <section className="admin-card stack">
      <form className="toolbar" method="get">
        <Select name="vista" label="Vista" options={[{ id: 'dia', name: 'Día' }, { id: 'semana', name: 'Semana' },
          { id: 'mes', name: 'Mes' }, { id: 'lista', name: 'Lista' }]} value={view}/>
        <Field name="fecha" label="Fecha" type="date" value={selected} required/><Select name="barbero" label="Barbero" value={barberId} options={barbers} empty="Todos"/>
        <Select name="servicio" label="Servicio" value={serviceId} options={services} empty="Todos"/>
        <Select name="estado" label="Estado" value={status} options={Object.entries(appointmentLabels).map(([id, name]) => ({ id, name }))} empty="Vista general"/>
        <button className="button button-outline" type="submit">Aplicar filtros</button>
      </form>
      <div className="actions"><Link className="button button-outline button-small" href={href(move(-1))}>Anterior</Link>
        <Link className="button button-outline button-small" href={href(dayKey())}>Hoy</Link>
        <Link className="button button-outline button-small" href={href(move(1))}>Siguiente</Link></div>
    </section>
    {view === 'lista' ? <section className="admin-card stack"><h2>Citas de la semana</h2><AppointmentRows items={appointments}/></section>
    : view === 'mes' ? <section className="admin-card stack"><h2>{formatMonth(month)}</h2>
      <div className="admin-month">
        {['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(name => <span key={name}>{name}</span>)}
        {Array.from({ length: (weekday(list[0]) + 6) % 7 }, (_, i) => <span key={i}/>)}
        {list.map(day => {
          const bookings = grouped.get(day)?.length ?? 0;
          const label = `${dayFormat.format(atLocal(day, 720))} · ${bookings} citas`;
          return <Link href={href(day, 'dia')} key={day} aria-label={label} aria-current={day === selected ? 'date' : undefined}>
            <strong>{Number(day.slice(-2))}</strong><span>{bookings ? `${bookings} ${bookings === 1 ? 'cita' : 'citas'}` : '—'}</span>
          </Link>;
        })}
      </div>
    </section> : <div className={view === 'semana' ? 'week-agenda' : 'stack'}>{list.map(day => {
      const start = atLocal(day, 0), end = atLocal(addDays(day, 1), 0);
      const rows = blocks.filter(block => block.startsAt < end && block.endsAt > start);
      const times = schedule && slotService && showDay(schedule, day, slotService.durationMinutes, now, 0, 366, config).times;
      const dayAppointments = grouped.get(day) ?? [];
      return <section className="admin-card agenda-day stack" key={day}><h2><Link href={href(day, 'dia')}>{dayFormat.format(atLocal(day, 720))}</Link></h2>
        {rows.map(item => <p className="notice" key={item.id}>{blockLabels[item.kind]} · {item.barber?.name ?? 'Barbería'} · {item.startsAt < start ? '00:00' : timeLabel(item.startsAt)}–{item.endsAt >= end ? '24:00' : timeLabel(item.endsAt)} {item.label}</p>)}
        {dayAppointments.length ? <ul className="agenda-bookings" aria-label="Citas">{dayAppointments.map(item =>
          <li key={item.id} style={{ minHeight: Math.max(50, Math.min(item.durationMinutes * 1.06, 142)) }}>
            <p className="agenda-time">{timeLabel(item.startsAt)}–{timeLabel(item.endsAt)} · {item.durationMinutes} min</p>
            <Link className="admin-item-link" href={`/admin/citas/${item.id}`}>{item.customerName}</Link>
            <p>{item.serviceName} · {item.barber.name}</p>
            <p className="muted">{appointmentLabels[item.status]}</p>
          </li>)}</ul> : <p className="muted">Sin citas.</p>}
        {slotService && <details className="control-details" open={view === 'dia' || undefined}>
          <summary>Horarios libres{times && times.length ? ` (${times.length})` : ''}</summary>
          <p className="muted">{slotService.name} · {slotService.durationMinutes} min</p>
          {times && times.length > 0 ? <div className="actions agenda-slots">{times.map(minute =>
            <Link key={minute} className="button button-outline button-small" href={manual(day, minute)}
              aria-label={`Nueva cita a las ${formatMinute(minute)}`}>{formatMinute(minute)}</Link>)}</div>
            : <p>Sin horarios disponibles.</p>}
        </details>}
      </section>;
    })}</div>}
  </>;
}

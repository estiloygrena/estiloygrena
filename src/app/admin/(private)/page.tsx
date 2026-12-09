import Link from 'next/link';
import { AdminHeading } from '@/components/admin-fields';
import { AppointmentRows } from '@/components/admin-appointment';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { addDays, atLocal, dateLabel, dayKey, formatMinute, timeLabel, MINUTE } from '@/lib/dates';
import { scheduleFor } from '@/lib/schedule';
import { permittedBarbers } from '@/lib/rules';
import { settings } from '@/lib/settings';
import { finance } from '@/lib/admin-finance';
import { money } from '@/lib/dates';
import { paymentAvailable } from '@/lib/config';

export default async function Dashboard() {
  await requireAdmin();
  const now = new Date();
  const today = dayKey(now);
  const tomorrow = atLocal(addDays(today, 1), 0);
  const [todayRows, upcoming, attention, data, team, config, service, expected] = await Promise.all([
    db().appointment.findMany({ where: { startsAt: { gte: atLocal(today, 0), lt: tomorrow }, status: { not: 'EXPIRED' },
      OR: [{ status: { not: 'HELD' } }, { expiresAt: { gt: now } }] }, include: { barber: true }, orderBy: { startsAt: 'asc' } }),
    db().appointment.findMany({ where: { startsAt: { gte: tomorrow }, status: 'CONFIRMED' },
      include: { barber: true }, orderBy: { startsAt: 'asc' }, take: 8 }),
    db().appointment.findMany({ where: { causedAttention: true }, orderBy: { updatedAt: 'desc' }, take: 12 }),
    finance(now), db().barber.findMany({ where: { active: true } }), settings(),
    db().service.findFirst({ where: { active: true, consultationOnly: false, priceCents: { not: null }, barbers: { some: { barber: { active: true } } } },
      orderBy: [{ position: 'asc' }, { name: 'asc' }] }),
    db().appointment.aggregate({ where: { startsAt: { gte: now }, status: 'CONFIRMED' }, _sum: { priceCents: true }, _count: true }),
  ]);
  const schedule = service ? await scheduleFor(db(), today, today, { serviceId: service.id }) : null;
  const slots = schedule && service ? Array.from({ length: 1440 / config.startIntervalMinutes }, (_, i) => i * config.startIntervalMinutes).flatMap(minute =>
    permittedBarbers(schedule, today, minute, service.durationMinutes, now,
      new Date(now.getTime() + config.minimumNoticeMinutes * MINUTE), config).map(id => ({ id, minute }))) : [];
  return <><AdminHeading title="Resumen" description={dateLabel(now)} action={<Link className="button" href="/admin/citas?nueva=1">Nueva cita</Link>}/>
    <div className="admin-metrics">
      <div><span>Citas de hoy</span><strong>{todayRows.length}</strong></div><div><span>Horarios para {service?.name ?? 'hoy'}</span><strong>{slots.length}</strong></div>
      <div><span>Apartados pendientes</span><strong>{data.pending}</strong></div><div><span>Saldos pendientes</span><strong>{money(data.outstanding)}</strong></div>
    </div>
    <section className="admin-card stack"><h2>Reservaciones</h2>
      <p>{config.bookingEnabled ? 'Agenda pública abierta' : 'Agenda pública pausada'} · {team.length} recursos activos ·
        {' '}{config.allowInShop ? 'Pago en barbería habilitado' : 'Pago en barbería desactivado'} ·
        {' '}{paymentAvailable() && config.onlineEnabled ? 'Pago en línea disponible' : 'Pago en línea desactivado'}</p>
      <div className="actions"><Link className="text-link" href="/admin/calendario?vista=dia">Calendario de hoy</Link>
        <Link className="text-link" href="/admin/horarios">Editar horarios</Link>
        <Link className="text-link" href="/admin/configuracion">Configuración</Link></div>
    </section>
    <section className="admin-card stack"><h2>Hoy</h2><AppointmentRows items={todayRows} hideDate/>
      <p className="muted">{todayRows.filter(item => item.status === 'CONFIRMED').length} confirmadas ·
        {' '}{todayRows.filter(item => item.status === 'COMPLETED').length} completadas ·
        {' '}{todayRows.filter(item => item.status === 'CANCELLED').length} canceladas ·
        {' '}{todayRows.filter(item => item.status === 'NO_SHOW').length} inasistencias</p>
      {slots.length > 0 && <details className="control-details"><summary>Ver horas libres de hoy</summary>
        <ul>{team.map(barber => <li key={barber.id}>{barber.name} · {slots.filter(item => item.id === barber.id).map(item => formatMinute(item.minute)).join(', ') || 'Sin horarios'}</li>)}</ul>
      </details>}
    </section>
    <section className="admin-card stack"><h2>Próximas citas</h2><AppointmentRows items={upcoming}/></section>
    <section className="admin-card stack"><h2>Citas por revisar</h2>
      {!attention.length && <p>No hay citas pendientes de conciliación.</p>}
      {attention.map(item => <div className="admin-row" key={item.id}><Link className="text-link" href={`/admin/citas/${item.id}`}>{item.reference} · {item.customerName}</Link>
        <span>{dateLabel(item.startsAt)} · {timeLabel(item.startsAt)}</span></div>)}
      <Link href="/admin/pagos" className="text-link">Ver pagos y conciliación</Link>
    </section>
    <section className="admin-card stack"><h2>Ingresos</h2>
      <p>Importe previsto de {expected._count} citas confirmadas a futuro: <strong>{money(expected._sum.priceCents ?? 0)} MXN</strong>.</p>
      <div className="admin-metrics finance-metrics">{data.periods.map(row =>
      <div key={row.period}><span>{row.period}</span><strong>{money(row.net)}</strong><span>Cobros {money(row.collected)}</span>
        <span>Reembolsos {money(row.refunded)} · Contracargos {money(row.chargebacks)}</span></div>)}</div></section>
  </>;
}

import Link from 'next/link';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { appointmentLabels, paymentLabels } from '@/lib/labels';
import { AdminHeading, Field, Select } from '@/components/admin-fields';
import { AppointmentRows, ManualBooking } from '@/components/admin-appointment';
import { atLocal, addDays, validDay } from '@/lib/dates';
import type { Prisma, AppointmentStatus, PaymentStatus } from '@/generated/prisma/client';
import { settings } from '@/lib/settings';
import { hourInput } from '@/lib/schedule';

export const metadata = { title: 'Citas' };
export default async function Appointments({ searchParams }: { searchParams: Promise<Record<string,string | undefined>> }) {
  await requireAdmin();
  const q = await searchParams;
  const [barbers, services, config] = await Promise.all([
    db().barber.findMany({ orderBy: { name: 'asc' } }),
    db().service.findMany({ orderBy: { name: 'asc' } }),
    settings(),
  ]);
  const search = typeof q.q === 'string' ? q.q.trim().slice(0, 100) : '';
  const date = typeof q.fecha === 'string' && validDay(q.fecha) ? q.fecha : undefined;
  const status = Object.hasOwn(appointmentLabels, q.estado ?? '') ? q.estado as AppointmentStatus : undefined;
  const paymentStatus = Object.hasOwn(paymentLabels, q.pago ?? '') ? q.pago as PaymentStatus : undefined;
  const filter: Prisma.AppointmentWhereInput = {
    ...(status === 'EXPIRED' ? { AND: [{ OR: [{ status }, { status: 'HELD', expiresAt: { lte: new Date() } }] }] }
      : { status, ...(status === 'HELD' ? { expiresAt: { gt: new Date() } } : {}) }),
    paymentStatus, barberId: z.uuid().safeParse(q.barbero).data, serviceId: z.uuid().safeParse(q.servicio).data,
    startsAt: date ? { gte: atLocal(date, 0), lt: atLocal(addDays(date, 1), 0) } : undefined,
    OR: search ? [{ customerName: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search.replace(/[^+\d]/g, '') || search } }, { reference: { contains: search.toUpperCase() } }] : undefined,
  };
  const page = Math.min(500, Math.max(1, Number.parseInt(q.pagina ?? '1', 10) || 1));
  const found = await db().appointment.findMany({ where: filter, include: { barber: true },
    orderBy: [{ startsAt: 'desc' }, { id: 'asc' }], take: 31, skip: (page - 1) * 30 });
  function pageLink(next: number) {
    return `/admin/citas?${new URLSearchParams({ ...Object.fromEntries(Object.entries(q).filter((entry): entry is [string,string] => typeof entry[1] === 'string')), pagina: String(next) })}`;
  }
  return <><AdminHeading title="Citas" action={<Link className="button" href="/admin/citas?nueva=1">Nueva cita</Link>}/>
    {q.nueva === '1' && <ManualBooking services={services.filter(item => item.active && !item.consultationOnly && item.priceCents !== null)}
      barbers={barbers.filter(item => item.active)} date={date} interval={config.startIntervalMinutes}
      service={z.uuid().safeParse(q.servicio).data} barber={z.uuid().safeParse(q.barbero).data} minute={hourInput.safeParse(q.hora).data}/>}
    <section className="admin-card stack">
      <form className="filter-form" method="get">
        <Field name="q" label="Nombre, teléfono o folio" value={search}/>
        <Field name="fecha" label="Fecha" type="date" value={date}/>
        <Select name="barbero" label="Barbero" value={q.barbero} options={barbers} empty="Todos"/>
        <Select name="servicio" label="Servicio" value={q.servicio} options={services} empty="Todos"/>
        <Select name="estado" label="Estado de la cita" value={status} options={Object.entries(appointmentLabels).map(([id,name]) => ({ id,name }))} empty="Todos"/>
        <Select name="pago" label="Estado de pago" value={paymentStatus} options={Object.entries(paymentLabels).map(([id,name]) => ({ id,name }))} empty="Todos"/>
        <div className="actions"><button className="button" type="submit">Buscar</button><Link href="/admin/citas" className="text-link">Limpiar</Link></div>
      </form>
      <AppointmentRows items={found.slice(0, 30)}/>
      {(page > 1 || found.length > 30) && <div className="actions">{page > 1 && <Link href={pageLink(page - 1)} className="button button-outline">Anterior</Link>}
        {found.length > 30 && <Link href={pageLink(page + 1)} className="button button-outline">Siguiente</Link>}</div>}
    </section>
  </>;
}

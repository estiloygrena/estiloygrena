import { AdminForm } from '@/components/admin-form';
import { AdminHeading, Check, Field, Select, WeekFields, save } from '@/components/admin-fields';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { dayKey, dateLabel, timeLabel, formatMinute, validDay } from '@/lib/dates';
import { blockLabels } from '@/lib/labels';
import type { Interval } from '@/lib/rules';

export const metadata = { title: 'Horarios' };
export default async function Hours({ searchParams }: { searchParams: Promise<{ barbero?: string; nuevo?: string; fecha?: string }> }) {
  await requireAdmin();
  const query = await searchParams;
  const today = dayKey();
  const selected = query.fecha && validDay(query.fecha) ? query.fecha : today;
  const [barbers, business, exceptions, blocks] = await Promise.all([
    db().barber.findMany({ include: { hours: true }, orderBy: { name: 'asc' } }), db().businessHours.findMany(),
    db().scheduleException.findMany({ where: { date: { gte: today } }, include: { barber: true }, orderBy: { date: 'asc' }, take: 100 }),
    db().blockedPeriod.findMany({ where: { endsAt: { gte: new Date() } }, include: { barber: true }, orderBy: { startsAt: 'asc' }, take: 100 }),
  ]);
  const current = barbers.find(item => item.id === query.barbero);
  return <>
    <AdminHeading title="Horarios" description="Horario semanal, excepciones y bloqueos. Los cambios conservan las citas existentes."/>
    <section className="admin-card stack">
      <h2>Horario semanal</h2>
      <form method="get" className="toolbar">
        <Select label="Horario de" name="barbero" value={current?.id} options={barbers} empty="Barbería"/>
        <button className="button button-outline" type="submit">Ver horario</button>
      </form>
      <AdminForm command="schedule" key={current?.id ?? 'business'}>
        <input type="hidden" name="operation" value="weekly"/><input type="hidden" name="barberId" value={current?.id ?? ''}/>
        <div className="stack"><h3>{current?.name ?? 'Barbería'}</h3>
          {current && <Check name="inheritBusinessHours" label="Seguir el horario de la barbería" value={current.inheritBusinessHours}/>}
          {current && <p className="muted">Al seguir el horario de la barbería, los intervalos de abajo se guardan para cuando elijas un horario propio.</p>}
          <WeekFields rows={current?.hours ?? business}/>{save('Guardar horario semanal')}</div>
      </AdminForm>
    </section>
    <div className="admin-two">
      <details className="admin-card admin-detail"><summary>Excepción por fecha</summary>
        <AdminForm command="schedule"><input type="hidden" name="operation" value="exception"/>
          <div className="stack"><div className="form-grid">
            <Select label="Aplica a" name="barberId" options={barbers} empty="Barbería completa"/>
            <Field label="Fecha" name="date" type="date" value={selected} required/>
            <Field label="Horario para esa fecha" name="intervals" placeholder="10:00–14:00" maxLength={180}/>
            <Field label="Motivo (opcional)" name="label" maxLength={100}/>
          </div><p className="muted">Deja el horario en blanco para cerrar ese día.</p>{save('Guardar excepción')}</div>
        </AdminForm>
      </details>
      <details className="admin-card admin-detail" open={query.nuevo === 'bloqueo' || undefined}><summary>Bloquear horario</summary>
        <AdminForm command="schedule"><input type="hidden" name="operation" value="block"/>
          <div className="stack"><div className="form-grid">
            <Select label="Aplica a" name="barberId" value={current?.id} options={barbers} empty="Barbería completa"/>
            <Select label="Tipo de bloqueo" name="kind" options={Object.entries(blockLabels).map(([id,name]) => ({ id, name }))} value="MANUAL"/>
            <Field label="Fecha de inicio" name="startDay" type="date" value={selected} required/>
            <Field label="Hora de inicio" name="startTime" value="10:00" placeholder="10:00" required/>
            <Field label="Fecha de fin" name="endDay" type="date" value={selected} required/>
            <Field label="Hora de fin" name="endTime" value="11:00" placeholder="11:00" required/>
            <Field label="Motivo (opcional)" name="label" maxLength={100}/>
          </div>{save('Crear bloqueo')}</div>
        </AdminForm>
      </details>
    </div>
    <section className="admin-card stack"><h2>Próximos cambios</h2>
      {!exceptions.length && !blocks.length && <p>No hay excepciones ni bloqueos próximos.</p>}
      {exceptions.map(item => <div className="admin-row" key={item.id}><div><strong>{item.date} · {item.barber?.name ?? 'Barbería'}</strong>
        <p>{(item.intervals as Interval[]).map(i => `${formatMinute(i.startMinute)}–${formatMinute(i.endMinute)}`).join(', ') || 'Cerrado'} {item.label}</p></div>
        <AdminForm command="schedule" id={item.id}><input type="hidden" name="operation" value="deleteException"/>{save('Quitar excepción')}</AdminForm>
      </div>)}
      {blocks.map(item => <div className="admin-row" key={item.id}><div><strong>{blockLabels[item.kind]} · {item.barber?.name ?? 'Barbería'}</strong>
        <p>{dateLabel(item.startsAt)} {timeLabel(item.startsAt)} a {dateLabel(item.endsAt)} {timeLabel(item.endsAt)} {item.label}</p></div>
        <AdminForm command="schedule" id={item.id}><input type="hidden" name="operation" value="deleteBlock"/>{save('Quitar bloqueo')}</AdminForm>
      </div>)}
    </section>
  </>;
}

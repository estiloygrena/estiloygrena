import { formatMinute, weekNames } from '@/lib/dates';

export type Hours = { weekday: number; startMinute: number; endMinute: number }[];

export function BusinessHours({ hours }: { hours: Hours }) {
  if (!hours.length) return <p className="hours-empty">Consulta el horario por WhatsApp.</p>;
  return <dl className="opening-hours">{[1, 2, 3, 4, 5, 6, 0].map(day => {
    const rows = hours.filter(hour => hour.weekday === day);
    return <div key={day}>
      <dt>{weekNames[day]}</dt>
      <dd>{rows.length ? rows.map(row => `${formatMinute(row.startMinute)}–${formatMinute(row.endMinute)}`).join(', ') : 'Cerrado'}</dd>
    </div>;
  })}</dl>;
}

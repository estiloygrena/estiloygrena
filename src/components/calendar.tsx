'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, addMonths, atLocal, dateLabel, daysInMonth, formatMinute, formatMonth, weekday } from '@/lib/dates';
import type { DayStatus } from '@/lib/rules';

type Month = { today: string; lastDay: string; days: { day: string; status: DayStatus; times: number[] }[] };
export type Selection = { day: string; minute?: number };
const names = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const labels: Record<DayStatus,string> = { open: 'Disponible', closed: 'Cerrado', full: 'Sin horarios', past: 'Fecha pasada', outside: 'Fuera del periodo de reservación' };
const weekLabel = new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

export function Calendar({ today, lastDay, service, barber, token, admin, value, onChange }: {
  today: string; lastDay: string; service?: string; barber?: string; token?: string; admin?: boolean;
  value: Selection | null; onChange: (value: Selection | null) => void;
}) {
  const [cursor, setCursor] = useState(value?.day ?? today);
  const [weekly, setWeekly] = useState(false);
  const [retry, setRetry] = useState(0);
  const month = cursor.slice(0, 7);
  const monday = addDays(cursor, -((weekday(cursor) + 6) % 7));
  const sunday = addDays(monday, 6);
  const week = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const months = weekly ? [...new Set(week.filter(day => day >= today && day <= lastDay).map(day => day.slice(0, 7)))].join(',') : month;
  const address = new URLSearchParams({
    ...(token ? {} : { servicio: service!, ...(barber ? { barbero: barber } : {}) }),
    ...(admin ? { admin: '1' } : {}),
  }).toString();
  const key = `${months}:${address}:${retry}`;
  const [result, setResult] = useState<{ key: string; data?: Month; error?: string }>();
  const data = result?.key === key ? result.data : undefined;
  const error = result?.key === key ? result.error : undefined;
  const selected = data?.days.find(day => day.day === value?.day);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(12_000);
    Promise.all(months.split(',').filter(Boolean).map(async month => {
      const res = await fetch(`/api/disponibilidad?mes=${month}&${address}`, {
        signal: AbortSignal.any([controller.signal, timeout]), cache: 'no-store',
        headers: token ? { 'X-Appointment-Token': token } : undefined,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'No se pudo consultar la disponibilidad.');
      return json as Month;
    })).then(values => {
      if (!controller.signal.aborted) setResult({ key, data: { today, lastDay, days: values.flatMap(item => item.days) } });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key, error: 'No se pudo consultar la disponibilidad.' });
    });
    return () => controller.abort();
  }, [address, key, lastDay, months, today, token]);
  function move(direction: number) {
    const next = weekly ? addDays(monday, direction * 7) : `${addMonths(month, direction)}-01`;
    setCursor(next < today ? today : next);
    onChange(null);
  }
  const start = weekly ? 0 : (weekday(`${month}-01`) + 6) % 7;
  const weeks = weekly ? 1 : Math.ceil((start + daysInMonth(month).length) / 7);
  const visible = !data ? [] : weekly ? week.map(day => data.days.find(item => item.day === day) ??
    { day, times: [], status: day < today ? 'past' as const : 'outside' as const }) : data.days;
  const groups = [
    { name: 'Mañana', from: 0, end: 720 }, { name: 'Tarde', from: 720, end: 1080 }, { name: 'Noche', from: 1080, end: 1440 },
  ];
  return <div className="calendar-layout">
    <div>
      <div className="actions calendar-period" role="group" aria-label="Vista del calendario">
        <button type="button" className="text-link" aria-pressed={!weekly} onClick={() => { setWeekly(false); setCursor(value?.day ?? cursor); }}>Mes</button>
        <button type="button" className="text-link" aria-pressed={weekly} onClick={() => { setWeekly(true); setCursor(value?.day ?? cursor); }}>Semana</button>
      </div>
      <div className="month-heading">
        <button type="button" className="icon-button" aria-label={weekly ? 'Semana anterior' : 'Mes anterior'}
          disabled={weekly ? monday <= today : month <= today.slice(0, 7)} onClick={() => move(-1)}><ChevronLeft size={18} aria-hidden="true"/></button>
        <h3 aria-live="polite">{weekly ? weekLabel.formatRange(new Date(monday), new Date(sunday)) : formatMonth(month)}</h3>
        <button type="button" className="icon-button" aria-label={weekly ? 'Semana siguiente' : 'Mes siguiente'}
          disabled={weekly ? sunday >= lastDay : month >= lastDay.slice(0, 7)} onClick={() => move(1)}><ChevronRight size={18} aria-hidden="true"/></button>
      </div>
      <div className="calendar-grid" style={{ gridTemplateRows: `34px repeat(${weeks},44px)` }} role="group" aria-label="Selecciona un día" aria-busy={!data && !error} onKeyDown={event => {
        const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
        const step = steps[event.key];
        const target = event.target;
        if (!step || !(target instanceof HTMLButtonElement)) return;
        const buttons = [...event.currentTarget.querySelectorAll('button')];
        let next = buttons.indexOf(target) + step;
        while (buttons[next]?.disabled) next += step;
        if (buttons[next]) { event.preventDefault(); buttons[next].focus(); }
      }}>
        {names.map(name => <span key={name} aria-hidden="true">{name}</span>)}
        {Array.from({ length: start }, (_, i) => <span aria-hidden="true" key={i}/>)}
        {visible.map(day => <button type="button" className="day-button" key={day.day} disabled={day.status !== 'open'}
          data-status={day.status} aria-pressed={value?.day === day.day} aria-current={day.day === today ? 'date' : undefined}
          aria-label={`${Number(day.day.slice(-2))} · ${labels[day.status]}`}
          onClick={() => onChange({ day: day.day })}>{Number(day.day.slice(-2))}</button>)}
      </div>
      <div className="day-help" aria-hidden="true"><span>Disponible</span><s>Cerrado</s><span>Sin horarios</span></div>
      {error && <div className="notice" role="alert">{error} <button type="button" className="text-link" onClick={() => setRetry(retry + 1)}>Reintentar</button></div>}
      {!data && !error && <p role="status">Consultando horarios…</p>}
      {data && !visible.some(extra => extra.status === 'open') && <p role="status">{weekly ? 'No hay horarios disponibles esta semana.' : 'No hay horarios disponibles este mes.'}</p>}
    </div>
    <div className="slot-panel">
      <h3>Horarios disponibles</h3>
      {!selected && <p className="muted">Selecciona un día.</p>}
      {selected && <p className="muted">{dateLabel(atLocal(selected.day, 720))}</p>}
      {selected && !selected.times.length && <p role="status">No hay horarios disponibles para este día.</p>}
      {selected && groups.map(({ name, from, end }) => {
        const times = selected.times.filter(minute => minute >= from && minute < end);
        return times.length > 0 && <div className="slot-group" key={name}>
          <h4>{name}</h4><div className="time-slots" role="group" aria-label={name}>{times.map(minute =>
            <button type="button" key={minute} className="button button-outline button-small" aria-pressed={value?.minute === minute}
              onClick={() => onChange({ day: selected.day, minute })}>{formatMinute(minute)}</button>)}</div>
        </div>;
      })}
    </div>
  </div>;
}

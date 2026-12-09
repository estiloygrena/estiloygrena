import Image from 'next/image';
import type { HTMLInputTypeAttribute } from 'react';
import { formatMinute, weekNames } from '@/lib/dates';
import type { HourRow } from '@/lib/rules';
import { policyLabels } from '@/lib/labels';

export function Field({ label, name, value, type = 'text', required, min, max, step, placeholder, autoComplete, maxLength }: {
  label: string; name: string; value?: string | number | null; type?: HTMLInputTypeAttribute; required?: boolean;
  min?: number | string; max?: number | string; step?: number | string; placeholder?: string; autoComplete?: string; maxLength?: number;
}) {
  return <label className="field">{label}<input type={type} name={name} defaultValue={value ?? ''} required={required}
    min={min} max={max} step={step} placeholder={placeholder} autoComplete={autoComplete} maxLength={maxLength}/></label>;
}
export function TextArea({ label, name, value = '', maxLength = 500, required }: { label: string; name: string; value?: string; maxLength?: number; required?: boolean }) {
  return <label className="field span-all">{label}<textarea name={name} defaultValue={value} required={required} maxLength={maxLength}/></label>;
}
export function Check({ name, label, value, option, disabled }: { name: string; label: string; value?: boolean; option?: string; disabled?: boolean }) {
  return <label className="check"><input type="checkbox" name={name} value={option} defaultChecked={value} disabled={disabled}/> {label}</label>;
}
export function Select({ label, name, value, options, empty, required }: {
  label: string; name: string; value?: string | null; options: { id: string; name: string }[]; empty?: string; required?: boolean;
}) {
  return <label className="field">{label}<select name={name} defaultValue={value ?? ''} required={required}>
    {empty && <option value="">{empty}</option>}{options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
  </select></label>;
}
export const policyOptions = Object.entries(policyLabels).map(([id, name]) => ({ id, name }));
export function HourSelect({ value = 600, interval = 60 }: { value?: number; interval?: number }) {
  const options = Array.from({ length: 1440 / interval }, (_, i) => i * interval);
  if (!options.includes(value)) options.push(value);
  return <Select label="Hora de inicio" name="minute" value={String(value)}
    options={options.sort((a, b) => a - b).map(minute => ({ id: String(minute), name: formatMinute(minute) }))}/>;
}
export const save = (label = 'Guardar cambios') => <div><button className="button" type="submit">{label}</button></div>;

export function MediaField({ image, logo }: { image?: { url: string } | null; logo?: boolean }) {
  const name = logo ? 'logo' : 'image';
  return <div className="stack">
    {image && <Image src={image.url} alt={logo ? 'Logotipo actual' : 'Foto actual'} width={116} height={87} className="admin-thumb"/>}
    <label className="field">{logo ? 'Logotipo' : 'Fotografía'}<input type="file" name={name} accept="image/jpeg,image/png,image/webp"/></label>
    {image && <Check name={logo ? 'removeLogo' : 'removeImage'} label={logo ? 'Quitar logotipo actual' : 'Quitar foto actual'}/>}
  </div>;
}

export function WeekFields({ rows }: { rows: HourRow[] }) {
  return <div className="stack">
    <p className="muted">Usa el formato 10:00–14:00, 15:00–19:00. Deja en blanco los días cerrados.</p>
    <div className="form-grid">{[1,2,3,4,5,6,0].map(day =>
      <Field key={day} name={`hours${day}`} label={weekNames[day]} maxLength={180}
        value={rows.filter(row => row.weekday === day).sort((a,b) => a.startMinute-b.startMinute)
          .map(row => `${formatMinute(row.startMinute)}–${formatMinute(row.endMinute)}`).join(', ')}/>)}</div>
  </div>;
}

export function AdminHeading({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return <header className="admin-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</header>;
}

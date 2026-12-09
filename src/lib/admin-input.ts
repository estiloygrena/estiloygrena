import { z } from 'zod';
import { Problem } from './problem';
import { exactCents } from './payment-security';

export const formString = (data: FormData, name: string) => String(data.get(name) ?? '').trim();
export const checked = (data: FormData, name: string) => data.get(name) === 'on';
export const optionalId = (data: FormData, name: string) => z.uuid().optional().parse(formString(data, name) || undefined);
export const short = (data: FormData, name: string, max: number, min = 0) => z.string().min(min).max(max).parse(formString(data, name));
export const int = (data: FormData, name: string, min: number, max: number) =>
  z.number().int().min(min).max(max).parse(Number(formString(data, name)));
export const cents = (data: FormData, name: string, required = false) => {
  const raw = formString(data, name);
  if (!raw && !required) return null;
  const value = exactCents(raw);
  if (value < 0 || value > 10_000_000) throw new Problem('Revisa el importe en pesos.');
  return value;
};
export function fileFrom(data: FormData, name = 'image') {
  const file = data.get(name);
  return file instanceof File && file.size ? file : null;
}

export const policy = z.enum(['IN_SHOP', 'FULL', 'FIXED', 'PERCENT']);

import { privateAppointment } from '@/lib/bookings';
import { settings } from '@/lib/settings';

const ics = (text: string) => text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const time = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function fold(line: string) {
  const rows: string[] = [];
  let row = '';
  for (const char of line) {
    if (Buffer.byteLength(row + char) > 75) { rows.push(row); row = ' '; }
    row += char;
  }
  return [...rows, row].join('\r\n');
}
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!process.env.DATABASE_URL) return new Response(null, { status: 404 });
  const current = await privateAppointment((await params).token);
  if (current?.status !== 'CONFIRMED') return new Response(null, { status: 404 });
  const config = await settings();
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Estilo y Grena//Reservaciones//ES', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${current.reference}@estilo-y-grena`, `SEQUENCE:${current.calendarSequence}`, `DTSTAMP:${time(current.updatedAt)}`,
    `DTSTART:${time(current.startsAt)}`, `DTEND:${time(current.endsAt)}`,
    `SUMMARY:${ics(config.name)} · ${ics(current.serviceName)}`, `LOCATION:${ics(config.address)}`,
    `DESCRIPTION:Folio ${ics(current.reference)} · ${ics(config.directions)}`,
    'STATUS:CONFIRMED', 'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n');
  return new Response(text, { headers: { 'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'attachment; filename="estilo-y-grena.ics"', 'Cache-Control': 'no-store' } });
}

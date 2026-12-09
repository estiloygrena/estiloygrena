import { addDays, dayKey } from '@/lib/dates';
import Link from 'next/link';
import { publicContent } from '@/lib/settings';
import { BookingFlow } from '@/components/booking-flow';
import { FlowPage } from '@/components/flow-page';
import { bookingPreset, readBookingOptions } from '@/lib/public-booking';
import { demoMode } from '@/lib/demo-config';

export const metadata = { title: 'Reservar cita', alternates: { canonical: '/reservar' } };

export default async function Booking({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { settings } = await publicContent();
  const [options, query] = await Promise.all([readBookingOptions(settings), searchParams]);
  const preset = await bookingPreset(query, options, settings);
  const today = dayKey();
  const demo = demoMode();
  return <FlowPage><h1>Reservar cita</h1>
    {options.length > 0 ? <BookingFlow key={JSON.stringify(preset)} options={options} preset={preset} today={today} lastDay={addDays(today, settings.bookingHorizon)}
      cancellation={settings.cancellationMinutes} paidCancellation={settings.paidCancellation} demo={demo}/>
      : <><p className="lead">{demo && !process.env.DATABASE_URL ? 'La agenda de prueba requiere la base de datos local.' : 'Las reservaciones en línea están cerradas por ahora.'}</p>
        <div className="actions"><Link className="button" href="/servicios">Ver servicios</Link><Link className="text-link" href="/ubicacion">Ver ubicación y contacto</Link></div></>}
  </FlowPage>;
}

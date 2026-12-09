import { addDays, dayKey } from '@/lib/dates';
import Link from 'next/link';
import { BookingFlow } from '@/components/booking-flow';
import { FlowPage } from '@/components/flow-page';
import { bookingNotice, bookingPreset, publicBooking } from '@/lib/public-booking';
import { demoMode } from '@/lib/demo-config';

export const metadata = { title: 'Reservar cita', alternates: { canonical: '/reservar' } };

export default async function Booking({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [booking, query] = await Promise.all([publicBooking(), searchParams]);
  const today = dayKey();
  const preset = booking.status === 'open' ? await bookingPreset(query, booking.options, booking.settings) : {};
  return <FlowPage><h1>Reservar cita</h1>
    {booking.status === 'open' ? <BookingFlow key={JSON.stringify(preset)} options={booking.options} preset={preset} today={today}
      lastDay={addDays(today, booking.settings.bookingHorizon)} cancellation={booking.settings.cancellationMinutes}
      paidCancellation={booking.settings.paidCancellation} demo={demoMode()}/>
      : <><p className="lead">{bookingNotice[booking.status]}</p>
        <div className="actions"><Link className="button" href="/servicios">Ver servicios</Link><Link className="text-link" href="/ubicacion">Ver ubicación y contacto</Link></div></>}
  </FlowPage>;
}

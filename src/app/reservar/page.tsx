import { whatsappReady } from '@/lib/whatsapp-config';
import { addDays, dayKey } from '@/lib/dates';
import Link from 'next/link';
import { BookingFlow } from '@/components/booking-flow';
import { FlowPage } from '@/components/flow-page';
import { bookingNotice, bookingPreset, publicBooking } from '@/lib/public-booking';
import { demoMode } from '@/lib/demo-config';
import { pageMetadata } from '@/lib/public-metadata';

export const metadata = { ...pageMetadata('Reservar cita', 'Elige un servicio, un horario y una forma de pago para reservar en Estilo y Greña.', '/reservar'), robots: { index: false, follow: true } };

export default async function Booking({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [booking, query] = await Promise.all([publicBooking(), searchParams]);
  const today = dayKey();
  const preset = booking.status === 'open' ? await bookingPreset(query, booking.options, booking.settings) : {};
  return <FlowPage><h1>Reservar cita</h1>
    {booking.status === 'open' ? <BookingFlow hold={booking.settings.holdMinutes} key={JSON.stringify(preset)} options={booking.options} preset={preset} today={today}
      lastDay={addDays(today, booking.settings.bookingHorizon)} cancellation={booking.settings.cancellationMinutes}
      address={booking.settings.address} consent={booking.settings.customerWhatsApp && whatsappReady()}
      reschedule={booking.settings.allowReschedule ? booking.settings.rescheduleMinutes : null}
      paidCancellation={booking.settings.paidCancellation} demo={demoMode()}/>
      : <><p className="lead">{bookingNotice[booking.status]}</p>
        <div className="actions"><Link className="button" href="/servicios">Ver servicios y precios</Link><Link className="text-link" href="/ubicacion">Ver ubicación y contacto</Link></div></>}
  </FlowPage>;
}

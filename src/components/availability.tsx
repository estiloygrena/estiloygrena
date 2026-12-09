import { addDays, dayKey } from '@/lib/dates';
import { bookingNotice, publicBooking } from '@/lib/public-booking';
import { AvailabilityPicker } from './availability-picker';

export async function Availability({ serviceId }: { serviceId?: string }) {
  const booking = await publicBooking();
  const today = dayKey();
  const options = serviceId ? booking.options.filter(item => item.id === serviceId) : booking.options;
  return <AvailabilityPicker options={options} today={today}
    lastDay={booking.status === 'open' ? addDays(today, booking.settings.bookingHorizon) : today}
    emptyMessage={booking.status === 'open' ? bookingNotice.empty : bookingNotice[booking.status]}/>;
}

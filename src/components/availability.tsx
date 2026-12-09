import { addDays, dayKey } from '@/lib/dates';
import { bookingOptions } from '@/lib/public-booking';
import type { publicContent } from '@/lib/settings';
import { AvailabilityPicker } from './availability-picker';
import { demoMode } from '@/lib/demo-config';

export function Availability({ catalog, serviceId }: { catalog: Awaited<ReturnType<typeof publicContent>>; serviceId?: string }) {
  const today = dayKey();
  const options = bookingOptions(catalog.services, catalog.settings);
  const selected = options.find(item => item.id === serviceId);
  return <AvailabilityPicker options={selected ? [selected] : options} today={today}
    lastDay={addDays(today, catalog.settings.bookingHorizon)} open={catalog.settings.bookingEnabled}
    catalogOnly={demoMode() && !process.env.DATABASE_URL}/>;
}

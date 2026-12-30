const stamp = (when: Date) => when.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
export function calendarLinks(a: { serviceName: string; startsAt: Date; endsAt: Date; reference: string },
  business: { name: string; address: string; directions: string }) {
  const title = business.name + ' · ' + a.serviceName;
  const body = 'Folio ' + a.reference + ' · ' + business.directions;
  const location = business.address;
  return {
    google: 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
      action: 'TEMPLATE', text: title, dates: stamp(a.startsAt) + '/' + stamp(a.endsAt),
      ctz: 'America/Monterrey', details: body, location,
    }),
    outlook: 'https://outlook.live.com/calendar/0/deeplink/compose?' + new URLSearchParams({
      subject: title, body, location, startdt: a.startsAt.toISOString(), enddt: a.endsAt.toISOString(), path: '/calendar/action/compose', rru: 'addevent',
    }),
  };
}

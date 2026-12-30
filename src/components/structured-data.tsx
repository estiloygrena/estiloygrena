import { headers } from 'next/headers';
import { brand, postalAddress } from '@/lib/brand';
import { canonicalUrl, canonicalOrigin } from '@/lib/app-url';
import { salonId, socialImage } from '@/lib/public-metadata';
import type { publicContent } from '@/lib/settings';
import { formatMinute } from '@/lib/dates';
import { demoMode } from '@/lib/demo-config';

type Catalog = Awaited<ReturnType<typeof publicContent>>;
async function JsonLd({ data }: { data: object }) {
  if (demoMode()) return null;
  const nonce = (await headers()).get('content-security-policy')?.match(/'nonce-([^']+)'/)?.[1];
  return <script type="application/ld+json" nonce={nonce}
    dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c') }}/>;
}

export function SalonSchema({ settings, hours, services }: Pick<Catalog,'settings'|'hours'|'services'>) {
  const offers = services.flatMap(service => service.consultationOnly || service.priceCents === null ? [] : [{
    '@type': 'Offer', priceCurrency: 'MXN', price: (service.priceCents / 100).toFixed(2),
    url: canonicalUrl('/servicios/' + service.slug),
    itemOffered: { '@type': 'Service', name: service.name, provider: { '@id': salonId } },
  }]);
  return <JsonLd data={{
    '@type': 'HairSalon', '@id': salonId, name: settings.name, description: settings.description,
    url: canonicalOrigin, telephone: settings.phone, sameAs: [settings.instagram, settings.tiktok].filter(Boolean),
    hasMap: settings.directions, image: socialImage.url, logo: canonicalUrl('/images/logo/logo-black.png'),
    address: settings.address === brand.address ? postalAddress : { '@type': 'PostalAddress', streetAddress: settings.address, addressCountry: 'MX' },
    openingHoursSpecification: hours.map(hour => ({
      '@type': 'OpeningHoursSpecification', dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][hour.weekday],
      opens: formatMinute(hour.startMinute), closes: hour.endMinute === 1440 ? '00:00' : formatMinute(hour.endMinute),
    })),
    makesOffer: offers.length ? offers : undefined,
  }}/>;
}

export function Breadcrumbs({ section, slug, name }: { section: 'servicios'|'cortes'; slug: string; name: string }) {
  return <JsonLd data={{ '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: section === 'cortes' ? 'Galería de cortes' : 'Servicios y precios', item: canonicalUrl('/' + section) },
    { '@type': 'ListItem', position: 2, name, item: canonicalUrl('/' + section + '/' + slug) },
  ] }}/>;
}

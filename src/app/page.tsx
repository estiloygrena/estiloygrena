import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { publicContent } from '@/lib/settings';
import { featuredItems, haircutCover } from '@/lib/catalog';
import { formatMinute } from '@/lib/dates';
import { appOrigin } from '@/lib/config';
import { SitePage } from '@/components/site-page';
import { Collage } from '@/components/collage';
import { Gallery } from '@/components/gallery';
import { Availability } from '@/components/availability';
import { CoverPhoto, ServiceList, StyleLinks } from '@/components/catalog-content';
import { LocationPreview } from '@/components/location-content';
import { demoMode } from '@/lib/demo-config';

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await publicContent();
  const title = `${settings.name} | Barbería en Guadalupe, N.L.`;
  return {
    title: { absolute: title }, description: settings.description, alternates: { canonical: '/' },
    openGraph: { type: 'website', locale: 'es_MX', url: '/', title, siteName: settings.name, description: settings.description },
  };
}

export default async function Home() {
  const [catalog, request] = await Promise.all([publicContent(), headers()]);
  const { settings, hours, services, haircuts, photos, collage } = catalog;
  const nonce = request.get('content-security-policy')?.match(/'nonce-([^']+)'/)?.[1];
  const schema = {
    '@context': 'https://schema.org', '@type': 'HairSalon', name: settings.name, description: settings.description,
    url: appOrigin(), telephone: settings.phone, sameAs: [settings.instagram, settings.tiktok], hasMap: settings.directions,
    address: settings.address.startsWith('Gral. Plutarco Elías Calles 3216, Riberas del Río')
      ? { '@type': 'PostalAddress', streetAddress: 'Gral. Plutarco Elías Calles 3216, Riberas del Río',
        addressLocality: 'Guadalupe', addressRegion: 'Nuevo León', postalCode: '67160', addressCountry: 'MX' }
      : { '@type': 'PostalAddress', streetAddress: settings.address, addressCountry: 'MX' },
    image: new URL('/images/cortes/corte-013.jpeg', appOrigin()).toString(),
    openingHoursSpecification: hours.map(hour => ({
      '@type': 'OpeningHoursSpecification', dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][hour.weekday],
      opens: formatMinute(hour.startMinute), closes: hour.endMinute === 1440 ? '23:59' : formatMinute(hour.endMinute),
    })),
  };
  const chosen = featuredItems(haircuts, 6);
  const preferred = chosen.find(style => haircutCover(style));
  const cover = preferred && haircutCover(preferred);
  const portfolio = photos.filter(photo => photo.portfolio);

  return <SitePage>
    {!demoMode() && <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}/>}
    <section className="hero" aria-labelledby="hero-title">
      <Collage items={collage}/>
      <div className="site-width hero-layer"><div className="hero-panel">
        <h1 id="hero-title" className={settings.name === 'Estilo y Greña' ? 'brand-heading' : undefined}>
          {settings.name === 'Estilo y Greña' ? <>Estilo <span>y Greña</span></> : settings.name}
        </h1>
        <p>{settings.description}</p>
        <Link href="/calendario" className="button button-light">Consultar disponibilidad</Link>
      </div></div>
    </section>

    <section id="cortes" className="site-width home-section home-haircuts">
      <div className="section-heading"><h2>Cortes</h2><Link href="/cortes" className="text-link">Ver todos los cortes</Link></div>
      {chosen.length > 0 && <StyleLinks styles={chosen}/>}
      {preferred && cover ? (
        <Link href={`/cortes/${preferred.slug}`} className="home-feature">
          <CoverPhoto photo={cover} className="home-feature-cover"/><span>{preferred.name}</span>
        </Link>
      ) : portfolio.length > 0 && <div className="home-portfolio"><Gallery photos={portfolio.slice(0, 4)} initiallyExpanded/></div>}
    </section>

    <section id="servicios" className="home-section home-services"><div className="site-width">
      <div className="section-heading"><h2>Servicios</h2><Link href="/servicios" className="text-link">Ver servicios</Link></div>
      {services.length ? <ServiceList services={featuredItems(services, 3)}/>
        : <p className="home-service-note">Cortes de cabello, coloración y diseños rapados.</p>}
    </div></section>

    <section id="disponibilidad" className="home-section availability-band">
      <Collage items={collage} compact/>
      <div className="site-width"><div className="availability-sheet">
        <div className="section-heading"><h2>Disponibilidad</h2><Link className="text-link" href="/calendario">Ver calendario completo</Link></div>
        <Availability catalog={catalog}/>
      </div></div>
    </section>

    <section id="ubicacion" className="site-width home-section home-location">
      <div className="section-heading"><h2>Ubicación</h2></div>
      <LocationPreview settings={settings} hours={hours}/>
    </section>
  </SitePage>;
}

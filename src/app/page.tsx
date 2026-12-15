import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { publicContent } from '@/lib/settings';
import { featuredItems } from '@/lib/catalog';
import { formatMinute } from '@/lib/dates';
import { appOrigin, appUrl } from '@/lib/app-url';
import { SitePage } from '@/components/site-page';
import { HeroCollage, heroSelection, mobileFeatureCount } from '@/components/collage';
import { Gallery } from '@/components/gallery';
import { Availability } from '@/components/availability';
import { ServiceMenu, StyleLinks } from '@/components/catalog-content';
import { LocationPreview } from '@/components/location-content';
import { Wordmark } from '@/components/public-shell';
import { demoMode } from '@/lib/demo-config';

const heroServices = [
  ['corte-alternativo', 'cortes alternativos'], ['corte-diseno', 'cortes con diseño'], ['fleco', 'recortes de fleco'],
] as const;
const list = new Intl.ListFormat('es-MX');

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await publicContent();
  const title = `Cortes de cabello en Guadalupe, N.L. | ${settings.name}`;
  return {
    title: { absolute: title }, description: settings.description, alternates: { canonical: '/' },
    openGraph: { type: 'website', locale: 'es_MX', url: '/', title, siteName: settings.name, description: settings.description },
    twitter: { card: 'summary_large_image', title, description: settings.description },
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
    image: appUrl('/images/cortes/corte-013.jpeg'),
    openingHoursSpecification: hours.map(hour => ({
      '@type': 'OpeningHoursSpecification', dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][hour.weekday],
      opens: formatMinute(hour.startMinute), closes: hour.endMinute === 1440 ? '23:59' : formatMinute(hour.endMinute),
    })),
  };
  const chosen = featuredItems(haircuts, 6);
  const portfolio = photos.filter(photo => photo.portfolio);
  const heroPhotos = heroSelection(collage);
  const mobileHeroSources = new Set(heroPhotos.slice(0, mobileFeatureCount).map(photo => photo.src));
  // Lead with featured photos, then portraits outside the two full rows on phones.
  const rank = (photo: typeof portfolio[number]) => photo.featured ? 0 : mobileHeroSources.has(photo.fallback ?? photo.src) ? 2 : 1;
  const galleryPhotos = portfolio.sort((a, b) => rank(a) - rank(b));
  const cuts = heroServices.filter(([slug]) => services.some(service => service.slug === slug)).map(([, name]) => name);
  const description = cuts.length
    ? <>Hacemos {list.formatToParts(cuts).map(({ type, value }) =>
      type === 'element' ? <span key={value}>{value}</span> : value
    )}.</>
    : 'Consulta los servicios y horarios de la barbería.';

  return <SitePage>
    {!demoMode() && <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }}/>}
    <section className="hero" aria-labelledby="hero-title">
      <HeroCollage photos={heroPhotos}/>
      <div className="hero-content">
        <div className="hero-panel">
          <h1 id="hero-title"><Wordmark surface="dark" eager/></h1>
          <div className="hero-copy">
            <p>{description}</p>
            <Link href="/calendario" className="button">Ver horarios <ArrowRight size={18} aria-hidden="true"/></Link>
          </div>
        </div>
      </div>
    </section>

    {services.length > 0 && <section id="servicios" className="home-section home-services">
      <ServiceMenu services={featuredItems(services, 3)} preview/>
    </section>}

    {(galleryPhotos.length > 0 || chosen.length > 0) && <section id="cortes" className="site-width home-section home-haircuts">
      <div className="section-heading">
        <h2>{galleryPhotos.length ? 'Galería de cortes' : 'Estilos de corte'}</h2>
        <Link href="/cortes" className="more-link">Ver todos los cortes <ArrowRight size={18} aria-hidden="true"/></Link>
      </div>
      {galleryPhotos.length > 0 && <div className="home-portfolio">
        <Gallery photos={galleryPhotos} sizes="(max-width: 640px) 45vw, (max-width: 1620px) 22vw, 360px"/>
      </div>}
      {chosen.length > 0 && <StyleLinks styles={chosen}/>}
    </section>}

    <section id="disponibilidad" className="home-section availability-band">
      <div className="site-width availability-sheet">
        <div className="section-heading"><h2>Horarios para citas</h2><Link className="more-link" href="/calendario">Abrir calendario <ArrowRight size={18} aria-hidden="true"/></Link></div>
        <Availability/>
      </div>
    </section>

    <section id="ubicacion" className="site-width home-section home-location">
      <div className="section-heading"><h2>Ubicación y horarios</h2></div>
      <LocationPreview settings={settings} hours={hours}/>
    </section>
  </SitePage>;
}

import { pageMetadata } from '@/lib/public-metadata';
import { SalonSchema } from '@/components/structured-data';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { publicContent } from '@/lib/settings';
import { featuredItems } from '@/lib/catalog';
import { SitePage } from '@/components/site-page';
import { HeroCollage, heroSelection, mobileFeatureCount } from '@/components/collage';
import { Gallery } from '@/components/gallery';
import { Availability } from '@/components/availability';
import { ServiceMenu, StyleLinks } from '@/components/catalog-content';
import { LocationPreview } from '@/components/location-content';
import { Wordmark } from '@/components/public-shell';

const heroServices = [
  ['corte-alternativo', 'cortes alternativos'], ['corte-diseno', 'cortes con diseño'], ['fleco', 'recortes de fleco'],
] as const;
const list = new Intl.ListFormat('es-MX');

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await publicContent();
  const title = `Cortes de cabello en Guadalupe, N.L. | ${settings.name}`;
  const description = settings.description.includes(settings.address) ? settings.description : `${settings.description} ${settings.address}`;
  return { ...pageMetadata(title, description, '/'), title: { absolute: title } };
}

export default async function Home() {
  const catalog = await publicContent();
  const { settings, hours, services, haircuts, photos, collage } = catalog;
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
    <SalonSchema settings={settings} hours={hours} services={featuredItems(services, 3)}/>
    <section className="hero" aria-labelledby="hero-title">
      <HeroCollage photos={heroPhotos}/>
      <div className="hero-content">
        <div className="hero-panel">
          <h1 id="hero-title"><Wordmark surface="dark" alt="" eager/><span className="sr-only">{settings.name}</span></h1>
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

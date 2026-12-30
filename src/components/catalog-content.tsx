import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { money } from '@/lib/dates';
import { whatsapp, type Photo } from '@/lib/brand';
import { catalogPhotos, haircutCover, serviceCover, type CatalogHaircut, type CatalogService } from '@/lib/catalog';
import { MediaImage } from './media-image';
import { Gallery } from './gallery';
import { PageHeading } from './site-page';

export function CoverPhoto({ photo, className = 'catalog-cover', sizes = '(max-width: 700px) 92vw, (max-width: 1500px) 47vw, 700px' }: {
  photo: Photo; className?: string; sizes?: string;
}) {
  return <figure className={className}>
    <MediaImage src={photo.src} alt={photo.alt} fallback={photo.fallback} fill sizes={sizes}
      loading={className === 'menu-portrait' ? 'eager' : 'lazy'} fetchPriority={className === 'menu-portrait' ? 'high' : undefined}
      style={{ objectPosition: `${photo.x}% ${photo.y}%` }} unavailable={<span className="photo-unavailable">Foto no disponible</span>}/>
  </figure>;
}

export function StyleLinks({ styles }: { styles: CatalogHaircut[] }) {
  return <ul className="style-index">{styles.map(style => <li key={style.id}>
    <Link href={`/cortes/${style.slug}`}>{style.name}</Link>
  </li>)}</ul>;
}

export function ServiceFacts({ service }: { service: CatalogService }) {
  if (service.consultationOnly) return <p className="service-facts">Precio por cotizar</p>;
  if (service.priceCents === null) return null;
  return <p className="service-facts"><span>{money(service.priceCents).replace(/\.00$/, '')} <small>MXN</small></span>
    <span className="duration">{service.durationMinutes} min</span>
  </p>;
}

export function ServiceList({ services, level = 'h3' }: { services: CatalogService[]; level?: 'h2' | 'h3' }) {
  const Heading = level;
  return <div className="editorial-services">
    {services.map(service => <article className="editorial-service" key={service.id}>
      <Heading><Link href={`/servicios/${service.slug}`}>{service.name}</Link></Heading>
      <ServiceFacts service={service}/>
      {service.description && <p className="service-description">{service.description}</p>}
    </article>)}
  </div>;
}

export function ServiceMenu({ services, preview = false }: { services: CatalogService[]; preview?: boolean }) {
  const Heading = preview ? 'h2' : 'h1';
  const cover = services.map(serviceCover).find(Boolean);
  return <div className="site-width service-menu">
    {cover && <CoverPhoto className="menu-portrait" photo={cover} sizes="(max-width: 740px) 0px, (max-width: 1320px) 36vw, 480px"/>}
    <div className="menu-copy">
      <Heading>Servicios y precios</Heading>
      <ServiceList services={services} level={preview ? 'h3' : 'h2'}/>
      {preview
        ? <Link className="more-link" href="/servicios">Ver todos los servicios <ArrowRight size={18} aria-hidden="true"/></Link>
        : <Link className="button" href="/calendario">Ver horarios <ArrowRight size={18} aria-hidden="true"/></Link>}
    </div>
  </div>;
}

function Description({ text }: { text: string }) {
  return <div className="catalog-copy">{text.split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>;
}

function PhotoCollection({ photos, name }: { photos: Photo[]; name: string }) {
  if (!photos.length) return null;
  return <section className="catalog-photos" aria-label={`Fotografías de ${name}`}>
    {photos.length === 1 ? <CoverPhoto photo={photos[0]}/> : <Gallery photos={photos} initiallyExpanded sizes="(max-width: 700px) 45vw, (max-width: 1580px) 24vw, 360px"/>}
  </section>;
}

export function HaircutDetail({ style, services, related, bookingService, preview = false }: {
  style: CatalogHaircut; services: CatalogService[]; related: CatalogHaircut[]; bookingService?: string; preview?: boolean;
}) {
  const photos = catalogPhotos(haircutCover(style), style.gallery);
  return <>
    <PageHeading title={style.name} description={style.description}>
      {!preview && <Link href="/cortes" className="text-link breadcrumb">Ver todos los cortes</Link>}
    </PageHeading>
    <div className={`site-width catalog-detail${photos.length ? ' has-photos' : ''}`}>
      <PhotoCollection photos={photos} name={style.name}/>
      <div className="catalog-detail-main">
        {style.details && <Description text={style.details}/>}
        {services.length > 0 && <section><h2>Servicios relacionados</h2><ServiceList services={services}/></section>}
        {!preview && <div className="actions">
          <Link className="button" href={bookingService ? `/reservar?servicio=${bookingService}` : '/reservar'}>Reservar cita</Link>
        </div>}
      </div>
    </div>
    {related.length > 0 && <section className="site-width catalog-related"><h2>Otros cortes</h2><StyleLinks styles={related}/></section>}
  </>;
}

export function ServiceDetail({ service, styles, phone, canBook = false, preview = false }: {
  service: CatalogService; styles: CatalogHaircut[]; phone: string; canBook?: boolean; preview?: boolean;
}) {
  const photos = catalogPhotos(serviceCover(service), service.gallery);
  return <>
    <PageHeading title={service.name} description={service.description}>
      {!preview && <Link href="/servicios" className="text-link breadcrumb">Ver todos los servicios</Link>}
    </PageHeading>
    <div className={`site-width catalog-detail${photos.length ? ' has-photos' : ''}`}>
      <PhotoCollection photos={photos} name={service.name}/>
      <div className="catalog-detail-main">
        <ServiceFacts service={service}/>
        {service.details && <Description text={service.details}/>}
        {service.preparation && <section><h2>Antes de tu cita</h2><Description text={service.preparation}/></section>}
        {service.barbers.length > 0 && <section><h2>Barberos</h2><ul className="service-barbers">{service.barbers.map(({ barber }) =>
          <li key={barber.id}>{barber.name}</li>)}</ul></section>}
        {!preview && <div className="actions">
          {service.consultationOnly
            ? <a className="button button-outline" href={whatsapp(phone, `Hola, quisiera cotizar el servicio ${service.name}.`)}>Pedir cotización por WhatsApp</a>
            : canBook ? <Link className="button" href={`/reservar?servicio=${service.id}`}>Reservar cita</Link>
            : <Link className="text-link" href="/calendario">Ver horarios</Link>}
        </div>}
      </div>
    </div>
    {styles.length > 0 && <section className="site-width catalog-related"><h2>Cortes relacionados</h2><StyleLinks styles={styles}/></section>}
  </>;
}

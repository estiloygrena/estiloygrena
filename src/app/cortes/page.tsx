import Link from 'next/link';
import { publicContent } from '@/lib/settings';
import { haircutCover } from '@/lib/catalog';
import { pageMetadata } from '@/lib/public-metadata';
import { CoverPhoto, StyleLinks } from '@/components/catalog-content';
import { PageHeading, SitePage } from '@/components/site-page';
import { Gallery } from '@/components/gallery';

export const metadata = pageMetadata('Cortes', 'Estilos y portafolio de cortes de Estilo y Greña en Guadalupe, Nuevo León.', '/cortes');

export default async function Haircuts() {
  const { haircuts, photos, settings } = await publicContent();
  const illustrated = haircuts.flatMap(style => {
    const cover = haircutCover(style);
    return cover ? [{ style, cover }] : [];
  });
  const textOnly = haircuts.filter(style => !illustrated.some(item => item.style.id === style.id));
  const portfolio = photos.filter(photo => photo.portfolio);
  return <SitePage>
    <PageHeading title="Cortes" description="Cortes alternativos y texturizados."/>
    {illustrated.length > 0 && <section className="site-width catalog-section" aria-label="Estilos con fotografía">
      <div className="haircut-grid">{illustrated.map(({ style, cover }) => <article key={style.id}>
        <Link href={`/cortes/${style.slug}`}>
          <CoverPhoto photo={cover}/><h2>{style.name}</h2>
        </Link>
        {style.description && <p>{style.description}</p>}
      </article>)}</div>
    </section>}
    {textOnly.length > 0 && <section className="site-width catalog-section"><h2>Estilos</h2><StyleLinks styles={textOnly}/></section>}
    {portfolio.length > 0 && <section className="portfolio-section catalog-portfolio">
      <div className="site-width"><h2>Portafolio</h2><Gallery photos={portfolio} initiallyExpanded/></div>
    </section>}
    {!haircuts.length && !portfolio.length && <div className="site-width catalog-section"><a href={settings.instagram} className="text-link" target="_blank" rel="noopener noreferrer">Ver cortes en Instagram</a></div>}
  </SitePage>;
}

import Link from 'next/link';
import { Plus } from 'lucide-react';
import { publicContent } from '@/lib/settings';
import { haircutCover } from '@/lib/catalog';
import { pageMetadata } from '@/lib/public-metadata';
import { CoverPhoto, StyleLinks } from '@/components/catalog-content';
import { SitePage } from '@/components/site-page';
import { Gallery } from '@/components/gallery';

export const metadata = pageMetadata('Galería de cortes', 'Fotos de cortes y estilos de Estilo y Greña en Guadalupe, Nuevo León.', '/cortes');

export default async function Haircuts() {
  const { haircuts, photos, settings } = await publicContent();
  const illustrated = haircuts.flatMap(style => {
    const cover = haircutCover(style);
    return cover ? [{ style, cover }] : [];
  });
  const textOnly = haircuts.filter(style => !illustrated.some(item => item.style.id === style.id));
  const portfolio = photos.filter(photo => photo.portfolio);
  return <SitePage>
    <div className="site-width catalog-portfolio">
      <header className="lookbook-heading">
        <h1>Galería de cortes</h1>
        {textOnly.length > 0 && <details className="style-directory" open={!portfolio.length && !illustrated.length}>
          <summary>Estilos de corte <Plus size={18} aria-hidden="true"/></summary>
          <StyleLinks styles={textOnly}/>
        </details>}
      </header>
      <p className="muted gallery-intro">Explora cortes hechos en Guadalupe, Nuevo León. Guarda tu referencia y <Link className="underline" href="/servicios">consulta los servicios y precios</Link> antes de reservar.</p>
      {portfolio.length > 0 && <Gallery photos={portfolio} initiallyExpanded/>}
    </div>
    {illustrated.length > 0 && <section className="site-width catalog-section" aria-label="Estilos con fotografía">
      <div className="haircut-grid">{illustrated.map(({ style, cover }) => <article key={style.id}>
        <Link href={`/cortes/${style.slug}`}>
          <CoverPhoto photo={cover} sizes="(max-width: 700px) 45vw, (max-width: 1600px) 30vw, 480px"/><h2>{style.name}</h2>
        </Link>
        {style.description && <p>{style.description}</p>}
      </article>)}</div>
    </section>}
    {!haircuts.length && !portfolio.length && <div className="site-width catalog-section"><a href={settings.instagram} className="text-link" target="_blank" rel="noopener noreferrer">Ver cortes en Instagram</a></div>}
  </SitePage>;
}

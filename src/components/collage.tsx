import Image from 'next/image';
import type { CSSProperties } from 'react';
import { originalCollage, type Photo } from '@/lib/brand';
import { MediaImage } from './media-image';

const compactSizes = '(max-width: 600px) 34vw, (max-width: 950px) 25vw, 15vw';
const heroSizes = '(max-width: 480px) 33.34vw, (max-width: 820px) 25vw, (max-width: 1000px) 16.67vw, 14.29vw';
// The first six portraits frame the panel above and below on phones.
export const mobileFeatureCount = 6;

// New uploads fill existing positions, so a single upload can't add a whole row
// of duplicate photos. Keep the mohawk and green profile until the last two slots.
const uploadSlots = ['008', '010', '012', '009', '004', '013', '002', '001', '011', '005', '006', '014', '003', '007'];
export function heroSelection(collage: Photo[]) {
  const originals = collage.slice(0, originalCollage.length);
  const uploads = collage.slice(originalCollage.length);
  return originals.map(photo => uploads[uploadSlots.indexOf(photo.id)] ?? photo);
}

export function HeroCollage({ photos }: { photos: Photo[] }) {
  return <div className="hero-grid" aria-hidden="true">
    {photos.map((photo, index) => (
      <span className="collage-tile" key={photo.id} data-photo={photo.id}>
        <CollageImage photo={photo} index={index} sizes={heroSizes} quality={85} eager={index < mobileFeatureCount}/>
      </span>
    ))}
  </div>;
}

function CollageImage({ photo, index, sizes, quality, eager = false }: {
  photo: Photo; index: number; sizes: string; quality: number; eager?: boolean;
}) {
  const style = { objectPosition: `${photo.x}% clamp(0%, ${photo.y}% + var(--crop-offset-y, 0%), 100%)` };
  return photo.src.startsWith('/')
    ? <Image src={photo.src} alt="" fill sizes={sizes} fetchPriority={index < 2 ? 'high' : undefined} quality={quality} style={style} loading={eager ? 'eager' : 'lazy'}/>
    : <MediaImage src={photo.src} fallback={originalCollage[index % originalCollage.length].src} alt="" fill
      sizes={sizes} fetchPriority={index < 2 ? 'high' : undefined} quality={quality} style={style} loading={eager ? 'eager' : 'lazy'}/>;
}

export function Collage({ items }: { items?: Photo[] }) {
  const photos = items?.length ? items : originalCollage;
  const count = Math.max(14, photos.length);
  const desktop = Math.ceil(count / 7), tablet = Math.ceil(count / 4), mobile = Math.ceil(count / 3);
  const total = Math.max(desktop * 7, tablet * 4, mobile * 3);
  const tiles = Array.from({ length: total }, (_, index) => photos[(index < count ? index : index - count + 4) % photos.length]);
  const sizing = { '--desktop-rows': desktop, '--tablet-rows': tablet, '--mobile-rows': mobile } as CSSProperties;
  return <div className="collage collage-compact" aria-hidden="true" style={sizing}>
    {tiles.map((photo, index) => <span key={`${photo.id}-${index}`}
      className={`collage-tile ${index >= desktop * 7 ? 'extra-desktop' : ''} ${index >= tablet * 4 ? 'extra-tablet' : ''} ${index >= mobile * 3 ? 'extra-mobile' : ''}`}>
      <CollageImage photo={photo} index={index} sizes={compactSizes} quality={65} eager={index < 3}/>
    </span>)}
  </div>;
}

import Image from 'next/image';
import type { CSSProperties } from 'react';
import { collageOrder, initialPhotos, type Photo } from '@/lib/brand';
import { MediaImage } from './media-image';

const fallback = collageOrder.map(id => initialPhotos[id - 1]);
export function Collage({ items, compact = false }: { items?: Photo[]; compact?: boolean }) {
  const photos = items?.length ? items : fallback;
  const count = Math.max(14, photos.length);
  const desktop = Math.ceil(count / 7), tablet = Math.ceil(count / 4), mobile = Math.ceil(count / 3);
  const total = Math.max(desktop * 7, tablet * 4, mobile * 3);
  const tiles = Array.from({ length: total }, (_, index) => photos[(index < count ? index : index - count + 4) % photos.length]);
  const sizing = { '--desktop-rows': desktop, '--tablet-rows': tablet, '--mobile-rows': mobile } as CSSProperties;
  return <div className={`collage ${compact ? 'collage-compact' : ''}`} aria-hidden="true" style={sizing}>
    {tiles.map((photo, index) => <span key={`${photo.id}-${index}`}
      className={`collage-tile ${index >= desktop * 7 ? 'extra-desktop' : ''} ${index >= tablet * 4 ? 'extra-tablet' : ''} ${index >= mobile * 3 ? 'extra-mobile' : ''}`}>
      {photo.src.startsWith('/') ? <Image src={photo.src} alt="" fill sizes="(max-width: 600px) 34vw, (max-width: 950px) 25vw, 15vw" quality={65}
        style={{ objectPosition: `${photo.x}% ${photo.y}%` }} loading={!compact && index < 7 ? 'eager' : 'lazy'}
        fetchPriority={!compact && index === 0 ? 'high' : undefined}/>
        : <MediaImage src={photo.src} fallback={fallback[index % fallback.length].src} alt="" fill
          sizes="(max-width: 600px) 34vw, (max-width: 950px) 25vw, 15vw" quality={65} style={{ objectPosition: `${photo.x}% ${photo.y}%` }}/>}
    </span>)}
  </div>;
}

'use client';

import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { Photo } from '@/lib/brand';
import { MediaImage } from './media-image';

export function Gallery({ photos, initiallyExpanded = false }: { photos: Photo[]; initiallyExpanded?: boolean }) {
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const [all, setAll] = useState(initiallyExpanded);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const touch = useRef<number | null>(null);
  const reduced = useReducedMotion();
  const move = (by: number) => setIndex(i => (i + by + photos.length) % photos.length);
  const item = photos[index];
  if (!item) return null;
  return <>
    <div className="portfolio-grid">
      {photos.slice(0, all ? photos.length : 4).map((photo, i) => <button className="portfolio-photo" key={photo.id} type="button"
        aria-label={`Ver foto ${i + 1}. ${photo.alt}`} onClick={event => {
          trigger.current = event.currentTarget;
          setIndex(i);
          setShown(true);
          dialog.current?.showModal();
        }}>
        <MediaImage src={photo.src} fallback={photo.fallback} alt={photo.alt} fill sizes="(max-width: 620px) 48vw, 24vw" style={{ objectPosition: `${photo.x}% ${photo.y}%` }}
          unavailable={<span className="photo-unavailable">Foto no disponible</span>}/>
        <span className="photo-expand" aria-hidden="true"><Maximize2 size={16}/></span>
      </button>)}
    </div>
    {!initiallyExpanded && photos.length > 4 && <button className="button button-light gallery-more" type="button" onClick={() => setAll(value => !value)} aria-expanded={all}>{all ? 'Ver menos fotos' : 'Ver todas las fotos'}</button>}
    <dialog ref={dialog} className="lightbox" aria-label="Fotografía de corte"
      onClose={() => { setShown(false); trigger.current?.focus(); }}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
      onKeyDown={event => { if (event.key === 'ArrowLeft') move(-1); if (event.key === 'ArrowRight') move(1); }}
      onTouchStart={event => { touch.current = event.touches[0].clientX; }}
      onTouchEnd={event => {
        if (touch.current !== null && Math.abs(event.changedTouches[0].clientX - touch.current) > 45) move(event.changedTouches[0].clientX > touch.current ? -1 : 1);
        touch.current = null;
      }}>
      <button className="icon-button lightbox-close" type="button" aria-label="Cerrar foto" onClick={() => dialog.current?.close()} autoFocus><X size={20} aria-hidden="true"/></button>
      <button className="icon-button lightbox-prev" type="button" aria-label="Foto anterior" onClick={() => move(-1)}><ChevronLeft size={20} aria-hidden="true"/></button>
      {shown && <motion.figure key={item.id} initial={{ opacity: reduced ? 1 : 0.55 }} animate={{ opacity: 1 }} transition={{ duration: .16 }}>
        <div><MediaImage src={item.src} fallback={item.fallback} alt={item.alt} fill sizes="90vw" quality={85}
          unavailable={<p className="photo-unavailable">No pudimos cargar esta foto.</p>}/></div>
        <figcaption aria-live="polite">{index + 1} / {photos.length} · {item.caption || item.alt}</figcaption>
      </motion.figure>}
      <button className="icon-button lightbox-next" type="button" aria-label="Siguiente foto" onClick={() => move(1)}><ChevronRight size={20} aria-hidden="true"/></button>
    </dialog>
  </>;
}

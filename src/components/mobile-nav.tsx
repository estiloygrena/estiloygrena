'use client';

import { Menu, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SiteNav } from './site-nav';

export function MobileNav({ children, wordmark }: { children: ReactNode; wordmark: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState(false);
  const reduced = useReducedMotion();
  const activeNow = useRef(false);
  const close = () => {
    activeNow.current = false;
    setActive(false);
  };

  useEffect(() => {
    if (active) dismiss.current?.focus();
  }, [active]);

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeAtDesktop = () => { if (desktop.matches && dialog.current?.open) close(); };
    desktop.addEventListener('change', closeAtDesktop);
    return () => desktop.removeEventListener('change', closeAtDesktop);
  }, []);

  return <div className="mobile-nav">
    <button type="button" ref={trigger} className="icon-button menu-trigger" aria-label="Menú de navegación"
      aria-haspopup="dialog" aria-expanded={active} aria-controls="menu-movil" onClick={() => {
        dialog.current?.showModal();
        activeNow.current = true;
        setActive(true);
      }}><Menu size={23} aria-hidden="true"/></button>
    <dialog id="menu-movil" ref={dialog} className="mobile-menu" aria-label="Menú de navegación"
      onCancel={event => { event.preventDefault(); close(); }}
      onClose={() => { close(); trigger.current?.focus(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <AnimatePresence onExitComplete={() => { if (!activeNow.current) dialog.current?.close(); }}>
        {active && <motion.div className="menu-sheet" initial={{ x: reduced ? 0 : 24 }}
          animate={{ x: 0 }} exit={{ x: reduced ? 0 : 18 }} transition={{ duration: reduced ? 0 : 0.18 }}>
          <div className="menu-top">{wordmark}<button ref={dismiss} className="icon-button" type="button"
            aria-label="Cerrar menú" onClick={close}><X size={22} aria-hidden="true"/></button></div>
          <SiteNav className="menu-links" label="Navegación móvil" onNavigate={close} booking/>
          <div className="menu-social">{children}</div>
        </motion.div>}
      </AnimatePresence>
    </dialog>
  </div>;
}

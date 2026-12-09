'use client';

import { useState } from 'react';

export function CopyLink({ href, label = 'Copiar enlace de mi cita' }: { href: string; label?: string }) {
  const [notice, setNotice] = useState('');
  return <><button type="button" className="button button-outline" onClick={async () => {
    try {
      await navigator.clipboard.writeText(new URL(href, window.location.origin).toString());
      setNotice('Enlace copiado.');
    } catch { setNotice('Abre la cita y copia la dirección del navegador.'); }
  }}>{label}</button>{notice && <span role="status">{notice}</span>}</>;
}

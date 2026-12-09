'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function BatchUpload() {
  const [files, setFiles] = useState<{ file: File; alt: string; error?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const router = useRouter();
  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !files.length) return;
    setBusy(true); setMessage('');
    const errors: typeof files = [];
    for (const item of files) {
      const form = new FormData();
      form.set('image', item.file);
      form.set('alt', item.alt);
      try {
        const result = await fetch('/api/admin/galeria', { method: 'POST', body: form });
        if (!result.ok) {
          const detail = (await result.json().catch(() => null))?.error;
          throw new Error(detail || 'La foto no pudo subirse. Revisa el tamaño del archivo.');
        }
      } catch (failure) { errors.push({ ...item, error: failure instanceof Error ? failure.message : 'No se pudo subir.' }); }
    }
    setMessage(`Fotos guardadas: ${files.length - errors.length}.`);
    setFiles(errors); setBusy(false); router.refresh();
  }
  return <form onSubmit={send} className="stack">
    <label className="field">Selecciona fotos JPEG, PNG o WebP de hasta 3.7 MB
      <input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
        setFiles(Array.from(event.target.files ?? [], file => ({ file, alt: '' })));
        event.target.value = '';
      }}/></label>
    {files.map((item, index) => <label key={`${item.file.name}-${index}`} className="field">Texto alternativo de {item.file.name}
      <input required minLength={3} maxLength={180} disabled={busy} value={item.alt}
        onChange={event => setFiles(previous => previous.map((other, i) => i === index ? { ...other, alt: event.target.value } : other))}/>
      {item.error && <span role="alert">{item.error}</span>}
    </label>)}
    <div><button className="button" type="submit" disabled={busy || !files.length}>{busy ? 'Subiendo…' : 'Subir fotos'}</button></div>
    {message && <p role="status">{message}</p>}
  </form>;
}

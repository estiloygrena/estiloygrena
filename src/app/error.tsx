'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main id="contenido" className="empty-page stack"><h1>Algo salió mal</h1><p>Intenta cargar la página de nuevo.</p><div><button className="button" onClick={reset}>Reintentar</button></div></main>;
}

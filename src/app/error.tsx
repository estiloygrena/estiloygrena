'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main id="contenido" className="empty-page stack"><h1>No se pudo cargar la página</h1><div><button className="button" onClick={reset}>Reintentar</button></div></main>;
}

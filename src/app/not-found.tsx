import Link from 'next/link';
export default function NotFound() {
  return <main id="contenido" className="empty-page stack"><h1>Página no encontrada</h1><p>Verifica el enlace o vuelve al inicio.</p><div><Link className="button" href="/">Volver al inicio</Link></div></main>;
}

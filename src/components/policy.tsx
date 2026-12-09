import { publicContent } from '@/lib/settings';
import { Footer, Header } from '@/components/public-shell';
export async function Policy({ kind }: { kind: 'terms' | 'privacy' }) {
  const { settings, hours } = await publicContent();
  return <><Header info={settings}/><main id="contenido" className="site-width policy-wrap">
    <h1>{kind === 'privacy' ? 'Aviso de privacidad' : 'Términos de reservación'}</h1>
    {settings[kind].split(/\n\s*\n/).filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}
  </main><Footer info={settings} hours={hours}/></>;
}

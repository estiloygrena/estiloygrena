import { publicContent } from '@/lib/settings';
import { Collage } from './collage';
import { Header, Footer } from './public-shell';
export async function FlowPage({ children }: { children: React.ReactNode }) {
  const { settings, hours, collage } = await publicContent();
  return <><Header info={settings}/><main id="contenido" className="flow-page"><Collage items={collage} compact/>
    <div className="site-width flow-inner"><div className="flow-panel">{children}</div></div>
  </main><Footer info={settings} hours={hours}/></>;
}

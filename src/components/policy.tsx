import { publicContent } from '@/lib/settings';
import { Footer, Header } from '@/components/public-shell';
export async function Policy({ kind }: { kind: 'terms' | 'privacy' }) {
  const { settings, hours } = await publicContent();
  return <><Header info={settings}/><main id="contenido" className="site-width policy-wrap">
    <h1>{kind === 'privacy' ? 'Aviso de privacidad' : 'Términos de reservación'}</h1>
    {settings[kind].split(/\n\s*\n/).filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}
    {kind === 'privacy' && <>
      <p>Al pagar en línea compartimos con Mercado Pago el correo que nos proporcionas, el concepto y el importe. Los datos de tu tarjeta se capturan en su sitio. La barbería no guarda el número de tarjeta ni el código de seguridad.</p>
      <p>Si lo autorizas, compartimos con Meta tu teléfono y los datos de tu cita y pago necesarios para enviarte avisos por WhatsApp. Registramos tu autorización y el estado de entrega. No enviamos publicidad. Puedes retirar el permiso desde tu enlace privado o responder BAJA. Tu cita seguirá vigente.</p>
    </>}
  </main><Footer info={settings} hours={hours}/></>;
}

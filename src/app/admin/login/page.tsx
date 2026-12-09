import Link from 'next/link';
import { redirect } from 'next/navigation';
import { login } from '../actions';
import { getAdmin } from '@/lib/auth';
import { AdminForm } from '@/components/admin-form';
import { Field, save } from '@/components/admin-fields';
import { Wordmark } from '@/components/public-shell';
import { demoMode } from '@/lib/demo-config';

export default async function Login() {
  if (await getAdmin()) redirect('/admin');
  return <main id="contenido" className="login-wrap"><section className="login-panel">
    <Link href="/" className="brand-link"><Wordmark name="Estilo y Greña"/></Link>
    <h1>Administración</h1>
    {demoMode() && !process.env.DATABASE_URL ? <p>Inicia la vista previa con su base de datos local para probar la administración.</p> : <AdminForm action={login}>
      <div className="stack">
        <Field name="username" label="Usuario" required autoComplete="username" maxLength={100}/>
        <Field name="password" label="Contraseña" type="password" required autoComplete="current-password" maxLength={128}/>
        {save('Iniciar sesión')}
      </div>
    </AdminForm>}
    <Link href="/" className="text-link">Volver al sitio</Link>
  </section></main>;
}

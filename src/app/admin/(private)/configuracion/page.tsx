import { appUrl } from '@/lib/app-url';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { defaults } from '@/lib/settings';
import { AdminForm } from '@/components/admin-form';
import { AdminHeading, Check, Field, Select, TextArea, policyOptions, save } from '@/components/admin-fields';
import { Wordmark } from '@/components/public-shell';
import { whatsappReady } from '@/lib/whatsapp-config';
import { noticeLabels, type Notice } from '@/lib/templates';
import Link from 'next/link';
import { paymentBlocker, paymentConfig } from '@/lib/config';
import { demoMode } from '@/lib/demo-config';

export const metadata = { title: 'Configuración' };
export default async function SettingsPage() {
  await requireAdmin();
  const config = await db().businessSettings.findUnique({ where: { id: 1 } }) ?? defaults;
  const blocker = paymentBlocker();
  const demo = demoMode();
  const wa = whatsappReady();
  const failed = await db().notificationJob.findMany({ where: { status: 'FAILED' }, include: {
    appointment: { select: { reference: true } },
  }, orderBy: { nextRun: 'desc' }, take: 30 });
  return <><AdminHeading title="Configuración" description="Información del negocio, reservaciones y políticas públicas."/>
    <section className="admin-card stack"><h2>Reservaciones en línea</h2>
      <AdminForm command="business"><input type="hidden" name="group" value="booking"/>
        <div className="stack">
          <Check name="bookingEnabled" label="Aceptar nuevas reservaciones en línea" value={config.bookingEnabled}/>
          <p className="muted">Desactiva esta opción para pausar citas nuevas. La página y las citas existentes siguen disponibles.</p>
          <div className="actions"><Check name="allowInShop" label="Habilitar pago en barbería" value={config.allowInShop}/>
            <Check name="onlineEnabled" label={demo ? 'Habilitar pagos de prueba' : 'Habilitar Mercado Pago'}
              value={config.onlineEnabled} disabled={Boolean(blocker) && !config.onlineEnabled}/></div>
          {!demo && <p className="muted">La configuración general solo aplica a los servicios que la heredan. En Servicios puedes activar el anticipo y ofrecer también el total y el pago en el local.</p>}
          {blocker && <p className="notice" role="alert">{blocker} {!demo && 'Después de cambiar las variables en Vercel, vuelve a desplegar y recarga esta página.'}</p>}
          {!demo && !blocker && <p className="muted">Checkout Pro por redirección · {config.onlineEnabled
            ? 'Habilitado. Revisa en Servicios qué formas de pago ofrece cada ficha.'
            : 'Disponible. Marca Habilitar Mercado Pago y guarda los cambios.'}</p>}
          <div className="form-grid">
            <Select name="startIntervalMinutes" label="Intervalo de inicio de citas" value={String(config.startIntervalMinutes)}
              options={[15, 30, 60].map(value => ({ id: String(value), name: `${value} minutos` }))}/>
            <Select name="defaultPolicy" label="Forma de pago predeterminada" value={config.defaultPolicy} options={policyOptions}/>
            <Field name="preparationMinutes" label="Preparación antes de cada cita (minutos)" type="number" min={0} max={120} value={config.preparationMinutes} required/>
            <Field name="cleanupMinutes" label="Limpieza después de cada cita (minutos)" type="number" min={0} max={120} value={config.cleanupMinutes} required/>
            <Field name="deposit" label="Anticipo fijo en MXN" type="number" min={0} step=".01" value={config.depositCents / 100}/>
            <Field name="percent" label="Anticipo en porcentaje" type="number" min={0} max={100} value={config.depositPercent}/>
            <Field name="bookingHorizon" label="Días para reservar a futuro" type="number" value={config.bookingHorizon} min={1} max={180} required/>
            <Field name="minimumNoticeMinutes" label="Anticipación mínima (minutos)" type="number" value={config.minimumNoticeMinutes} min={0} max={10080} required/>
            <Field name="holdMinutes" label="Vigencia del apartado (minutos)" type="number" value={config.holdMinutes} min={5} max={60} required/>
            <Field name="cancellationMinutes" label="Anticipación para cancelar (minutos)" type="number" value={config.cancellationMinutes} min={0} max={10080} required/>
            <Field name="rescheduleMinutes" label="Anticipación para cambiar horario (minutos)" type="number" value={config.rescheduleMinutes} min={0} max={10080} required/>
          </div>
          <p className="muted">La preparación y la limpieza reservan tiempo adicional para citas nuevas. La duración y los intervalos de las citas registradas se conservan.</p>
          <Check name="allowReschedule" label="Permitir cambios de horario desde el enlace privado" value={config.allowReschedule}/>
          {save()}
        </div>
      </AdminForm>
    </section>
    {!demo && <section className="admin-card stack">
      <h2>Integraciones y avisos</h2>
      <details className="control-details"><summary>Direcciones para los proveedores</summary>
        <p>Mercado Pago · {appUrl('/webhooks')}</p>
        <p>WhatsApp · {appUrl('/api/whatsapp/webhook')}</p>
        <p>Programador · {appUrl('/api/jobs')}</p>
        <p>Usa el dominio HTTPS del entorno correspondiente. Las direcciones locales no reciben avisos externos.</p>
      </details>
      <p>Mercado Pago · {paymentConfig() ? (paymentConfig()?.mode === 'sandbox' ? 'Credenciales de prueba' : 'Credenciales de producción')
        : process.env.MERCADO_PAGO_ACCESS_TOKEN || process.env.MERCADO_PAGO_PUBLIC_KEY ? 'Configuración incompleta' : 'Desactivado'}</p>
      {paymentConfig() && <AdminForm command="integration-health"><input type="hidden" name="provider" value="mp"/>{save('Verificar cuenta de cobro')}</AdminForm>}
      <p>WhatsApp · {wa ? 'Credenciales configuradas' : process.env.WHATSAPP_ENABLED === 'true' ? 'Configuración incompleta' : 'Desactivado'}</p>
      {wa && <AdminForm command="integration-health"><input type="hidden" name="provider" value="wa"/>{save('Verificar número y plantillas')}</AdminForm>}
      <AdminForm command="notice-config"><div className="stack">
        <Check name="customerWhatsApp" label="Enviar avisos a clientes que acepten recibirlos" value={config.customerWhatsApp} disabled={!wa && !config.customerWhatsApp}/>
        <Field name="reminderMinutes" label="Minutos antes de la cita, separados por comas" value={config.reminderMinutes.join(', ')}/>
        <p className="muted">Hasta cuatro recordatorios para citas nuevas o reprogramadas. Deja el campo vacío para omitirlos. Verifica el programador y las plantillas antes de activar los avisos.</p>
        <Check name="businessWhatsApp" label="Enviar avisos al equipo autorizado" value={config.businessWhatsApp} disabled={!wa && !config.businessWhatsApp}/>
        <Field name="businessRecipients" label="Teléfonos del equipo con código de país, separados por comas" value={config.businessRecipients.join(', ')}/>
        {save('Guardar avisos')}
      </div></AdminForm>
      {failed.map(job => <div key={job.id} className="admin-row"><Link className="text-link" href={'/admin/citas/' + job.appointmentId}>
        {job.appointment.reference} · {noticeLabels[job.kind as Notice]} · {job.lastError}</Link>
        <AdminForm command="notice-retry" id={job.id}>{save('Reintentar envío')}</AdminForm></div>)}
    </section>}
    <details className="admin-card admin-detail"><summary>Perfil y ubicación</summary>
      <AdminForm command="business"><input type="hidden" name="group" value="identity"/>
        <div className="stack">
          <div className="form-grid">
            <Field name="name" label="Nombre" value={config.name} required maxLength={100}/>
            <Field name="phone" label="WhatsApp con código de país" value={config.phone} type="tel" required/>
            <Field name="address" label="Dirección" value={config.address} required/>
            <Field name="instagram" label="Instagram" value={config.instagram} type="url" required/>
            <Field name="tiktok" label="TikTok" value={config.tiktok} type="url" required/>
            <Field name="directions" label="Liga para llegar" value={config.directions} type="url" required/>
            <Field name="mapEmbed" label="Liga del mapa insertado" value={config.mapEmbed} type="url" required/>
            <TextArea name="description" label="Descripción" value={config.description} maxLength={180} required/>
          </div><Wordmark surface="light" alt="Logotipo del sitio"/>{save()}
        </div>
      </AdminForm>
    </details>
    <details className="admin-card admin-detail"><summary>Privacidad y términos de reservación</summary>
      <AdminForm command="business"><input type="hidden" name="group" value="policies"/><div className="stack">
        <TextArea name="privacy" label="Aviso de privacidad" value={config.privacy} maxLength={12000} required/>
        <TextArea name="terms" label="Términos de reservación" value={config.terms} maxLength={12000} required/>
        <TextArea name="paidCancellation" label="Política de reembolsos para el cliente" value={config.paidCancellation} maxLength={450} required/>
        {save()}
      </div></AdminForm>
    </details>
  </>;
}

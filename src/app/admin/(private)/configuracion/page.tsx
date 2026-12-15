import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { defaults } from '@/lib/settings';
import { AdminForm } from '@/components/admin-form';
import { AdminHeading, Check, Field, Select, TextArea, policyOptions, save } from '@/components/admin-fields';
import { Wordmark } from '@/components/public-shell';
import { paymentAvailable } from '@/lib/config';
import { demoMode } from '@/lib/demo-config';

export const metadata = { title: 'Configuración' };
export default async function SettingsPage() {
  await requireAdmin();
  const config = await db().businessSettings.findUnique({ where: { id: 1 } }) ?? defaults;
  const online = paymentAvailable();
  const demo = demoMode();
  return <><AdminHeading title="Configuración" description="Información del negocio, reservaciones y políticas públicas."/>
    <section className="admin-card stack"><h2>Reservaciones en línea</h2>
      <AdminForm command="business"><input type="hidden" name="group" value="booking"/>
        <div className="stack">
          <Check name="bookingEnabled" label="Aceptar nuevas reservaciones en línea" value={config.bookingEnabled}/>
          <p className="muted">Desactiva esta opción para pausar citas nuevas. La página y las citas existentes siguen disponibles.</p>
          <div className="actions"><Check name="allowInShop" label="Habilitar pago en barbería" value={config.allowInShop}/>
            <Check name="onlineEnabled" label={demo ? 'Habilitar pagos de prueba' : 'Habilitar Mercado Pago'}
              value={config.onlineEnabled} disabled={!online && !config.onlineEnabled}/></div>
          {!online && <p className="muted">Mercado Pago no está configurado. Puedes aceptar pagos en barbería si están habilitados.</p>}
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

'use client';

import { useActionState, useState } from 'react';
import { Calendar, type Selection } from './calendar';
import { manage } from '@/app/reservacion/[token]/actions';
import { useRouter } from 'next/navigation';

export function ManageControls({ consent, token, canCancel, canReschedule, canPay, today, lastDay, refund }: {
  consent: boolean; token: string; canCancel: boolean; canReschedule: boolean; canPay: boolean; today: string; lastDay: string; refund: string;
}) {
  const [state, action, busy] = useActionState(manage.bind(null, token), {});
  const [slot, setSlot] = useState<Selection | null>(null);
  const router = useRouter();
  return <div className="stack">
    {canPay && <div className="actions"><form action={action}><button className="button" name="action" value="pay" disabled={busy}>Continuar al pago</button></form>
      <button type="button" className="button button-outline" onClick={() => router.refresh()}>Actualizar estado</button></div>}
    {canReschedule && <details className="control-details"><summary>Cambiar de horario</summary><form action={action}>
      <input type="hidden" name="day" value={slot?.day ?? ''}/><input type="hidden" name="minute" value={slot?.minute ?? ''}/>
      <Calendar today={today} lastDay={lastDay} token={token} value={slot} onChange={setSlot}/>
      <button className="button" name="action" value="move" disabled={busy || slot?.minute === undefined}>Guardar nuevo horario</button>
    </form></details>}
    {canCancel && <details className="control-details"><summary>Cancelar cita</summary><form className="stack" action={action}>
      <p>{refund}</p><div><button className="button button-outline" name="action" value="cancel" disabled={busy}>Confirmar cancelación</button></div>
    </form></details>}
    {consent && <form action={action}><button className="text-link" name="action" value="withdraw" disabled={busy}>Desactivar avisos de WhatsApp para esta cita</button></form>}
    {state.error && <p className="notice" role="alert">{state.error}</p>}
    {state.success && <p className="notice" role="status">{state.success}</p>}
  </div>;
}

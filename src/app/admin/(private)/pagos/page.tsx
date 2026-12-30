import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { dateLabel, money, timeLabel } from '@/lib/dates';
import { paymentProviderLabels, transactionLabels } from '@/lib/labels';
import { demoMode } from '@/lib/demo-config';
import { finance } from '@/lib/admin-finance';
import { AdminHeading, Field, save } from '@/components/admin-fields';
import { AdminForm } from '@/components/admin-form';
import { canReconcile } from '@/lib/config';

export const metadata = { title: 'Pagos' };
export default async function Payments({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  await requireAdmin();
  const demo = demoMode();
  const online = canReconcile();
  const now = new Date();
  const page = Math.max(1, Math.min(500, Number.parseInt((await searchParams).pagina ?? '1', 10) || 1));
  const [data, rows, issues, pending] = await Promise.all([
    finance(now), db().paymentTransaction.findMany({ include: { appointment: { select: { id: true, reference: true } } },
      orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }], take: 31, skip: (page - 1) * 30 }),
    db().webhookEvent.findMany({ where: { outcome: 'VERIFY_DETAILS' }, orderBy: { createdAt: 'desc' }, take: 25, distinct: ['providerId'] }),
    db().appointment.findMany({ where: { OR: [{ status: 'HELD', expiresAt: { gt: now } }, { causedAttention: true },
        { attempt: { orders: { some: { state: { in: ['SUBMITTED','READY','PENDING','REVIEW'] } } } } },
        { transactions: { some: { refunds: { some: { completedAt: null } } } } }] },
      include: { attempt: true, transactions: { include: { refunds: true } } }, orderBy: { updatedAt: 'desc' }, take: 30 }),
  ]);
  return <><AdminHeading title="Pagos" description="Cobros registrados, reembolsos y conciliación."/>
    <div className="admin-metrics"><div><span>Apartados pendientes</span><strong>{data.pending}</strong></div>
      <div><span>Saldos pendientes</span><strong>{money(data.outstanding)}</strong></div>
      <div><span>Ingresos netos del mes</span><strong>{money(data.periods[2].net)}</strong></div></div>
    <section className="admin-card stack"><h2>Conciliación</h2>
      {!online && <p className="muted">Mercado Pago no está configurado. Los cobros en barbería siguen disponibles.</p>}
      {pending.map(item => <div key={item.id} className="admin-row">
        <Link className="text-link" href={`/admin/citas/${item.id}`}>{item.reference} · {item.causedAttention ? 'Requiere revisión' : item.transactions.some(t => t.refunds.some(r => !r.completedAt)) ? 'Reembolso por verificar' : 'Pendiente de pago'}</Link>
        {online && item.attempt && <AdminForm command="reconcile" id={item.id}>{save(demo ? 'Conciliar pago de prueba' : 'Consultar Mercado Pago')}</AdminForm>}
      </div>)}
      {issues.map(item => <p key={item.id} className="notice">Verifica en Mercado Pago el ID {item.providerId}. Los datos recibidos no coinciden con el registro de la cita.</p>)}
      {online && !demo && <details className="control-details"><summary>Consultar un pago por ID</summary>
        <AdminForm command="provider-reconcile"><div className="stack"><Field name="providerId" label="ID de orden o de pago anterior" required maxLength={51}/>{save('Consultar pago')}</div></AdminForm>
      </details>}
    </section>
    <section className="admin-card stack"><h2>Movimientos</h2>
      {!rows.length && <p>No hay movimientos registrados.</p>}
      {rows.slice(0, 30).map(item => <div className="admin-row" key={item.id}><div><strong>{money(item.amountCents)} · {transactionLabels[item.status]}</strong>
        <p>{paymentProviderLabels[item.provider]} · {dateLabel(item.occurredAt)} · {timeLabel(item.occurredAt)}</p>
        {!!item.refundedCents && <p>Reembolso: {money(item.refundedCents)}</p>}</div>
        <Link className="text-link" href={`/admin/citas/${item.appointment.id}`}>{item.appointment.reference}</Link></div>)}
      {(page > 1 || rows.length > 30) && <div className="actions">{page > 1 && <Link href={`/admin/pagos?pagina=${page - 1}`} className="button button-outline">Anterior</Link>}
        {rows.length > 30 && <Link href={`/admin/pagos?pagina=${page + 1}`} className="button button-outline">Siguiente</Link>}</div>}
    </section>
  </>;
}

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { db } from '@/lib/db';
import { haircutCatalog, serviceCatalog } from '@/lib/catalog';
import { HaircutDetail, ServiceDetail } from '@/components/catalog-content';

export const metadata = { title: 'Vista previa', robots: { index: false, follow: false } };

export default async function Preview({ params }: { params: Promise<{ tipo: string; id: string }> }) {
  await requireAdmin();
  const { tipo, id } = await params;
  if (!z.uuid().safeParse(id).success || !['cortes', 'servicios'].includes(tipo)) notFound();
  if (tipo === 'cortes') {
    const style = await db().haircutStyle.findUnique({ where: { id }, include: haircutCatalog });
    if (!style) notFound();
    const services = await db().service.findMany({ where: { active: true, haircuts: { some: { haircutId: id } } }, include: serviceCatalog });
    return <div className="admin-catalog-preview">
      <Link href="/admin/cortes" className="text-link">Volver al editor de cortes</Link>
      <HaircutDetail style={style} services={services} related={[]} preview/>
    </div>;
  }
  const service = await db().service.findUnique({ where: { id }, include: serviceCatalog });
  if (!service) notFound();
  const styles = await db().haircutStyle.findMany({ where: { active: true, services: { some: { serviceId: id } } }, include: haircutCatalog });
  return <div className="admin-catalog-preview">
    <Link href="/admin/servicios" className="text-link">Volver al editor de servicios</Link>
    <ServiceDetail service={service} styles={styles} phone="" preview/>
  </div>;
}

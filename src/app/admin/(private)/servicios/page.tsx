import Link from 'next/link';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { money } from '@/lib/dates';
import { settings } from '@/lib/settings';
import { paymentBlocker } from '@/lib/config';
import { offer } from '@/lib/bookings';
import { AdminForm } from '@/components/admin-form';
import { AdminHeading, Check, Field, Select, TextArea, policyOptions, save } from '@/components/admin-fields';
import { CatalogMediaFields } from '@/components/admin-catalog-fields';

export const metadata = { title: 'Servicios' };
export default async function Services() {
  await requireAdmin();
  const [services, barbers, styles, library, config] = await Promise.all([
    db().service.findMany({ include: { barbers: true, gallery: true, haircuts: true }, orderBy: [{ position: 'asc' }, { name: 'asc' }] }),
    db().barber.findMany({ orderBy: { name: 'asc' } }),
    db().haircutStyle.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, active: true } }),
    db().galleryImage.findMany({ include: { asset: true }, orderBy: [{ active: 'desc' }, { position: 'asc' }, { alt: 'asc' }] }),
    settings(),
  ]);
  const blocker = paymentBlocker();
  const provider = blocker === null;
  function paymentSummary(item: typeof services[number]) {
    if (item.consultationOnly || item.priceCents === null) {
      return 'Solo cotización. Para aceptar citas, acuerda el precio y la duración, desmarca «Solo consulta o cotización» y asigna un barbero activo.';
    }
    if (!item.barbers.some(link => barbers.some(b => b.id === link.barberId && b.active))) {
      return 'Asigna al menos un barbero activo para ofrecer este servicio en la agenda.';
    }
    const { shop, online, due, full, policy } = offer(item, config, provider);
    const methods = [shop && 'Pago en el local',
      online && due < item.priceCents && 'Anticipo de ' + money(due),
      (full || (online && due === item.priceCents)) && 'Pago total de ' + money(item.priceCents)].filter(Boolean);
    const note = policy !== 'IN_SHOP' && (!provider || !config.onlineEnabled)
      ? ' ' + (blocker ?? 'Activa Habilitar Mercado Pago en Configuración y guarda los cambios.') : '';
    return (methods.length ? methods.join(' · ') : 'Revisa las formas de pago del servicio y la configuración general.') + note;
  }
  function editor(item?: typeof services[number]) {
    return <AdminForm command="service" id={item?.id}>
      <div className="stack">
        <div className="form-grid">
          <Field label="Nombre" name="name" required value={item?.name} maxLength={100}/>
          <Field label="Dirección web" name="slug" value={item?.slug} maxLength={100} placeholder="Se genera a partir del nombre"/>
          <Field label="Precio en MXN" name="price" type="number" min={0} step=".01" value={item?.priceCents != null ? item.priceCents / 100 : undefined}/>
          <Field label="Duración en minutos" name="duration" type="number" required min={30} max={720} step={30} value={item?.durationMinutes ?? 60}/>
          <Field label="Orden de aparición" name="position" type="number" required value={item?.position ?? services.length}/>
          <TextArea label="Descripción breve" name="description" value={item?.description}/>
          <TextArea label="Descripción detallada" name="details" value={item?.details} maxLength={6000}/>
          <TextArea label="Indicaciones antes de la cita" name="preparation" value={item?.preparation} maxLength={2500}/>
          <Select label="Forma de pago" name="policy" value={item?.policy} options={policyOptions} empty="Usar configuración general"/>
          <Field label="Anticipo fijo en MXN" name="deposit" type="number" min={0} step=".01" value={item?.depositCents != null ? item.depositCents / 100 : undefined}/>
          <Field label="Anticipo en porcentaje" name="percent" type="number" min={1} max={100} value={item?.depositPercent}/>
        </div>
        <div className="actions"><Check label="Activo" name="active" value={item?.active}/><Check label="Destacado" name="featured" value={item?.featured}/><Check label="Solo consulta o cotización" name="consultation" value={item?.consultationOnly}/>
          <Check label="Ofrecer también pago total al elegir anticipo" name="allowFullAlternative" value={item?.allowFullAlternative}/>
          <Check label="Ofrecer también pago en barbería cuando esté habilitado" name="allowShopAlternative" value={item?.allowShopAlternative}/></div>
        <p className="muted">Para ofrecer las tres opciones, elige anticipo fijo o porcentual, define el importe y marca ambas casillas de pago. Los campos vacíos usan la configuración general. Si el anticipo cubre el precio, solo se muestra el pago total en línea.</p>
        {barbers.length > 0 && <fieldset><legend>Barberos que ofrecen este servicio</legend><div className="actions">{barbers.map(barber =>
          <Check key={barber.id} name="barber" option={barber.id} label={barber.name} value={item?.barbers.some(link => link.barberId === barber.id)}/>)}</div></fieldset>}
        {styles.length > 0 && <fieldset><legend>Cortes relacionados</legend><div className="actions">{styles.map(style =>
          <Check key={style.id} name="haircut" option={style.id} label={style.active ? style.name : `${style.name} (inactivo)`}
            value={item?.haircuts.some(link => link.haircutId === style.id)}/>)}</div></fieldset>}
        <CatalogMediaFields library={library} cover={item?.coverGalleryId} selected={item?.gallery.map(photo => photo.imageId)}/>
        {item?.imageId && <Check name="removeImage" label="Quitar fotografía anterior del servicio"/>}
        {save(item ? undefined : 'Crear servicio')}
      </div>
    </AdminForm>;
  }
  return <>
    <AdminHeading title="Servicios" description="Precios, duración, anticipos y barberos asignados."/>
    <details className="admin-card admin-detail" open={!services.length}><summary>Nuevo servicio</summary>{editor()}</details>
    <div className="stack">{services.map(item => <details className="admin-card admin-detail" key={item.id}>
      <summary>{item.name} <span>{item.active ? 'Activo' : 'Inactivo'} · {item.consultationOnly || item.priceCents === null ? 'Cotización' : money(item.priceCents)}{item.featured ? ' · Destacado' : ''}</span></summary>
      <div className="actions admin-catalog-links">
        <Link className="text-link" href={`/admin/contenido/servicios/${item.id}`}>Vista previa de {item.name}</Link>
        {item.active && <Link className="text-link" href={`/servicios/${item.slug}`}>Ver página pública</Link>}
      </div>
      <p className="muted">{paymentSummary(item)}</p>
      {editor(item)}
    </details>)}</div>
  </>;
}

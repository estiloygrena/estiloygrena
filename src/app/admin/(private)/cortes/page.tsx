import Link from 'next/link';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { AdminForm } from '@/components/admin-form';
import { AdminHeading, Check, Field, TextArea, save } from '@/components/admin-fields';
import { CatalogMediaFields } from '@/components/admin-catalog-fields';

export const metadata = { title: 'Cortes' };

export default async function Haircuts() {
  await requireAdmin();
  const [styles, services, library] = await Promise.all([
    db().haircutStyle.findMany({ include: { gallery: true, services: true, related: true }, orderBy: [{ position: 'asc' }, { name: 'asc' }] }),
    db().service.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, active: true } }),
    db().galleryImage.findMany({ include: { asset: true }, orderBy: [{ active: 'desc' }, { position: 'asc' }, { alt: 'asc' }] }),
  ]);

  function editor(item?: typeof styles[number]) {
    return <AdminForm command="haircut" id={item?.id}>
      <div className="stack">
        <div className="form-grid">
          <Field label="Nombre" name="name" value={item?.name} maxLength={100} required/>
          <Field label="Dirección web" name="slug" value={item?.slug} maxLength={100} placeholder="Se genera a partir del nombre"/>
          <Field label="Orden de aparición" name="position" type="number" value={item?.position ?? styles.length} required/>
          <TextArea label="Descripción breve" name="description" value={item?.description}/>
          <TextArea label="Descripción detallada" name="details" value={item?.details} maxLength={6000}/>
        </div>
        <div className="actions"><Check label="Activo" name="active" value={item?.active}/><Check label="Destacado" name="featured" value={item?.featured}/></div>
        {services.length > 0 && <fieldset><legend>Servicios relacionados</legend><div className="actions">
          {services.map(service => <Check key={service.id} name="service" option={service.id}
            label={service.active ? service.name : `${service.name} (inactivo)`} value={item?.services.some(link => link.serviceId === service.id)}/>)}
        </div></fieldset>}
        <details className="control-details"><summary>Cortes relacionados</summary><div className="actions">
          {styles.filter(style => style.id !== item?.id).map(style => <Check key={style.id} name="related" option={style.id}
            label={style.name} value={item?.related.some(link => link.relatedId === style.id)}/>)}
        </div></details>
        <CatalogMediaFields library={library} cover={item?.coverId} selected={item?.gallery.map(photo => photo.imageId)}/>
        {save(item ? undefined : 'Crear corte')}
      </div>
    </AdminForm>;
  }

  return <>
    <AdminHeading title="Cortes" description="Edita los estilos, su presentación y los servicios relacionados."/>
    <details className="admin-card admin-detail" open={!styles.length}><summary>Nuevo corte</summary>{editor()}</details>
    <div className="stack">{styles.map(item => <details className="admin-card admin-detail" key={item.id}>
      <summary>{item.name} <span>{item.active ? 'Activo' : 'Inactivo'}{item.featured ? ' · Destacado' : ''}</span></summary>
      <div className="actions admin-catalog-links">
        <Link className="text-link" href={`/admin/contenido/cortes/${item.id}`}>Vista previa de {item.name}</Link>
        {item.active && <Link className="text-link" href={`/cortes/${item.slug}`}>Ver página pública</Link>}
      </div>
      {editor(item)}
    </details>)}</div>
  </>;
}

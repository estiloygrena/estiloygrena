import Link from 'next/link';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { AdminForm } from '@/components/admin-form';
import { AdminHeading, Check, Field, MediaField, TextArea, WeekFields, save } from '@/components/admin-fields';
import { Select } from '@/components/admin-fields';

export const metadata = { title: 'Barberos' };
export default async function Barbers() {
  await requireAdmin();
  const [barbers, services, photos] = await Promise.all([
    db().barber.findMany({ include: { image: true, services: true, coverGallery: { include: { asset: true } } }, orderBy: { name: 'asc' } }),
    db().service.findMany({ orderBy: { name: 'asc' } }),
    db().galleryImage.findMany({ select: { id: true, alt: true }, orderBy: { position: 'asc' } }),
  ]);
  function editor(item?: typeof barbers[number]) {
    return <AdminForm command="barber" id={item?.id}>
      <div className="stack">
        <div className="form-grid"><Field label="Nombre" name="name" required value={item?.name} maxLength={100}/>
          <Check label="Activo" name="active" value={item?.active}/>
          <TextArea label="Descripción" name="description" value={item?.description}/></div>
        {services.length > 0 && <fieldset><legend>Servicios asignados</legend><div className="actions">{services.map(service =>
          <Check key={service.id} name="service" option={service.id} label={service.name} value={item?.services.some(link => link.serviceId === service.id)}/>)}</div></fieldset>}
        {item ? <div className="actions">
          <Link className="text-link" href={`/admin/horarios?barbero=${item.id}`}>Editar horarios y días libres</Link>
          <Link className="text-link" href={`/admin/calendario?barbero=${item.id}&vista=semana`}>Ver próximas citas</Link>
        </div> : <><Check name="inheritBusinessHours" label="Seguir el horario de la barbería"/>
          <WeekFields rows={[]}/></>}
        <Select name="coverGalleryId" label="Elegir foto de la biblioteca" empty="Sin foto de la biblioteca" value={item?.coverGalleryId}
          options={photos.map(photo => ({ id: photo.id, name: photo.alt }))}/>
        <MediaField image={item?.image ?? item?.coverGallery?.asset ??
          (item?.coverGallery?.localPath ? { url: item.coverGallery.localPath } : null)}/>
        {save(item ? undefined : 'Crear barbero')}
      </div>
    </AdminForm>;
  }
  return <><AdminHeading title="Barberos" description="Perfiles, servicios y disponibilidad del equipo."/>
    <details className="admin-card admin-detail" open={!barbers.length}><summary>Nuevo barbero</summary>{editor()}</details>
    <div className="stack">{barbers.map(item => <details className="admin-card admin-detail" key={item.id}>
      <summary>{item.name} <span>{item.active ? 'Activo' : 'Inactivo'}</span></summary>{editor(item)}
    </details>)}</div>
  </>;
}

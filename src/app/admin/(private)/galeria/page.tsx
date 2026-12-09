import Image from 'next/image';
import { mediaAvailable } from '@/lib/config';
import { initialPhotos } from '@/lib/brand';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { AdminForm } from '@/components/admin-form';
import { AdminHeading, Check, Field, save } from '@/components/admin-fields';
import { BatchUpload } from '@/components/batch-upload';
import { demoMode } from '@/lib/demo-config';

export const metadata = { title: 'Galería' };
export default async function GalleryAdmin() {
  await requireAdmin();
  const configured = mediaAvailable();
  const photos = await db().galleryImage.findMany({ include: { asset: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }] });
  return <><AdminHeading title="Galería" description="Ordena el portafolio, ajusta el recorte de las fotos originales o agrega imágenes al collage."/>
    {configured ? <section className="admin-card stack"><h2>Subir fotografías</h2>
      {demoMode() && <p className="muted">Las fotos de prueba se guardan únicamente en la base local.</p>}<BatchUpload/></section>
      : <p className="notice">El almacenamiento de imágenes aún no está configurado. Puedes editar las fotos locales.</p>}
    {!photos.length && <p className="notice">La galería pública usa las {initialPhotos.length} fotos locales. Inicializa el catálogo para editarlas aquí.</p>}
    <div className="admin-gallery">{photos.map(item => {
      const src = item.asset?.url ?? item.localPath;
      return <section className="admin-card stack" key={item.id}>
        {src && <div className="admin-gallery-photo"><Image src={src} alt={item.alt} fill sizes="(max-width: 760px) 100vw, 33vw"
          style={{ objectPosition: `${item.focalX}% ${item.focalY}%` }}/></div>}
        <AdminForm command="gallery" id={item.id}>
          <div className="stack">
            <Field name="alt" label="Texto alternativo" value={item.alt} required maxLength={180}/>
            <Field name="caption" label="Pie de foto" value={item.caption} maxLength={240}/>
            <div className="form-grid">
              <Field name="position" label="Orden" type="number" value={item.position} required/>
              <Field name="focalX" label="Foco horizontal (%)" type="number" min={0} max={100} value={item.focalX} required/>
              <Field name="focalY" label="Foco vertical (%)" type="number" min={0} max={100} value={item.focalY} required/>
            </div>
            <div className="actions"><Check label="Activa" name="active" value={item.active}/><Check label="Portafolio" name="portfolio" value={item.portfolio}/>
              <Check label="Destacada" name="featured" value={item.featured}/>
              <Check label={item.localPath ? 'Aplicar recorte al collage' : 'Agregar al collage'} name="collage" value={item.collage}/></div>
            {configured && <label className="field">Reemplazar foto<input type="file" name="image" accept="image/jpeg,image/png,image/webp"/></label>}
            {save()}
          </div>
        </AdminForm>
        <details className="control-details"><summary>Quitar foto de la galería</summary>
          <AdminForm command="gallery-delete" id={item.id}>
            <p>Las fotos originales y las asignadas a otros contenidos se conservan en la biblioteca.</p>{save('Confirmar retiro')}</AdminForm>
        </details>
      </section>;
    })}</div>
    {configured && <section className="admin-card stack"><h2>Almacenamiento</h2><p>Elimina archivos sin referencias que se subieron hace más de 24 horas.</p>
      <AdminForm command="clean-media">{save('Limpiar archivos sin uso')}</AdminForm></section>}
  </>;
}

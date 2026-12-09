import Image from 'next/image';
import Link from 'next/link';
import { photoFromGallery, type CatalogHaircut } from '@/lib/catalog';
import { Check, Field, Select } from './admin-fields';

export type LibraryImage = NonNullable<CatalogHaircut['cover']>;

export function CatalogMediaFields({ library, cover, selected }: {
  library: LibraryImage[]; cover?: string | null; selected?: string[];
}) {
  return <fieldset className="stack admin-catalog-media">
    <legend>Fotografías</legend>
    <Select label="Foto de portada" name="coverGalleryId" value={cover} empty="Sin portada de la biblioteca" options={library.map(image =>
      ({ id: image.id, name: image.active ? image.alt : `${image.alt} (oculta)` }))}/>
    {library.length > 0 && <details>
      <summary>Fotos de la galería {selected?.length ? `(${selected.length})` : ''}</summary>
      <div className="admin-photo-options">{library.map(image => {
        const photo = photoFromGallery(image);
        return <div key={image.id}>
          {photo && <Image src={photo.src} alt="" width={86} height={64} className="admin-thumb"/>}
          <Check label={image.active ? image.alt : `${image.alt} (oculta)`} name="galleryImage" option={image.id} value={selected?.includes(image.id)}/>
        </div>;
      })}</div>
    </details>}
    <details>
      <summary>Subir una portada nueva</summary>
      <div className="form-grid">
        <label className="field">Archivo de portada<input type="file" name="image" accept="image/jpeg,image/png,image/webp"/></label>
        <Field label="Texto alternativo de la portada" name="coverAlt" maxLength={180}/>
      </div>
      <p className="muted">La foto nueva se guarda en la biblioteca. Para subir más fotos, usa <Link className="text-link" href="/admin/galeria">Galería</Link>.</p>
    </details>
  </fieldset>;
}

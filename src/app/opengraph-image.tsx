import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
export const alt = 'Estilo y Greña. Cortes de cabello en Guadalupe, Nuevo León.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export default async function OpenGraphImage() {
  const [logo, pictures] = await Promise.all([
    readFile(join(process.cwd(), 'public', 'images', 'logo', 'logo-white.png')),
    Promise.all([3, 7, 13, 10].map(async id => {
      const buffer = await readFile(join(process.cwd(), 'public', 'images', 'cortes', `corte-${String(id).padStart(3, '0')}.jpeg`));
      const crop = await sharp(buffer).rotate().resize(300, 630, { position: 'attention' }).jpeg().toBuffer();
      return `data:image/jpeg;base64,${crop.toString('base64')}`;
    })),
  ]);
  return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', background: '#111', position: 'relative' }}>
    {pictures.map((src, index) => {
      /* ImageResponse needs a raw image element. */
      // eslint-disable-next-line @next/next/no-img-element
      return <img key={index} src={src} alt="" width={300} height={630}/>;
    })}
    <div style={{ position: 'absolute', top: 142, left: 72, padding: '30px 38px', display: 'flex', flexDirection: 'column', gap: 22, background: '#111', color: '#fff' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`data:image/png;base64,${logo.toString('base64')}`} alt="Estilo y Greña" width={218} height={218}/>
      <div style={{ fontSize: 27 }}>Cortes de cabello en Guadalupe, N.L.</div>
    </div>
  </div>, size);
}

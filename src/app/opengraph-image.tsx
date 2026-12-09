import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
export const alt = 'Estilo y Greña, cortes alternativos en Guadalupe';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export default async function OpenGraphImage() {
  const pictures = await Promise.all([3, 7, 13, 10].map(async id => {
    const buffer = await readFile(join(process.cwd(), 'public', 'images', 'cortes', `corte-${String(id).padStart(3, '0')}.jpeg`));
    const grayscale = await sharp(buffer).rotate().resize(300, 630, { position: 'attention' }).grayscale().jpeg().toBuffer();
    return `data:image/jpeg;base64,${grayscale.toString('base64')}`;
  }));
  return new ImageResponse(<div style={{ width: '100%', height: '100%', display: 'flex', background: '#111', position: 'relative' }}>
    {pictures.map((src, index) => {
      /* ImageResponse needs a raw image element. */
      // eslint-disable-next-line @next/next/no-img-element
      return <img key={index} src={src} alt="" width={300} height={630}/>;
    })}
    <div style={{ position: 'absolute', top: 195, left: 72, padding: '36px 45px', display: 'flex', flexDirection: 'column', background: '#111', color: '#fff' }}>
      <div style={{ fontWeight: 700, fontSize: 84, letterSpacing: -5 }}>Estilo y Greña</div><div style={{ fontSize: 27 }}>Cortes alternativos en Guadalupe, N.L.</div>
    </div>
  </div>, size);
}

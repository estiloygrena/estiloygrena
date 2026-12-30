// Generate the social cards from the original portraits and white mark. Run from the repo root.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const output = 'docs/social';
await mkdir(output, { recursive: true });
const logo = 'public/images/logo/logo-white.png';
const mark = async (width, center) => ({
  input: await sharp(logo).resize(width).png().toBuffer(), left: center - width / 2, top: 315 - width / 2,
});
const tile = async (id, left, top, width, height, y = 0.4) => {
  const path = 'public/images/cortes/corte-' + String(id).padStart(3, '0') + '.jpeg';
  const meta = await sharp(path).metadata();
  const scale = Math.max(width / meta.width, height / meta.height);
  const w = Math.ceil(meta.width * scale), h = Math.ceil(meta.height * scale);
  const input = await sharp(path).resize(w, h).extract({ width, height, left: Math.floor((w - width) / 2),
    top: Math.floor((h - height) * y) }).png().toBuffer();
  return { input, left, top };
};
async function compose(name, layers) {
  const card = await sharp({ create: { width: 1200, height: 630, channels: 3, background: '#050505' } })
    .composite(await Promise.all(layers)).jpeg({ quality: 89, mozjpeg: true, chromaSubsampling: '4:4:4' }).toBuffer();
  await sharp(card).resize(320,168).jpeg({ quality: 90 }).toFile(output + '/' + name + '-chat.jpg');
  await sharp(card).resize(315,315).jpeg({ quality: 90 }).toFile(output + '/' + name + '-square.jpg');
  return card;
}
const collage = await compose('collage', [
  tile(2,0,0,210,315), tile(11,0,315,210,315),
  tile(3,210,0,220,315), tile(14,210,315,220,315),
  mark(290,600),
  tile(13,770,0,220,315), tile(7,770,315,220,315),
  tile(9,990,0,210,315), tile(8,990,315,210,315),
]);
const portrait = await compose('portrait', [tile(13,630,0,570,630,0.48), mark(282,466)]);
const { writeFile } = await import('node:fs/promises');
await writeFile('public/images/estilo-y-grena.jpg', collage);
await writeFile(output + '/portrait.jpg', portrait);
for (const [size, name] of [[180, 'apple-icon'], [64, 'icon']]) {
  const symbol = await sharp(logo).resize(Math.round(size * .84)).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 3, background: '#050505' } })
    .composite([{ input: symbol }]).png().toFile('src/app/' + name + '.png');
}

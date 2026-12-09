import './load-env.mjs';
import { randomUUID } from 'node:crypto';
import { GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import sharp from 'sharp';
import { prepareImage } from '../src/lib/media';
import { deleteR2Object, missingR2Object, putR2Webp, r2Storage } from '../src/lib/r2';
import { sha256 } from '../src/lib/security';

async function run() {
  const { client, bucket, publicBase } = r2Storage();
  const id = randomUUID();
  const key = `media/smoke-${id}.webp`;
  const object = { Bucket: bucket, Key: key };
  const source = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#424242' } }).png().toBuffer();
  const { data } = await prepareImage(source);
  const digest = sha256(data);
  try {
    await putR2Webp(key, data, id, 'no-store');
    await putR2Webp(key, data, id, 'no-store');
    const stored = await client.send(new GetObjectCommand(object), { abortSignal: AbortSignal.timeout(8000) });
    if (stored.ContentType !== 'image/webp' || stored.CacheControl !== 'no-store' ||
      !stored.Body || sha256(Buffer.from(await stored.Body.transformToByteArray())) !== digest) throw Error('S3 metadata or content mismatch.');
    console.log('R2 authenticated write, guarded retry, and exact S3 read passed.');
    const publicResponse = await fetch(`${publicBase}/${key}`, { redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!publicResponse.ok || publicResponse.headers.get('content-type') !== 'image/webp' ||
      sha256(Buffer.from(await publicResponse.arrayBuffer())) !== digest) throw Error('Public HTTPS image mismatch.');
    console.log('R2 public HTTPS delivery and WebP content passed.');
  } finally {
    const head = await client.send(new HeadObjectCommand(object), { abortSignal: AbortSignal.timeout(5000) })
      .catch(error => { if (!missingR2Object(error)) throw error; return null; });
    if (head?.Metadata?.['write-id'] === id) {
      await deleteR2Object(key);
      await client.send(new HeadObjectCommand(object), { abortSignal: AbortSignal.timeout(5000) })
        .then(() => { throw Error('Temporary object remains in R2.'); })
        .catch(error => { if (!missingR2Object(error)) throw error; });
      console.log('Temporary R2 object deleted and absence verified through S3.');
    }
    client.destroy();
  }
}
run().catch(error => {
  console.error('R2 smoke check failed:', error instanceof Error ? error.name : 'Unknown');
  process.exitCode = 1;
});

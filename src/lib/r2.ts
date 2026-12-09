import { DeleteObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { mediaConfig } from './config';
import { Problem } from './problem';
import { sha256 } from './security';
import { ConfigurationError, reportOperation } from './operations';

let client: S3Client | undefined;

export function r2Storage() {
  let config;
  try {
    config = mediaConfig();
    if (!config) throw new ConfigurationError('R2_*', 'Configure Cloudflare R2.');
  } catch {
    reportOperation('storage.configuration', new ConfigurationError('R2_*', 'Check the R2 environment variables.'));
    throw new Problem('El almacenamiento de imágenes no está configurado.', 503);
  }
  client ??= new S3Client({ region: 'auto', endpoint: `https://${config.account}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: config.key, secretAccessKey: config.secret }, maxAttempts: 2 });
  return { client, bucket: config.bucket, publicBase: config.publicBase };
}

export function missingR2Object(error: unknown) {
  return (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 404;
}

export async function putR2Webp(key: string, body: Buffer, writeId: string, cacheControl = 'public, max-age=31536000, immutable') {
  const { client, bucket } = r2Storage();
  const digest = sha256(body);
  const object = { Bucket: bucket, Key: key };
  try {
    await client.send(new PutObjectCommand({ ...object, Body: body, ContentType: 'image/webp',
      CacheControl: cacheControl, IfNoneMatch: '*', Metadata: { 'write-id': writeId, sha256: digest },
    }), { abortSignal: AbortSignal.timeout(8000) });
  } catch (error) {
    if ((error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode !== 412) {
      reportOperation('storage.upload', error);
      throw error;
    }
    const existing = await client.send(new HeadObjectCommand(object), { abortSignal: AbortSignal.timeout(4000) }).catch(error => {
      reportOperation('storage.verify_upload', error);
      throw error;
    });
    if (existing.Metadata?.['write-id'] !== writeId || existing.Metadata.sha256 !== digest || existing.ContentType !== 'image/webp') {
      throw new Problem('Ya existe una imagen distinta con esa referencia.', 409);
    }
  }
}

export async function deleteR2Object(key: string) {
  const { client, bucket } = r2Storage();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: AbortSignal.timeout(4000) }).catch(error => {
    reportOperation('storage.delete', error);
    throw error;
  });
}

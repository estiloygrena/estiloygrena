import { z } from 'zod';
import { db } from '@/lib/db';
import { demoMode } from '@/lib/demo-config';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!demoMode() || !process.env.DATABASE_URL) return new Response(null, { status: 404 });
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) return new Response(null, { status: 404 });
  const image = await db().demoMedia.findUnique({ where: { assetId: id, asset: { ready: true } }, select: { data: true } });
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image.data), { headers: {
    'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=3600', 'X-Robots-Tag': 'noindex',
  } });
}

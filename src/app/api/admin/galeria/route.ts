import { z } from 'zod';
import { revalidateTag } from 'next/cache';
import { getAdmin, limit, requireOrigin } from '@/lib/auth';
import { errorResponse, Problem } from '@/lib/problem';
import { upload } from '@/lib/media';
import { db } from '@/lib/db';
import { audit } from '@/lib/bookings';
import { mediaBody } from '@/lib/request-body';

export async function POST(req: Request) {
  try {
    const actor = await getAdmin();
    if (!actor) throw new Problem('Inicia sesión.', 401);
    await requireOrigin();
    await limit('gallery-upload', 40, 300);
    const form = await mediaBody(req);
    const file = form.get('image');
    const alt = z.string().trim().min(3).max(180).parse(form.get('alt'));
    if (!(file instanceof File)) throw new Problem('Selecciona una fotografía.');
    const asset = await upload(file);
    await db().$transaction(async tx => {
      const maximum = await tx.galleryImage.aggregate({ _max: { position: true } });
      const item = await tx.galleryImage.create({ data: { assetId: asset.id, alt, position: (maximum._max.position ?? 0) + 1 } });
      await audit(tx, actor, 'gallery.upload', item.id);
    });
    revalidateTag('public-content', { expire: 0 });
    return Response.json({ ok: true });
  } catch (error) { return errorResponse(error); }
}

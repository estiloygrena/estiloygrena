import { Problem } from './problem';

export async function readBody(request: Request, maximum: number) {
  const length = request.headers.get('content-length');
  if (length && Number(length) > maximum) throw new Problem('La solicitud supera el límite permitido.', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new Problem('La solicitud está vacía.');
  try {
    const pieces: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(pieces, size);
      size += value.length;
      if (size > maximum) {
        void reader.cancel().catch(() => {});
        throw new Problem('La solicitud supera el límite permitido.', 413);
      }
      pieces.push(value);
    }
  } finally { reader.releaseLock(); }
}

export async function bookingBody(request: Request): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
    throw new Problem('El formato de reservación no es válido.', 415);
  }
  const bytes = await readBody(request, 8_192);
  try { return JSON.parse(bytes.toString('utf8')); }
  catch { throw new Problem('Los datos de la reservación no son válidos.'); }
}

export async function mediaBody(request: Request) {
  const type = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data\s*;/i.test(type)) throw new Problem('Selecciona una fotografía.', 415);
  const bytes = await readBody(request, 4_000_000);
  try { return await new Response(bytes, { headers: { 'Content-Type': type } }).formData(); }
  catch { throw new Problem('La solicitud de carga no es válida.'); }
}

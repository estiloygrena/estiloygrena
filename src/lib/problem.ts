import { z } from 'zod';

export class Problem extends Error {
  constructor(message: string, public status = 400, public code?: string) { super(message); }
}

export function errorMessage(error: unknown) {
  if (error instanceof Problem) return error.message;
  if (error instanceof z.ZodError) return 'Revisa los campos e intenta de nuevo.';
  console.error('Operation failed', error instanceof Error ? error.name : 'Unknown');
  return 'No se pudo completar la operación. Intenta de nuevo.';
}

export function errorResponse(error: unknown) {
  return Response.json({ error: errorMessage(error), code: error instanceof Problem ? error.code : undefined }, {
    status: error instanceof Problem ? error.status : error instanceof z.ZodError ? 400 : 500,
    headers: { 'Cache-Control': 'no-store' },
  });
}

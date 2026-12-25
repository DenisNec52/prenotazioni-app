// Errore "previsto": lo gestisce middleware/errori.ts rispondendo { errore, ...extra }.
export class HttpError extends Error {
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}

export const nonTrovato = (cosa = 'Risorsa') => new HttpError(404, `${cosa} non trovata`);

export function isDuplicato(e: unknown): boolean {
  const err = e as { code?: number; message?: string } | null;
  return err?.code === 11000 || String(err?.message ?? '').includes('E11000');
}

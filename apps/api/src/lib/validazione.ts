import { z } from 'zod';
import { DateTime } from 'luxon';
import { HttpError } from './http.js';

// Messaggi di zod in italiano.
z.config(z.locales.it());

export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Identificativo non valido');
/** Stringa vuota = non indicato (i form del sito mandano spesso "" per i campi facoltativi). */
const vuotoUndefined = (v: unknown) => (v === '' ? undefined : v);
export const objectIdOpz = z.preprocess(vuotoUndefined, objectId.optional());

/** Quanti servizi si possono aggiungere al principale in una prenotazione. */
export const MAX_EXTRA = 4;
/** Servizi aggiunti al principale: array nel corpo JSON, «id1,id2» nella query. Al massimo MAX_EXTRA, senza doppioni. */
export const extraIds = z.preprocess(
  (v) => (v === undefined || v === '' ? [] : typeof v === 'string' ? v.split(',') : v),
  z.array(objectId).max(MAX_EXTRA, `Al massimo ${MAX_EXTRA} servizi aggiunti`)
    .refine((a) => new Set(a).size === a.length, 'Servizio aggiunto due volte'),
);

export const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data non valida (AAAA-MM-GG)')
  .refine((s) => DateTime.fromISO(s).isValid, 'Data non valida');
export const dataIsoOpz = z.preprocess(vuotoUndefined, dataIso.optional());
export const meseIso = z.string().regex(/^\d{4}-\d{2}$/, 'Mese non valido (AAAA-MM)')
  .refine((s) => DateTime.fromISO(`${s}-01`).isValid, 'Mese non valido');
export const istante = z.iso.datetime({ offset: true, message: 'Data e ora non valide (formato ISO)' }).transform((s) => new Date(s));

export const paginazione = z.object({
  pagina: z.coerce.number().int().min(1).default(1),
  perPagina: z.coerce.number().int().min(1).max(100).default(20),
});

/** Valida e restituisce i dati; in caso di errore 400 con il dettaglio campo per campo. */
export function leggi<T extends z.ZodType>(schema: T, dati: unknown): z.output<T> {
  const r = schema.safeParse(dati);
  if (r.success) return r.data;
  throw erroreZod(r.error);
}

export function erroreZod(err: z.ZodError) {
  const campi: Record<string, string> = {};
  for (const i of err.issues) {
    const chiave = i.path.join('.') || '_';
    campi[chiave] ??= i.message;
  }
  return new HttpError(400, 'Dati non validi', { campi });
}

export interface Pagina<T> { elementi: T[]; totale: number; pagina: number; perPagina: number }
export const pagina = <T>(elementi: T[], totale: number, p: { pagina: number; perPagina: number }): Pagina<T> =>
  ({ elementi, totale, pagina: p.pagina, perPagina: p.perPagina });

/** Per cercare testo libero in modo sicuro dentro una $regex. */
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

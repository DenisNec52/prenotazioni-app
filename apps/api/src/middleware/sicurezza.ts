import { isIP } from 'node:net';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import rateLimit, { ipKeyGenerator, type Options } from 'express-rate-limit';
import { env } from '../env.js';

const SICURI = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Difesa CSRF in più (oltre a sameSite=lax): se una richiesta che modifica dati porta un'Origin,
 * deve essere una di quelle consentite. Senza Origin (client non-browser) passa: non porta cookie altrui.
 */
export function controllaOrigine(req: Request, res: Response, next: NextFunction) {
  if (SICURI.has(req.method)) return next();
  const origine = req.get('origin');
  if (origine && !env.ALLOWED_ORIGINS.includes(origine)) {
    return res.status(403).json({ errore: 'Origine non consentita' });
  }
  next();
}

// Definisce i limiti di accesso per diversi tipi di richieste (es. accesso, account, prenotazioni, admin, pubblico).
export interface Limiti { accesso: number; account: number; prenotazioniOra: number; admin: number; pubblico: number }
export const limitiDaEnv = (): Limiti => ({
  accesso: env.LIMITE_ACCESSO, account: env.LIMITE_ACCOUNT, prenotazioniOra: env.LIMITE_PRENOTAZIONI_ORA, admin: env.LIMITE_ADMIN, pubblico: env.LIMITE_PUBBLICO,
});

const base = { standardHeaders: 'draft-8', legacyHeaders: false } as const;

/**
 * Proxy fidati davanti all'app su Render, misurati il 10/12/2026 (X-Forwarded-For):
 * proxy locale di Render (::1) → rete interna di Render (10.x) → Cloudflare. Con 3, req.ip è chi ha
 * contattato Cloudflare: il cliente se chiama l'API diretta, un server di Vercel se passa dal sito.
 */
export const PROXY_DAVANTI = 3;

/** Indirizzo vero del cliente quando la richiesta arriva dalla rewrite di Vercel; altrimenti null. */
function clienteVercel(req: Request): string | null {
  const v = req.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  return v && isIP(v) ? v : null;
}
// Chiave per indirizzo di rete (req.ip). Gli IPv6 si raggruppano per rete /56: una casa ha molti indirizzi IPv6 della stessa rete.
const chiaveRete = (req: Request) => ipKeyGenerator(req.ip ?? '', 56);
/**
 * Dal sito ogni richiesta passa da un server di Vercel diverso (misurato in produzione): si conta
 * per cliente vero. L'intestazione di Vercel si può falsificare chiamando l'API diretta: per questo
 * c'è sempre anche un tetto per req.ip (vedi `doppio`).
 */
const chiaveCliente = (req: Request) => {
  const v = clienteVercel(req);
  return v ? `cliente|${ipKeyGenerator(v, 56)}` : chiaveRete(req);
};
/** Quante volte il limite per cliente vale il tetto per indirizzo di rete (un server di Vercel serve molti clienti). */
export const FATTORE_RETE = 20;

/** Due limiti in fila: per cliente vero e, più largo, per indirizzo di rete (chi falsifica l'intestazione si ferma qui). */
function doppio(opz: Partial<Options> & { limit: number }): RequestHandler {
  const rete = rateLimit({ ...base, ...opz, limit: opz.limit * FATTORE_RETE, keyGenerator: chiaveRete });
  const cliente = rateLimit({ ...base, ...opz, keyGenerator: chiaveCliente });
  return (req, res, next) => rete(req, res, (err?: unknown) => (err ? next(err) : cliente(req, res, next)));
}

// I limitatori si creano per ogni app (memoria propria): i test partono sempre da zero.
export function creaLimitatori(l: Limiti) {
  return {
    accesso: doppio({ windowMs: 15 * 60_000, limit: l.accesso, message: { errore: 'Troppi tentativi: riprova tra qualche minuto' } }),
    // Per email: chi prova password da tanti indirizzi diversi sullo stesso account si ferma qui.
    // Contano solo i tentativi sbagliati; un accesso riuscito non consuma il limite.
    accessoAccount: rateLimit({
      ...base, windowMs: 15 * 60_000, limit: l.account, skipSuccessfulRequests: true,
      keyGenerator: (req) => {
        const email: unknown = req.body?.email;
        return typeof email === 'string' && email.trim() ? `account|${email.trim().toLowerCase().slice(0, 254)}` : chiaveRete(req);
      },
      message: { errore: 'Troppi tentativi sbagliati su questo account: riprova tra 15 minuti' },
    }),
    pubblico: doppio({ windowMs: 60_000, limit: l.pubblico, message: { errore: 'Troppe richieste: riprova tra poco' } }),
    // Per utente (la rotta è dietro l'accesso): una persona non può riempire l'agenda.
    prenotazioni: rateLimit({
      ...base, windowMs: 60 * 60_000, limit: l.prenotazioniOra,
      keyGenerator: (req) => req.utente?.id ?? 'anonimo',
      message: { errore: 'Hai fatto troppe prenotazioni in un\'ora: riprova più tardi' },
    }),
    // Webhook WhatsApp: le richieste arrivano dai server di Meta; la firma è la vera protezione.
    whatsapp: rateLimit({ ...base, windowMs: 60_000, limit: 600, message: { errore: 'Troppe richieste' } }),
    // Solo scritture del titolare.
    adminScritture: doppio({
      windowMs: 15 * 60_000, limit: l.admin, skip: (req) => SICURI.has(req.method),
      message: { errore: 'Troppe modifiche in poco tempo: riprova tra qualche minuto' },
    }),
  };
}

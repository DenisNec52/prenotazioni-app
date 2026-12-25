import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { Utente, type IUtente } from '../db/modelli.js';
import { HttpError, isDuplicato } from '../lib/http.js';
import { hashPassword, impostaSessione, cancellaSessione, problemaPassword, verificaFinta, verificaPassword } from '../lib/sessione.js';
import { leggi } from '../lib/validazione.js';
import { richiediAccesso } from '../middleware/auth.js';

const email = z.string().trim().toLowerCase().pipe(z.email('Email non valida').max(254));
const registrazione = z.object({
  email,
  password: z.string().min(8, 'Almeno 8 caratteri').max(128, 'Al massimo 128 caratteri'),
  nome: z.string().trim().min(1, 'Il nome è obbligatorio').max(80),
  telefono: z.string().trim().max(30).optional().transform((v) => v || null),
}).superRefine((d, ctx) => {
  const problema = problemaPassword(d.password, d.email);
  if (problema) ctx.addIssue({ code: 'custom', path: ['password'], message: problema });
});
const accesso = z.object({ email, password: z.string().min(1).max(128) });

export const utentePubblico = (u: Pick<IUtente, '_id' | 'email' | 'nome' | 'telefono' | 'ruolo'>) =>
  ({ id: String(u._id), email: u.email, nome: u.nome, telefono: u.telefono ?? null, ruolo: u.ruolo });

// Definisce il router per le operazioni di autenticazione, usando due middleware per limitare gli accessi.
export function routerAuth(limiteAccesso: RequestHandler, limitePerAccount: RequestHandler) {
  const r = Router();

  r.post('/registrati', limiteAccesso, async (req, res) => {
    const d = leggi(registrazione, req.body);
    if (await Utente.exists({ email: d.email, eliminatoIl: null })) throw new HttpError(409, 'Esiste già un account con questa email');
    const passwordHash = await hashPassword(d.password);
    try {
      // Il ruolo è sempre "cliente": i titolari si creano solo con lo script crea-titolare.
      const u = await Utente.create({ email: d.email, passwordHash, nome: d.nome, telefono: d.telefono, ruolo: 'cliente' });
      impostaSessione(res, String(u._id));
      res.status(201).json(utentePubblico(u));
    } catch (e) {
      if (isDuplicato(e)) throw new HttpError(409, 'Esiste già un account con questa email');
      throw e;
    }
  });

  r.post('/accedi', limiteAccesso, limitePerAccount, async (req, res) => {
    const d = leggi(accesso, req.body);
    const u = await Utente.findOne({ email: d.email, eliminatoIl: null }).lean();
    const ok = u ? await verificaPassword(u.passwordHash, d.password) : await verificaFinta(d.password);
    if (!u || !ok) throw new HttpError(401, 'Email o password errati');
    impostaSessione(res, String(u._id), u.versioneSessione ?? 0);
    res.json(utentePubblico(u));
  });

  r.post('/esci', (_req, res) => {
    cancellaSessione(res);
    res.status(204).end();
  });

  r.get('/io', richiediAccesso, (req, res) => {
    res.json(req.utente);
  });

  return r;
}

import type { NextFunction, Request, Response } from 'express';
import { Utente, isObjectId } from '../db/modelli.js';
import { COOKIE, cancellaSessione, leggiToken } from '../lib/sessione.js';

export interface UtenteSessione { id: string; email: string; nome: string; telefono: string | null; ruolo: 'cliente' | 'titolare' }
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { utente?: UtenteSessione } }
}

/**
 * Verifica il cookie e ricarica l'utente dal DB a ogni richiesta: ruolo ed eliminazione
 * dell'account hanno effetto subito, senza aspettare la scadenza del token.
 */
export async function richiediAccesso(req: Request, res: Response, next: NextFunction) {
  const token: unknown = req.cookies?.[COOKIE];
  const t = typeof token === 'string' && token ? leggiToken(token) : null;
  const trovato = t && isObjectId(t.id) ? await Utente.findOne({ _id: t.id, eliminatoIl: null }).lean() : null;
  // Dopo un cambio password o «esci da tutti i dispositivi» i cookie vecchi non valgono più.
  const utente = trovato && (trovato.versioneSessione ?? 0) === t!.versione ? trovato : null;
  if (!utente) {
    if (typeof token === 'string') cancellaSessione(res);
    return res.status(401).json({ errore: 'Accesso richiesto' });
  }
  req.utente = { id: String(utente._id), email: utente.email, nome: utente.nome, telefono: utente.telefono ?? null, ruolo: utente.ruolo };
  next();
}

export function richiediRuolo(ruolo: 'titolare') {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.utente?.ruolo !== ruolo) return res.status(403).json({ errore: 'Non hai i permessi per questa operazione' });
    next();
  };
}

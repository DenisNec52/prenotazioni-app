import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import type { CookieOptions, Response } from 'express';
import { env, isProd } from '../env.js';

// argon2id con costi alti (64 MiB, 3 passaggi).
const OPZIONI = { type: argon2.argon2id, memoryCost: 2 ** 16, timeCost: 3, parallelism: 1 } as const;
export const hashPassword = (pw: string) => argon2.hash(pw, OPZIONI);
export const verificaPassword = (hash: string, pw: string) => argon2.verify(hash, pw);

// Hash fittizio: con email inesistente si verifica comunque una password, così i tempi non rivelano nulla.
const hashFinto = hashPassword('password-finta-per-i-tempi');
export async function verificaFinta(pw: string) {
  await argon2.verify(await hashFinto, pw);
  return false;
}

// In produzione il prefisso __Host- obbliga il browser a: solo HTTPS, solo questo dominio, path «/».
// Un sottodominio o una pagina in http non possono quindi scrivere o sostituire il cookie di sessione.
export const COOKIE = isProd ? '__Host-sessione' : 'sessione';
export const DURATA_MS = 7 * 24 * 60 * 60 * 1000;
const opzioniCookie: CookieOptions = { httpOnly: true, secure: isProd, sameSite: 'lax', path: '/' };
const ISSUER = 'prenotazioni-api';

// Crea un token JWT con l'ID utente e una versione, poi lo salva nel cookie. Serve per autenticare l'utente.
export function impostaSessione(res: Response, utenteId: string, versione = 0) {
  const token = jwt.sign({ v: versione }, env.JWT_SECRET, {
    algorithm: 'HS256', subject: utenteId, issuer: ISSUER, expiresIn: Math.floor(DURATA_MS / 1000),
  });
  res.cookie(COOKIE, token, { ...opzioniCookie, maxAge: DURATA_MS });
}

export function cancellaSessione(res: Response) {
  res.clearCookie(COOKIE, opzioniCookie);
}

/** Id utente e versione della sessione, se firma, algoritmo, scadenza e issuer sono validi. I token senza versione valgono 0. */
export function leggiToken(token: string): { id: string; versione: number } | null {
  try {
    const p = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'], issuer: ISSUER });
    if (typeof p === 'string' || typeof p.sub !== 'string') return null;
    return { id: p.sub, versione: typeof p.v === 'number' ? p.v : 0 };
  } catch {
    return null;
  }
}

// Password troppo facili: sono le prime che un attaccante prova.
const COMUNI = new Set([
  'password', 'password1', 'password12', 'password123', 'password1234', '12345678', '123456789', '1234567890', '123123123',
  '11111111', '00000000', '87654321', 'qwertyui', 'qwertyuiop', 'qwerty123', 'asdfghjk', 'abcd1234', 'abc12345', 'iloveyou',
  'passw0rd', 'ciaociao', 'ciao1234', 'ciao12345', 'amoremio', 'juventus', 'napoli1926', 'forzainter', 'forzamilan',
  'nonloso1', 'nonlosoio', 'prenotazioni', 'moonnails', 'unghie123', 'nails123', 'manicure', 'benvenuto', 'segreto1',
]);
/** Regole per una password nuova: lunghezza (12 per il titolare, che vede i dati di tutti) e niente password famose o uguali all'email. */
export function problemaPassword(pw: string, email?: string, minimo = 8): string | null {
  if (pw.length < minimo) return `Almeno ${minimo} caratteri`;
  if (pw.length > 128) return 'Al massimo 128 caratteri';
  const semplice = pw.toLowerCase();
  if (COMUNI.has(semplice) || /^(.)\1+$/.test(pw)) return 'Password troppo facile da indovinare: scegline un\'altra';
  if (email && (semplice === email.toLowerCase() || semplice === email.toLowerCase().split('@')[0])) return 'La password non può essere la tua email';
  return null;
}

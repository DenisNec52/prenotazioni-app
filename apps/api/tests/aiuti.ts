import request from 'supertest';
import { DateTime } from 'luxon';
import { createApp } from '../src/app.js';
import { connettiDb, disconnettiDb } from '../src/db/connessione.js';
import { Chiusura, FotoLavoro, Impostazioni, IscrizionePush, Occupazione, Operatore, Prenotazione, Servizio, Utente } from '../src/db/modelli.js';
import { hashPassword } from '../src/lib/sessione.js';

export const PASSWORD = 'password-di-prova-1';
const MODELLI = [Utente, Impostazioni, Operatore, Servizio, Chiusura, Prenotazione, Occupazione, FotoLavoro, IscrizionePush] as (typeof Utente)[];

export async function avvia() { await connettiDb(process.env.MONGODB_URI!, process.env.MONGODB_DB_NAME!); }
export async function chiudi() { await disconnettiDb(); }
export async function pulisci() { for (const m of MODELLI) await m.deleteMany({}); }

// Hash calcolato una volta sola: argon2 con costi alti è lento e i test creano molti utenti.
let hashProva: Promise<string> | undefined;
export async function creaUtente(email: string, ruolo: 'cliente' | 'titolare' = 'cliente', nome = 'Utente Prova') {
  hashProva ??= hashPassword(PASSWORD);
  return Utente.create({ email, nome, ruolo, passwordHash: await hashProva });
}

/** Agente (con cookie) già autenticato. */
export async function accedi(app: ReturnType<typeof createApp>, email: string) {
  const agente = request.agent(app);
  const r = await agente.post('/api/auth/accedi').send({ email, password: PASSWORD });
  if (r.status !== 200) throw new Error(`accesso fallito: ${r.status} ${JSON.stringify(r.body)}`);
  return agente;
}

/** Attività aperta ogni giorno 09:00–18:00, due operatori (Anna, Bruno), servizio "Taglio" da 30 minuti. */
export async function scenario() {
  const fascia = { fasce: [{ da: '09:00', a: '18:00' }] };
  await Impostazioni.create({
    _id: 'attivita', nome: 'Salone Test', fusoOrario: 'Europe/Rome', passoMinuti: 15, anticipoMinimoMinuti: 120,
    prenotabileFinoGiorni: 60, annullabileFinoMinuti: 1440, orari: Array.from({ length: 7 }, () => fascia),
  });
  const anna = await Operatore.create({ nome: 'Anna', colore: '#e11d48' });
  const bruno = await Operatore.create({ nome: 'Bruno', colore: '#2563eb' });
  const taglio = await Servizio.create({ nome: 'Taglio', durataMinuti: 30, prezzoCent: 2500, operatori: [anna._id, bruno._id], ordine: 1 });
  return { anna, bruno, taglio };
}

/** Data (AAAA-MM-GG, fuso di Roma) tra `n` giorni. */
export const giornoTra = (n: number) => DateTime.now().setZone('Europe/Rome').plus({ days: n }).toISODate()!;
/** Istante ISO (UTC) di un orario locale di Roma. */
export const alle = (data: string, ora: string) => DateTime.fromISO(`${data}T${ora}`, { zone: 'Europe/Rome' }).toUTC().toISO()!;

export { request };

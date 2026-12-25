import mongoose from 'mongoose';
import { z } from 'zod';
import { Chiusura, FotoLavoro, Impostazioni, Occupazione, Operatore, Prenotazione, Servizio, Utente, STATI, TEMI, TIPI_FOTO } from '../db/modelli.js';
import { HttpError } from './http.js';
import { objectId } from './validazione.js';
import { orariSchema } from './orari.js';
import { ricostruisciOccupazioni } from './prenotazioni.js';

// Backup completo in JSON. Condiviso da /admin/esporta, /admin/ripristina e dagli script da riga di comando.
// Le Occupazioni non si salvano: si ricostruiscono dalle prenotazioni.

/** Esporta tutto. La serializzazione JSON trasforma ObjectId e Date in stringhe. */
export async function creaBackup() {
  const [impostazioni, utenti, operatori, servizi, chiusure, prenotazioni, foto] = await Promise.all([
    Impostazioni.findById('attivita').lean(),
    Utente.find({}).sort({ _id: 1 }).lean(), // con passwordHash: serve al ripristino
    Operatore.find({}).sort({ _id: 1 }).lean(),
    Servizio.find({}).sort({ _id: 1 }).lean(),
    Chiusura.find({}).sort({ _id: 1 }).lean(),
    Prenotazione.find({}).sort({ _id: 1 }).lean(),
    FotoLavoro.find({}).sort({ _id: 1 }).lean(),
  ]);
  // Le foto viaggiano nel JSON come testo base64.
  const lavori = foto.map(({ dati, ...f }) => ({ ...f, dati: Buffer.from((dati as unknown as { buffer: Uint8Array }).buffer ?? dati).toString('base64') }));
  const grezzo = { versione: 1, creatoIl: new Date(), impostazioni, utenti, operatori, servizi, chiusure, prenotazioni, lavori };
  return JSON.parse(JSON.stringify(grezzo, (k, v) => (k === '__v' ? undefined : v))) as BackupDati;
}

const data = z.iso.datetime();
const date = { createdAt: data, updatedAt: data };
const telefono = z.string().nullable().optional();

const schemaBackup = z.object({
  versione: z.literal(1, 'Versione del backup non supportata'),
  creatoIl: data,
  impostazioni: z.object({
    _id: z.literal('attivita'), nome: z.string(), descrizione: z.string(), indirizzo: z.string(), telefono: z.string(),
    fusoOrario: z.string(), passoMinuti: z.number().int().min(1), anticipoMinimoMinuti: z.number().int().min(0),
    prenotabileFinoGiorni: z.number().int().min(0), annullabileFinoMinuti: z.number().int().min(0),
    orari: orariSchema, ...date,
    // Assente nei backup fatti prima della pagina «Sito».
    sito: z.object({
      slogan: z.string(), chiSiamo: z.string(), avviso: z.string(), tema: z.enum(TEMI), instagram: z.string(), piePagina: z.string(), demo: z.boolean().optional(),
    }).optional(),
  }),
  utenti: z.array(z.object({
    _id: objectId, email: z.string().min(3), passwordHash: z.string().min(10), nome: z.string(), telefono,
    ruolo: z.enum(['cliente', 'titolare']), versioneSessione: z.number().int().min(0).optional(), eliminatoIl: data.nullable(), ...date,
  })),
  operatori: z.array(z.object({
    _id: objectId, nome: z.string(), colore: z.string(), orari: orariSchema.nullable(), attivo: z.boolean(), eliminatoIl: data.nullable(), ...date,
  })),
  servizi: z.array(z.object({
    _id: objectId, nome: z.string(), descrizione: z.string(), durataMinuti: z.number(), prezzoCent: z.number(),
    operatori: z.array(objectId), attivo: z.boolean(), ordine: z.number(), eliminatoIl: data.nullable(), ...date,
  })),
  chiusure: z.array(z.object({ _id: objectId, da: data, a: data, operatore: objectId.nullable(), motivo: z.string(), ...date })),
  prenotazioni: z.array(z.object({
    _id: objectId, cliente: objectId.nullable(), ospite: z.object({ nome: z.string(), telefono: z.string() }).nullable(),
    servizio: objectId, operatore: objectId, inizio: data, fine: data, stato: z.enum(STATI), note: z.string().max(500),
    copia: z.object({ nomeServizio: z.string(), prezzoCent: z.number(), durataMinuti: z.number(), nomeOperatore: z.string() }),
    // Assente nei backup fatti prima dei servizi aggiunti.
    extra: z.array(z.object({ servizio: objectId, nomeServizio: z.string(), prezzoCent: z.number(), durataMinuti: z.number() })).max(10).default([]),
    annullataIl: data.nullable(), annullataDa: z.enum(['cliente', 'titolare']).nullable(), ...date,
  })),
  // Assente nei backup fatti prima della galleria: in quel caso le foto attuali restano come sono.
  lavori: z.array(z.object({
    _id: objectId, dati: z.base64().max(1_000_000), tipo: z.enum(TIPI_FOTO), alt: z.string().max(200), ordine: z.number(),
    eliminatoIl: data.nullable(), ...date,
  })).max(30).optional(),
});
export type BackupDati = z.output<typeof schemaBackup>;
export const backupSchema = schemaBackup;

/** Sostituisce TUTTI i dati con quelli del backup, in una transazione: o tutto o niente. */
export async function ripristinaBackup(grezzo: unknown) {
  const r = schemaBackup.safeParse(grezzo);
  if (!r.success) {
    const primo = r.error.issues[0];
    throw new HttpError(400, `Backup non valido: ${primo?.path.join('.') ?? ''} ${primo?.message ?? ''}`.trim());
  }
  const b = r.data;
  if (!b.utenti.some((u) => u.ruolo === 'titolare' && !u.eliminatoIl)) {
    throw new HttpError(400, 'Il backup non contiene nessun titolare: dopo il ripristino nessuno potrebbe accedere');
  }
  const opz = (session: mongoose.ClientSession) => ({ session, timestamps: false });
  try {
    await mongoose.connection.transaction(async (session) => {
      // La versione della sessione non torna mai indietro: i cookie già revocati (cambio password,
      // «esci da tutti i dispositivi») devono restare revocati anche con un backup più vecchio.
      const versioni = new Map((await Utente.find({}, { versioneSessione: 1 }).session(session).lean()).map((u) => [String(u._id), u.versioneSessione ?? 0]));
      const utenti = b.utenti.map((u) => ({ ...u, versioneSessione: Math.max(u.versioneSessione ?? 0, versioni.get(u._id) ?? 0) }));
      // In sequenza: una sessione di transazione non ammette operazioni parallele.
      for (const m of [Utente, Impostazioni, Operatore, Servizio, Chiusura, Prenotazione, Occupazione] as (typeof Utente)[]) {
        await m.deleteMany({}, { session });
      }
      await Impostazioni.insertMany([b.impostazioni], opz(session));
      await Utente.insertMany(utenti, opz(session));
      await Operatore.insertMany(b.operatori, opz(session));
      await Servizio.insertMany(b.servizi, opz(session));
      await Chiusura.insertMany(b.chiusure, opz(session));
      await Prenotazione.insertMany(b.prenotazioni, opz(session));
      if (b.lavori) {
        await FotoLavoro.deleteMany({}, { session });
        await FotoLavoro.insertMany(b.lavori.map((f) => ({ ...f, dati: Buffer.from(f.dati, 'base64') })), opz(session));
      }
      await ricostruisciOccupazioni(session);
    });
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (String((e as Error)?.message).includes('E11000')) {
      throw new HttpError(400, 'Backup incoerente: contiene doppioni (email o orari occupati due volte)');
    }
    throw e;
  }
  return {
    utenti: b.utenti.length, operatori: b.operatori.length, servizi: b.servizi.length,
    chiusure: b.chiusure.length, prenotazioni: b.prenotazioni.length, lavori: b.lavori?.length ?? 0,
  };
}

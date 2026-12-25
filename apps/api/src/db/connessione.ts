import mongoose from 'mongoose';
import { Utente, Impostazioni, Operatore, Servizio, Chiusura, Prenotazione, Occupazione } from './modelli.js';

// Gli input arrivano già validati da zod (solo tipi primitivi), quindi non serve sanitizeFilter:
// renderebbe scomodi tutti i filtri con operatori ($lt, $in...).
mongoose.set('strictQuery', true);

const MODELLI = [Utente, Impostazioni, Operatore, Servizio, Chiusura, Prenotazione, Occupazione];

export async function connettiDb(uri: string, dbName: string) {
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10_000, maxPoolSize: 10, autoIndex: true });
  // Le collezioni devono esistere prima delle transazioni; syncIndexes garantisce gli indici unici.
  for (const m of MODELLI) {
    await m.createCollection();
    await m.syncIndexes();
  }
}

export async function disconnettiDb() {
  await mongoose.disconnect();
}

export const dbPronto = () => mongoose.connection.readyState === 1;

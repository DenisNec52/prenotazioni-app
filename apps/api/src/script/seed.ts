import { env } from '../env.js';
import { connettiDb, disconnettiDb } from '../db/connessione.js';
import { Chiusura, Occupazione, Operatore, Prenotazione, Servizio } from '../db/modelli.js';
import { creaDatiDiProva } from '../lib/avvio.js';

// Dati di prova. Uso: npm run seed [-- --reset] [-- --barbiere]
// Di base il parrucchiere «Salone Aurora»; con --barbiere il barber shop dimostrativo «Lama & Pettine».
// Senza --reset non tocca nulla se il listino esiste già. Non cancella mai gli utenti.
await connettiDb(env.MONGODB_URI, env.MONGODB_DB_NAME);

if (await Servizio.exists({})) {
  if (!process.argv.includes('--reset')) {
    console.error('Ci sono già dei servizi: usa --reset per sostituire operatori, servizi e prenotazioni con i dati di prova.');
    await disconnettiDb();
    process.exit(1);
  }
  for (const m of [Chiusura, Occupazione, Prenotazione, Servizio, Operatore]) await (m as typeof Servizio).deleteMany({});
}

const tipo = process.argv.includes('--barbiere') ? 'barbiere' : 'salone';
await creaDatiDiProva(tipo);
console.log(`Dati di prova «${tipo}» creati: 2 operatori, listino, orari mar–sab.`);
await disconnettiDb();

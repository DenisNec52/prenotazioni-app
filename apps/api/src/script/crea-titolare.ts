import { createInterface } from 'node:readline/promises';
import { env } from '../env.js';
import { connettiDb, disconnettiDb } from '../db/connessione.js';
import { Utente } from '../db/modelli.js';
import { hashPassword } from '../lib/sessione.js';

// Uso: npm run crea-titolare -- email nome   (password da env PASSWORD_TITOLARE, altrimenti chiesta qui)
const [emailArg, ...resto] = process.argv.slice(2);
const nome = resto.join(' ').trim();
if (!emailArg || !nome) { console.error('Uso: npm run crea-titolare -- email nome'); process.exit(1); }
const email = emailArg.trim().toLowerCase();

let password = process.env.PASSWORD_TITOLARE;
if (!password) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  password = (await rl.question('Password (almeno 8 caratteri; resta visibile mentre scrivi): ')).trim();
  rl.close();
}
if (password.length < 8 || password.length > 128) { console.error('La password deve avere da 8 a 128 caratteri.'); process.exit(1); }

await connettiDb(env.MONGODB_URI, env.MONGODB_DB_NAME);
if (await Utente.exists({ email, eliminatoIl: null })) {
  console.error('Esiste già un utente con questa email: nessuna modifica.');
  await disconnettiDb();
  process.exit(1);
}
await Utente.create({ email, nome, passwordHash: await hashPassword(password), ruolo: 'titolare' });
console.log(`Titolare creato: ${email}`);
await disconnettiDb();

import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { env } from '../env.js';
import { connettiDb, disconnettiDb } from '../db/connessione.js';
import { ripristinaBackup } from '../lib/backup.js';

// Uso: npm run ripristina -- file.json [--conferma]
// ATTENZIONE: sostituisce TUTTI i dati del database.
const file = process.argv[2];
if (!file) { console.error('Uso: npm run ripristina -- file.json [--conferma]'); process.exit(1); }

if (!process.argv.includes('--conferma')) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const risposta = await rl.question('Questo sostituisce TUTTI i dati del database. Scrivi RIPRISTINA per continuare: ');
  rl.close();
  if (risposta.trim() !== 'RIPRISTINA') { console.error('Annullato.'); process.exit(1); }
}

const contenuto: unknown = JSON.parse(await readFile(file, 'utf8'));
await connettiDb(env.MONGODB_URI, env.MONGODB_DB_NAME);
const r = await ripristinaBackup(contenuto);
console.log('Ripristino completato:', r);
await disconnettiDb();

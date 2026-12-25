import { writeFile } from 'node:fs/promises';
import { env } from '../env.js';
import { connettiDb, disconnettiDb } from '../db/connessione.js';
import { creaBackup } from '../lib/backup.js';

// Uso: npm run backup -- file.json   (stesso formato di GET /api/admin/esporta)
const file = process.argv[2];
if (!file) { console.error('Uso: npm run backup -- file.json'); process.exit(1); }

await connettiDb(env.MONGODB_URI, env.MONGODB_DB_NAME);
const b = await creaBackup();
// Il file contiene gli hash delle password: conservalo come un segreto.
await writeFile(file, JSON.stringify(b, null, 2), { encoding: 'utf8', mode: 0o600 });
console.log(`Backup salvato in ${file}: ${b.utenti.length} utenti, ${b.prenotazioni.length} prenotazioni.`);
await disconnettiDb();

import { env } from './env.js';
import { createApp } from './app.js';
import { connettiDb, disconnettiDb } from './db/connessione.js';
import { primoAvvio } from './lib/avvio.js';
import { creaInvioMeta } from './lib/whatsapp/meta.js';

await connettiDb(env.MONGODB_URI, env.MONGODB_DB_NAME);
const fatto = await primoAvvio({
  titolareEmail: env.TITOLARE_EMAIL, titolarePassword: env.TITOLARE_PASSWORD, titolareNome: env.TITOLARE_NOME, datiDiProva: env.DATI_DI_PROVA === '0' ? false : env.DATI_DI_PROVA === '1' ? 'salone' : 'barbiere',
});
// Stampa i passaggi del primo avvio completati, se ce ne sono.
if (fatto.length) console.log(`Primo avvio: ${fatto.join(', ')}`);
// WhatsApp si accende solo con WHATSAPP_ATTIVO=1 nelle variabili del server (env.ts controlla che ci siano le chiavi).
const whatsapp = env.WHATSAPP_ATTIVO === '1'
  ? {
    verifyToken: env.WHATSAPP_VERIFY_TOKEN!, appSecret: env.WHATSAPP_APP_SECRET!,
    invia: creaInvioMeta({ token: env.WHATSAPP_TOKEN!, phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID! }),
  }
  : undefined;
console.log(`WhatsApp: ${whatsapp ? 'acceso' : 'spento'}`);
const server = createApp({}, { whatsapp }).listen(env.PORT, () => console.log(`API in ascolto sulla porta ${env.PORT}`));

// Chiusura ordinata: finisce le richieste in corso e chiude la connessione al DB.
const chiudi = () => { server.close(() => { void disconnettiDb().then(() => process.exit(0)); }); };
process.on('SIGTERM', chiudi);
process.on('SIGINT', chiudi);

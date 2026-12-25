import { z } from 'zod';

// Validazione all'avvio: se manca qualcosa il server non parte. Nei messaggi solo il nome della
// variabile, mai il valore (potrebbe essere un segreto).
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'deve iniziare con mongodb:// o mongodb+srv://'),
  MONGODB_DB_NAME: z.string().regex(/^[A-Za-z0-9_-]{1,63}$/).default('prenotazioni'),
  JWT_SECRET: z.string().min(32, 'deve avere almeno 32 caratteri'),
  ALLOWED_ORIGINS: z.string().min(1).transform((s) => s.split(',').map((o) => o.trim()).filter(Boolean)),
  // Limiti di frequenza (valori di spec come default; configurabili per i test).
  LIMITE_ACCESSO: z.coerce.number().int().positive().default(10), // ogni 15 min per IP
  LIMITE_PRENOTAZIONI_ORA: z.coerce.number().int().positive().default(20), // per utente
  LIMITE_ACCOUNT: z.coerce.number().int().positive().default(8), // accessi sbagliati per email, ogni 15 min
  LIMITE_ADMIN: z.coerce.number().int().positive().default(300), // scritture, ogni 15 min
  // Primo avvio (facoltativo): crea il titolare se non c'è e, con DATI_DI_PROVA=1, il listino di prova.
  TITOLARE_EMAIL: z.email().optional(),
  TITOLARE_PASSWORD: z.string().min(12, 'deve avere almeno 12 caratteri').max(128).optional(),
  TITOLARE_NOME: z.string().min(1).max(80).optional(),
  DATI_DI_PROVA: z.enum(['0', '1', 'barbiere']).default('0'), // 1 = salone, barbiere = demo da barber shop
  LIMITE_PUBBLICO: z.coerce.number().int().positive().default(120), // al minuto per IP
  // Notifiche sul telefono (Web Push). Facoltative: se mancano, le chiavi si generano una volta e restano nel DB.
  VAPID_PUBLIC_KEY: z.string().regex(/^[A-Za-z0-9_-]{80,100}$/).optional(),
  VAPID_PRIVATE_KEY: z.string().regex(/^[A-Za-z0-9_-]{40,50}$/).optional(),
  // WhatsApp (Meta Cloud API). Spento di base: si accende solo da qui, sul server, mai dal sito.
  WHATSAPP_ATTIVO: z.enum(['0', '1']).default('0'),
  WHATSAPP_TOKEN: z.string().min(20).optional(), // token di accesso: serve per inviare
  WHATSAPP_PHONE_NUMBER_ID: z.string().regex(/^\d{5,30}$/).optional(),
  WHATSAPP_APP_SECRET: z.string().min(16).optional(), // firma X-Hub-Signature-256 dei messaggi in arrivo
  WHATSAPP_VERIFY_TOKEN: z.string().min(16).optional(), // scelto da noi, per la verifica del webhook
}).superRefine((e, ctx) => {
  if (e.WHATSAPP_ATTIVO === '1') {
    for (const k of ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'] as const) {
      if (!e[k]) ctx.addIssue({ code: 'custom', path: [k], message: 'obbligatoria con WHATSAPP_ATTIVO=1' });
    }
  }
  if (e.NODE_ENV === 'production' && e.ALLOWED_ORIGINS.some((o) => !o.startsWith('https://'))) {
    ctx.addIssue({ code: 'custom', path: ['ALLOWED_ORIGINS'], message: 'in produzione solo origini https://' });
  }
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Variabili d'ambiente non valide:");
  for (const issue of parsed.error.issues) console.error(` - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';

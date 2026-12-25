import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './env.js';
import { dbPronto } from './db/connessione.js';
import { richiediAccesso } from './middleware/auth.js';
import { gestoreErrori } from './middleware/errori.js';
import { PROXY_DAVANTI, controllaOrigine, creaLimitatori, limitiDaEnv, type Limiti } from './middleware/sicurezza.js';
import { routerAuth } from './routes/auth.js';
import { routerPubblico } from './routes/pubblico.js';
import { routerLavoriPubblico } from './routes/lavori.js';
import { routerMie } from './routes/mie.js';
import { routerAdmin } from './routes/admin/index.js';
import { routerWhatsapp, type OpzioniWhatsapp } from './routes/whatsapp.js';

/**
 * Crea l'app senza metterla in ascolto (la usano server.ts e i test).
 * `whatsapp`: solo se WhatsApp è acceso; senza, le sue rotte non esistono.
 */
export function createApp(limiti: Partial<Limiti> = {}, opzioni: { whatsapp?: OpzioniWhatsapp } = {}) {
  const lim = creaLimitatori({ ...limitiDaEnv(), ...limiti });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', PROXY_DAVANTI); // Render + Cloudflare davanti: vedi sicurezza.ts

  app.use(helmet());
  app.use(cors({ origin: env.ALLOWED_ORIGINS, credentials: true }));
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  // Parser da 100 kb ovunque tranne /admin/ripristina (ha il suo da 25 MB dietro l'autenticazione)
  // e il webhook WhatsApp, che legge il corpo grezzo per controllare la firma di Meta.
  const jsonPiccolo = express.json({ limit: '100kb', inflate: false });
  const conParserProprio = new Set(['/api/admin/ripristina', '/api/whatsapp/webhook']);
  app.use((req, res, next) => (conParserProprio.has(req.path) ? next() : jsonPiccolo(req, res, next)));
  app.use(cookieParser());
  app.use('/api', controllaOrigine);

  app.get('/api/salute', (_req, res) => {
    if (!dbPronto()) return res.status(503).json({ ok: false });
    res.json({ ok: true });
  });

  app.use('/api/auth', routerAuth(lim.accesso, lim.accessoAccount));
  app.use('/api/pubblico/lavori', lim.pubblico, routerLavoriPubblico());
  app.use('/api/pubblico', lim.pubblico, routerPubblico());
  app.use('/api/mie', richiediAccesso, routerMie(lim.prenotazioni, lim.accesso));
  app.use('/api/admin', routerAdmin(lim.adminScritture));
  if (opzioni.whatsapp) app.use('/api/whatsapp', routerWhatsapp(opzioni.whatsapp, lim.whatsapp));

  app.use('/api', (_req, res) => { res.status(404).json({ errore: 'Rotta non trovata' }); });
  app.use(gestoreErrori);
  return app;
}

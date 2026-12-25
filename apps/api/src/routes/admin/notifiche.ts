import { Router } from 'express';
import { z } from 'zod';
import { IscrizionePush } from '../../db/modelli.js';
import { HttpError } from '../../lib/http.js';
import { chiaviVapid, endpointValido, inviaA } from '../../lib/notifiche.js';
import { leggi } from '../../lib/validazione.js';

// Massimo dispositivi con le notifiche per account: oltre, si toglie il più vecchio.
export const MAX_DISPOSITIVI = 5;
// Verifica che il formato sia base64 URL valido, usato per le chiavi di crittografia.
const b64url = z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/);
// Schema per validare i dati di iscrizione alle notifiche push, inclusi endpoint e chiavi.
const iscrizione = z.object({
  endpoint: z.string().max(1000).refine(endpointValido, 'Servizio di notifiche non riconosciuto'),
  keys: z.object({ p256dh: b64url.min(80).max(100), auth: b64url.min(16).max(32) }),
});
const soloEndpoint = z.object({ endpoint: z.string().max(1000) });

/** Notifiche sul telefono della titolare: chiave pubblica, attiva/disattiva, prova. */
export function routerNotifiche() {
  const r = Router();

  r.get('/chiave', async (_req, res) => {
    res.json({ chiave: (await chiaviVapid()).publicKey });
  });

  r.post('/iscrizione', async (req, res) => {
    const d = leggi(iscrizione, req.body);
    const utente = req.utente!.id;
    await IscrizionePush.updateOne(
      { endpoint: d.endpoint },
      { $set: { utente, p256dh: d.keys.p256dh, auth: d.keys.auth } },
      { upsert: true },
    );
    const vecchie = await IscrizionePush.find({ utente }, { _id: 1 }).sort({ updatedAt: -1 }).skip(MAX_DISPOSITIVI).lean();
    if (vecchie.length) await IscrizionePush.deleteMany({ _id: { $in: vecchie.map((v) => v._id) } });
    res.status(204).end();
  });

  r.delete('/iscrizione', async (req, res) => {
    const d = leggi(soloEndpoint, req.body);
    await IscrizionePush.deleteOne({ endpoint: d.endpoint, utente: req.utente!.id });
    res.status(204).end();
  });

  r.post('/prova', async (req, res) => {
    const inviate = await inviaA([req.utente!.id], {
      titolo: 'Notifiche attive', testo: 'Da ora ti avviso qui quando una cliente prenota o annulla.', url: '/gestione',
    });
    if (!inviate) throw new HttpError(409, 'Nessun dispositivo con le notifiche attive');
    res.json({ inviate });
  });

  return r;
}

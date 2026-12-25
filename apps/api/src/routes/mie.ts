import { randomBytes } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Occupazione, Prenotazione, Utente } from '../db/modelli.js';
import { HttpError, nonTrovato } from '../lib/http.js';
import { caricaImpostazioni } from '../lib/impostazioni.js';
import { annullabile, annullaInTransazione, creaPrenotazione, viste } from '../lib/prenotazioni.js';
import { avvisaTitolare } from '../lib/notifiche.js';
import { cancellaSessione, hashPassword, impostaSessione, problemaPassword, verificaPassword } from '../lib/sessione.js';
import { extraIds, istante, leggi, objectId, objectIdOpz, pagina, paginazione } from '../lib/validazione.js';
import { utentePubblico } from './auth.js';

const queryLista = paginazione.extend({ quando: z.enum(['future', 'passate']).default('future') });
const nuova = z.object({
  servizio: objectId, extra: extraIds, operatore: objectIdOpz, inizio: istante,
  note: z.string().trim().max(500).default(''),
});
const idParam = z.object({ id: objectId });

/** `limitePassword`: le rotte che controllano la password hanno lo stesso limite dell'accesso (niente tentativi a raffica). */
export function routerMie(limitePrenotazioni: RequestHandler, limitePassword: RequestHandler) {
  const r = Router(); // montato dopo richiediAccesso

  r.get('/prenotazioni', async (req, res) => {
    const q = leggi(queryLista, req.query);
    const adesso = new Date();
    const filtro = { cliente: req.utente!.id, ...(q.quando === 'future' ? { fine: { $gte: adesso } } : { fine: { $lt: adesso } }) };
    const [docs, totale, imp] = await Promise.all([
      Prenotazione.find(filtro).sort({ inizio: q.quando === 'future' ? 1 : -1 }).skip((q.pagina - 1) * q.perPagina).limit(q.perPagina).lean(),
      Prenotazione.countDocuments(filtro),
      caricaImpostazioni(),
    ]);
    res.json(pagina(await viste(docs, imp, adesso, false), totale, q));
  });

  r.post('/prenotazioni', limitePrenotazioni, async (req, res) => {
    const d = leggi(nuova, req.body);
    const adesso = new Date();
    const creata = await creaPrenotazione({
      servizioId: d.servizio, extraIds: d.extra, operatoreId: d.operatore, inizio: d.inizio, note: d.note,
      cliente: new mongoose.Types.ObjectId(req.utente!.id), ospite: null, daTitolare: false, adesso,
    });
    const [v] = await viste([creata], await caricaImpostazioni(), adesso, false);
    res.status(201).json(v);
  });

  r.post('/prenotazioni/:id/annulla', async (req, res) => {
    const { id } = leggi(idParam, req.params);
    const adesso = new Date();
    const imp = await caricaImpostazioni();
    // Il filtro per cliente fa sì che le prenotazioni altrui risultino "non trovate".
    const p = await Prenotazione.findOne({ _id: id, cliente: req.utente!.id }).lean();
    if (!p) throw nonTrovato('Prenotazione');
    if (p.stato !== 'confermata') throw new HttpError(409, 'Questa prenotazione non è più attiva');
    if (!annullabile(p, imp, adesso)) throw new HttpError(409, 'Troppo tardi per annullare online: chiama l\'attività');
    const aggiornata = await mongoose.connection.transaction((session) => annullaInTransazione(id, 'cliente', session));
    avvisaTitolare('annullata', aggiornata);
    const [v] = await viste([aggiornata], imp, adesso, false);
    res.json(v);
  });

  r.get('/esporta', async (req, res) => {
    const utente = await Utente.findById(req.utente!.id).lean();
    // Un cliente ha al massimo poche centinaia di prenotazioni; il tetto evita risposte enormi.
    const prenotazioni = await Prenotazione.find({ cliente: req.utente!.id }).sort({ inizio: 1 }).limit(5000).lean();
    res.set('Content-Disposition', 'attachment; filename="i-miei-dati.json"');
    res.json({
      creatoIl: new Date().toISOString(),
      profilo: utente ? { ...utentePubblico(utente), creatoIl: utente.createdAt } : null,
      prenotazioni: prenotazioni.map((p) => ({
        id: String(p._id), inizio: p.inizio, fine: p.fine, stato: p.stato, note: p.note, servizio: p.copia.nomeServizio,
        operatore: p.copia.nomeOperatore, prezzoCent: p.copia.prezzoCent, durataMinuti: p.copia.durataMinuti, creataIl: p.createdAt,
      })),
    });
  });

  r.post('/password', limitePassword, async (req, res) => {
    const d = leggi(z.object({ attuale: z.string().min(1).max(128), nuova: z.string().max(128) }), req.body);
    const utente = await Utente.findById(req.utente!.id).lean();
    if (!utente || !(await verificaPassword(utente.passwordHash, d.attuale))) throw new HttpError(403, 'Password attuale errata');
    const problema = problemaPassword(d.nuova, utente.email, utente.ruolo === 'titolare' ? 12 : 8);
    if (problema) throw new HttpError(400, 'Dati non validi', { campi: { nuova: problema } });
    if (await verificaPassword(utente.passwordHash, d.nuova)) throw new HttpError(400, 'Dati non validi', { campi: { nuova: 'È uguale a quella attuale' } });
    // Nuova versione della sessione: gli altri dispositivi (o chi avesse rubato il cookie) vengono fatti uscire.
    const aggiornato = await Utente.findOneAndUpdate(
      { _id: utente._id }, { $set: { passwordHash: await hashPassword(d.nuova) }, $inc: { versioneSessione: 1 } },
      { returnDocument: 'after', projection: { versioneSessione: 1 } },
    ).lean();
    impostaSessione(res, String(utente._id), aggiornato?.versioneSessione ?? 0); // questo dispositivo resta dentro
    res.status(204).end();
  });

  // «Esci da tutti i dispositivi»: tutti i cookie esistenti di questo account smettono di valere.
  r.post('/esci-ovunque', async (req, res) => {
    await Utente.updateOne({ _id: req.utente!.id }, { $inc: { versioneSessione: 1 } });
    cancellaSessione(res);
    res.status(204).end();
  });

  r.delete('/account', limitePassword, async (req, res) => {
    const { password } = leggi(z.object({ password: z.string().min(1).max(128) }), req.body);
    const utente = await Utente.findById(req.utente!.id).lean();
    if (!utente || !(await verificaPassword(utente.passwordHash, password))) throw new HttpError(403, 'Password errata');
    if (utente.ruolo === 'titolare') throw new HttpError(409, 'L\'account del titolare non si può eliminare da qui');
    const annullate = await mongoose.connection.transaction(async (session) => {
      // Diritto alla cancellazione (GDPR art. 17): nome, email e telefono si cancellano davvero.
      // Restano solo le prenotazioni passate, senza dati personali, per i conti del salone.
      await Utente.updateOne({ _id: utente._id }, {
        $set: {
          eliminatoIl: new Date(), nome: 'Account eliminato', email: `eliminato-${String(utente._id)}@invalid`, telefono: null,
          passwordHash: await hashPassword(randomBytes(32).toString('hex')),
        },
        $inc: { versioneSessione: 1 },
      }, { session });
      const future = await Prenotazione.find({ cliente: utente._id, stato: 'confermata', inizio: { $gt: new Date() } }).session(session).lean();
      const ids = future.map((p) => p._id);
      await Prenotazione.updateMany({ _id: { $in: ids } }, { $set: { stato: 'annullata', annullataIl: new Date(), annullataDa: 'cliente' } }, { session });
      await Occupazione.deleteMany({ prenotazione: { $in: ids } }, { session });
      // Le note sono testo libero scritto dalla persona: possono contenere nome, telefono o altro.
      await Prenotazione.updateMany({ cliente: utente._id, note: { $ne: '' } }, { $set: { note: '' } }, { session });
      return future;
    });
    // Il titolare sa che quegli orari sono di nuovo liberi. Il nome è già cancellato: legge «Account eliminato».
    for (const p of annullate) avvisaTitolare('annullata', p);
    cancellaSessione(res);
    res.status(204).end();
  });

  return r;
}

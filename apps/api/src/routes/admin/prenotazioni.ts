import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { DateTime } from 'luxon';
import { Chiusura, Prenotazione, STATI, Utente, type Stato } from '../../db/modelli.js';
import { HttpError, nonTrovato } from '../../lib/http.js';
import { STATI_CHE_OCCUPANO } from '../../lib/disponibilita.js';
import { caricaImpostazioni } from '../../lib/impostazioni.js';
import { annullaInTransazione, creaPrenotazione, viste } from '../../lib/prenotazioni.js';
import { dataIso, dataIsoOpz, escapeRegex, istante, leggi, objectId, objectIdOpz, pagina, paginazione, extraIds } from '../../lib/validazione.js';
import { vistaChiusura } from './chiusure.js';

const vuoto = (v: unknown) => (v === '' ? undefined : v);
const statoOpz = z.preprocess(vuoto, z.enum(STATI).optional());
const idParam = z.object({ id: objectId });

const queryLista = paginazione.extend({
  stato: statoOpz, operatore: objectIdOpz, da: dataIsoOpz, a: dataIsoOpz,
  q: z.preprocess(vuoto, z.string().trim().min(1).max(80).optional()),
});
const queryAgenda = z.object({ da: dataIso, a: dataIso, operatore: objectIdOpz, annullate: z.enum(['0', '1']).default('0') });
const nuova = z.object({
  servizio: objectId, extra: extraIds, operatore: objectId, inizio: istante, note: z.string().trim().max(500).default(''),
  cliente: objectId.optional(),
  ospite: z.object({ nome: z.string().trim().min(1).max(80), telefono: z.string().trim().max(30).default('') }).optional(),
}).refine((d) => Boolean(d.cliente) !== Boolean(d.ospite), { message: 'Indica o un cliente o un ospite (uno solo)', path: ['cliente'] });

export function routerPrenotazioniAdmin() {
  const r = Router();

  r.get('/riepilogo', async (_req, res) => {
    const imp = await caricaImpostazioni();
    const adesso = new Date();
    const ora = DateTime.fromJSDate(adesso, { zone: imp.fusoOrario });
    const oggi0 = ora.startOf('day');
    const sett0 = ora.startOf('week'); // luxon: la settimana inizia di lunedì
    const attive = { $in: ['confermata', 'completata'] as Stato[] };
    const [oggi, settimana, prossime] = await Promise.all([
      Prenotazione.countDocuments({ stato: attive, inizio: { $gte: oggi0.toJSDate(), $lt: oggi0.plus({ days: 1 }).toJSDate() } }),
      Prenotazione.aggregate<{ n: number; tot: number }>([
        { $match: { stato: attive, inizio: { $gte: sett0.toJSDate(), $lt: sett0.plus({ weeks: 1 }).toJSDate() } } },
        { $group: { _id: null, n: { $sum: 1 }, tot: { $sum: '$copia.prezzoCent' } } },
      ]),
      Prenotazione.find({ stato: 'confermata', inizio: { $gte: adesso } }).sort({ inizio: 1 }).limit(5).lean(),
    ]);
    res.json({
      oggi, settimana: settimana[0]?.n ?? 0, incassoSettimanaCent: settimana[0]?.tot ?? 0,
      prossime: await viste(prossime, imp, adesso, true),
    });
  });

  r.get('/agenda', async (req, res) => {
    const q = leggi(queryAgenda, req.query);
    const imp = await caricaImpostazioni();
    const da = DateTime.fromISO(q.da, { zone: imp.fusoOrario }).startOf('day');
    const fine = DateTime.fromISO(q.a, { zone: imp.fusoOrario }).plus({ days: 1 }).startOf('day');
    const giorni = fine.diff(da, 'days').days;
    if (giorni < 1) throw new HttpError(400, 'La data finale deve essere uguale o successiva a quella iniziale');
    if (giorni > 31 + 0.5) throw new HttpError(400, 'L\'agenda può coprire al massimo 31 giorni');
    const stati = q.annullate === '1' ? [...STATI] : STATI_CHE_OCCUPANO;
    const filtroPren = { stato: { $in: stati }, inizio: { $gte: da.toJSDate(), $lt: fine.toJSDate() }, ...(q.operatore ? { operatore: q.operatore } : {}) };
    const filtroChi = { da: { $lt: fine.toJSDate() }, a: { $gt: da.toJSDate() }, ...(q.operatore ? { $or: [{ operatore: null }, { operatore: q.operatore }] } : {}) };
    const [pren, chiusure] = await Promise.all([
      Prenotazione.find(filtroPren).sort({ inizio: 1 }).limit(3000).lean(), // tetto di sicurezza
      Chiusura.find(filtroChi).sort({ da: 1 }).limit(500).lean(),
    ]);
    res.json({ prenotazioni: await viste(pren, imp, new Date(), true), chiusure: chiusure.map(vistaChiusura) });
  });

  r.get('/prenotazioni', async (req, res) => {
    const q = leggi(queryLista, req.query);
    const imp = await caricaImpostazioni();
    const filtro: Record<string, unknown> = {};
    if (q.stato) filtro.stato = q.stato;
    if (q.operatore) filtro.operatore = q.operatore;
    if (q.da || q.a) {
      const range: Record<string, Date> = {};
      if (q.da) range.$gte = DateTime.fromISO(q.da, { zone: imp.fusoOrario }).startOf('day').toJSDate();
      if (q.a) range.$lt = DateTime.fromISO(q.a, { zone: imp.fusoOrario }).plus({ days: 1 }).startOf('day').toJSDate();
      filtro.inizio = range;
    }
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      const clienti = await Utente.find({ $or: [{ nome: rx }, { email: rx }] }, { _id: 1 }).limit(500).lean();
      filtro.$or = [{ cliente: { $in: clienti.map((c) => c._id) } }, { 'ospite.nome': rx }];
    }
    const [docs, totale] = await Promise.all([
      Prenotazione.find(filtro).sort({ inizio: -1 }).skip((q.pagina - 1) * q.perPagina).limit(q.perPagina).lean(),
      Prenotazione.countDocuments(filtro),
    ]);
    res.json(pagina(await viste(docs, imp, new Date(), true), totale, q));
  });

  r.post('/prenotazioni', async (req, res) => {
    const d = leggi(nuova, req.body);
    if (d.cliente && !(await Utente.exists({ _id: d.cliente, eliminatoIl: null }))) throw new HttpError(400, 'Cliente non trovato');
    const adesso = new Date();
    const creata = await creaPrenotazione({
      servizioId: d.servizio, extraIds: d.extra, operatoreId: d.operatore, inizio: d.inizio, note: d.note,
      cliente: d.cliente ? new mongoose.Types.ObjectId(d.cliente) : null, ospite: d.ospite ?? null, daTitolare: true, adesso,
    });
    const [v] = await viste([creata], await caricaImpostazioni(), adesso, true);
    res.status(201).json(v);
  });

  r.patch('/prenotazioni/:id', async (req, res) => {
    const { id } = leggi(idParam, req.params);
    const { stato } = leggi(z.object({ stato: z.enum(STATI) }), req.body);
    const p = await Prenotazione.findById(id).lean();
    if (!p) throw nonTrovato('Prenotazione');
    if (p.stato === 'annullata') throw new HttpError(409, 'Una prenotazione annullata non si può modificare');
    let aggiornata: Awaited<ReturnType<typeof creaPrenotazione>> = p;
    if (stato === 'annullata') {
      aggiornata = await mongoose.connection.transaction((session) => annullaInTransazione(id, 'titolare', session));
    } else if (stato !== p.stato) {
      // Confermata/completata/assente mantengono l'occupazione dell'orario.
      // Il filtro sullo stato: se il cliente ha annullato nel frattempo, l'orario è già libero e non va ripreso.
      const r = await Prenotazione.findOneAndUpdate({ _id: id, stato: { $ne: 'annullata' } }, { $set: { stato } }, { returnDocument: 'after', lean: true });
      if (!r) throw new HttpError(409, 'Una prenotazione annullata non si può modificare');
      aggiornata = r;
    }
    const [v] = await viste([aggiornata], await caricaImpostazioni(), new Date(), true);
    res.json(v);
  });

  return r;
}

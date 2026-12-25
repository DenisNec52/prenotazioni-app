import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Operatore, Prenotazione, Servizio, type IOperatore, type IServizio } from '../../db/modelli.js';
import { HttpError, nonTrovato } from '../../lib/http.js';
import { caricaImpostazioni } from '../../lib/impostazioni.js';
import { orariSchema } from '../../lib/orari.js';
import { leggi, objectId, pagina, paginazione } from '../../lib/validazione.js';

const idParam = z.object({ id: objectId });

// ---------- Servizi ----------
const servizioBody = z.object({
  nome: z.string().trim().min(1, 'Il nome è obbligatorio').max(100),
  descrizione: z.string().trim().max(1000).default(''),
  durataMinuti: z.number().int().min(5).max(480),
  prezzoCent: z.number().int().min(0).max(10_000_000),
  operatori: z.array(objectId).min(1, 'Serve almeno un operatore').max(50),
  attivo: z.boolean().default(true),
  ordine: z.number().int().min(0).max(100_000).default(0),
});
const vistaServizio = (s: IServizio) => ({
  id: String(s._id), nome: s.nome, descrizione: s.descrizione, durataMinuti: s.durataMinuti, prezzoCent: s.prezzoCent,
  operatori: s.operatori.map(String), attivo: s.attivo, ordine: s.ordine,
});

async function controllaServizio(d: z.output<typeof servizioBody>) {
  const imp = await caricaImpostazioni();
  if (d.durataMinuti % imp.passoMinuti !== 0) {
    throw new HttpError(400, 'Dati non validi', { campi: { durataMinuti: `La durata deve essere multipla di ${imp.passoMinuti} minuti` } });
  }
  const unici = [...new Set(d.operatori)];
  if (await Operatore.countDocuments({ _id: { $in: unici }, eliminatoIl: null }) !== unici.length) {
    throw new HttpError(400, 'Dati non validi', { campi: { operatori: 'Almeno un operatore non esiste' } });
  }
  return { ...d, operatori: unici };
}

export function routerServizi() {
  const r = Router();
  r.get('/', async (req, res) => {
    const q = leggi(paginazione, req.query);
    const filtro = { eliminatoIl: null };
    const [docs, totale] = await Promise.all([
      Servizio.find(filtro).sort({ ordine: 1, nome: 1 }).skip((q.pagina - 1) * q.perPagina).limit(q.perPagina).lean(),
      Servizio.countDocuments(filtro),
    ]);
    res.json(pagina(docs.map(vistaServizio), totale, q));
  });
  r.post('/', async (req, res) => {
    const d = await controllaServizio(leggi(servizioBody, req.body));
    res.status(201).json(vistaServizio((await Servizio.create(d)).toObject()));
  });
  r.put('/:id', async (req, res) => {
    const { id } = leggi(idParam, req.params);
    const d = await controllaServizio(leggi(servizioBody, req.body));
    const s = await Servizio.findOneAndUpdate({ _id: id, eliminatoIl: null }, { $set: d }, { returnDocument: 'after', lean: true });
    if (!s) throw nonTrovato('Servizio');
    res.json(vistaServizio(s));
  });
  r.delete('/:id', async (req, res) => {
    const { id } = leggi(idParam, req.params);
    // Soft delete: le prenotazioni esistenti conservano la loro "copia" del servizio.
    const s = await Servizio.findOneAndUpdate({ _id: id, eliminatoIl: null }, { $set: { eliminatoIl: new Date() } });
    if (!s) throw nonTrovato('Servizio');
    res.status(204).end();
  });
  return r;
}

// ---------- Operatori ----------
const operatoreBody = z.object({
  nome: z.string().trim().min(1, 'Il nome è obbligatorio').max(80),
  colore: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Colore non valido (#rrggbb)'),
  orari: orariSchema.nullable().default(null),
  attivo: z.boolean().default(true),
});
const vistaOperatore = (o: IOperatore) => ({ id: String(o._id), nome: o.nome, colore: o.colore, orari: o.orari ?? null, attivo: o.attivo });

export function routerOperatori() {
  const r = Router();
  r.get('/', async (req, res) => {
    const q = leggi(paginazione, req.query);
    const filtro = { eliminatoIl: null };
    const [docs, totale] = await Promise.all([
      Operatore.find(filtro).sort({ nome: 1 }).skip((q.pagina - 1) * q.perPagina).limit(q.perPagina).lean(),
      Operatore.countDocuments(filtro),
    ]);
    res.json(pagina(docs.map(vistaOperatore), totale, q));
  });
  r.post('/', async (req, res) => {
    const d = leggi(operatoreBody, req.body);
    res.status(201).json(vistaOperatore((await Operatore.create(d)).toObject()));
  });
  r.put('/:id', async (req, res) => {
    const { id } = leggi(idParam, req.params);
    const d = leggi(operatoreBody, req.body);
    const o = await Operatore.findOneAndUpdate({ _id: id, eliminatoIl: null }, { $set: d }, { returnDocument: 'after', lean: true });
    if (!o) throw nonTrovato('Operatore');
    res.json(vistaOperatore(o));
  });
  r.delete('/:id', async (req, res) => {
    const { id } = leggi(idParam, req.params);
    if (!(await Operatore.exists({ _id: id, eliminatoIl: null }))) throw nonTrovato('Operatore');
    const future = await Prenotazione.countDocuments({ operatore: id, stato: 'confermata', inizio: { $gt: new Date() } });
    if (future > 0) throw new HttpError(409, `L'operatore ha ${future} prenotazioni future confermate: spostale o annullale prima`, { prenotazioni: future });
    await mongoose.connection.transaction(async (session) => {
      await Operatore.updateOne({ _id: id }, { $set: { eliminatoIl: new Date() } }, { session });
      await Servizio.updateMany({ operatori: id }, { $pull: { operatori: id } }, { session }); // niente servizi con operatori fantasma
    });
    res.status(204).end();
  });
  return r;
}

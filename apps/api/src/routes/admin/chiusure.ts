import { Router } from 'express';
import { z } from 'zod';
import { DateTime } from 'luxon';
import { Chiusura, Operatore, Prenotazione, type IChiusura } from '../../db/modelli.js';
import { HttpError, nonTrovato } from '../../lib/http.js';
import { caricaImpostazioni } from '../../lib/impostazioni.js';
import { dataIsoOpz, istante, leggi, objectId, pagina, paginazione } from '../../lib/validazione.js';

export const vistaChiusura = (c: Pick<IChiusura, '_id' | 'da' | 'a' | 'operatore' | 'motivo'>) =>
  ({ id: String(c._id), da: c.da.toISOString(), a: c.a.toISOString(), operatore: c.operatore ? String(c.operatore) : null, motivo: c.motivo });

const nuova = z.object({
  da: istante, a: istante, operatore: objectId.nullable().default(null), motivo: z.string().trim().max(200).default(''),
}).refine((d) => d.da < d.a, { message: 'La fine deve essere dopo l\'inizio', path: ['a'] });

export function routerChiusure() {
  const r = Router();

  r.get('/', async (req, res) => {
    const q = leggi(paginazione.extend({ da: dataIsoOpz, a: dataIsoOpz }), req.query);
    const imp = await caricaImpostazioni();
    const filtro: Record<string, unknown> = {};
    if (q.da) filtro.a = { $gt: DateTime.fromISO(q.da, { zone: imp.fusoOrario }).startOf('day').toJSDate() };
    if (q.a) filtro.da = { $lt: DateTime.fromISO(q.a, { zone: imp.fusoOrario }).plus({ days: 1 }).startOf('day').toJSDate() };
    const [docs, totale] = await Promise.all([
      Chiusura.find(filtro).sort({ da: 1 }).skip((q.pagina - 1) * q.perPagina).limit(q.perPagina).lean(),
      Chiusura.countDocuments(filtro),
    ]);
    res.json(pagina(docs.map(vistaChiusura), totale, q));
  });

  r.post('/', async (req, res) => {
    const d = leggi(nuova, req.body);
    const forza = req.query.forza === '1';
    if (d.operatore && !(await Operatore.exists({ _id: d.operatore, eliminatoIl: null }))) throw new HttpError(400, 'Operatore non trovato');
    if (!forza) {
      const prenotazioni = await Prenotazione.countDocuments({
        stato: 'confermata', inizio: { $lt: d.a }, fine: { $gt: d.da }, ...(d.operatore ? { operatore: d.operatore } : {}),
      });
      if (prenotazioni > 0) {
        throw new HttpError(409, `In questo periodo ci sono ${prenotazioni} prenotazioni confermate: annullale prima o conferma la chiusura`, { prenotazioni });
      }
    }
    const c = await Chiusura.create(d);
    res.status(201).json(vistaChiusura(c));
  });

  r.delete('/:id', async (req, res) => {
    const { id } = leggi(z.object({ id: objectId }), req.params);
    const c = await Chiusura.findByIdAndDelete(id).lean(); // cancellazione vera, come da specifica
    if (!c) throw nonTrovato('Chiusura');
    res.status(204).end();
  });

  return r;
}

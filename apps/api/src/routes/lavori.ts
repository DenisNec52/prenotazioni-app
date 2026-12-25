import { Router, raw } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { FotoLavoro, MAX_BYTE_FOTO, MAX_FOTO, MAX_FOTO_TOLTE, TIPI_FOTO, type IFotoLavoro } from '../db/modelli.js';
import { HttpError } from '../lib/http.js';
import { leggi, objectId } from '../lib/validazione.js';

// Galleria dei lavori: elenco e immagini pubbliche, caricamento e modifica solo per il titolare.

/** Il tipo vero del file dai primi byte: non ci si fida del Content-Type mandato dal browser. */
export function tipoDaiByte(b: Buffer): (typeof TIPI_FOTO)[number] | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Con .lean() Mongo restituisce un Binary, non un Buffer. */
const comeBuffer = (d: unknown): Buffer =>
  Buffer.isBuffer(d) ? d : Buffer.from((d as { buffer: Uint8Array }).buffer);

// Crea un oggetto con informazioni essenziali per la foto: ID, testo alternativo e indirizzo con versione per evitare cache vecchie.
const vista = (f: Pick<IFotoLavoro, '_id' | 'alt' | 'updatedAt'>) => ({
  id: String(f._id),
  alt: f.alt,
  // La data nell'indirizzo: se la foto cambia, il browser non usa la copia vecchia.
  src: `/api/pubblico/lavori/${String(f._id)}?v=${f.updatedAt.getTime()}`,
});
// Recupera le foto non eliminate, ordinandole per ordine e ID, e limita il numero massimo di foto.
const elenco = () => FotoLavoro.find({ eliminatoIl: null }, { alt: 1, ordine: 1, updatedAt: 1 }).sort({ ordine: 1, _id: 1 }).limit(MAX_FOTO).lean();

// Definisce il router per le operazioni pubbliche sulle foto dei lavori.
export function routerLavoriPubblico() {
  const r = Router();
  r.get('/', async (_req, res) => { res.json((await elenco()).map(vista)); });
  r.get('/:id', async (req, res) => {
    const id = leggi(objectId, req.params.id);
    const f = await FotoLavoro.findOne({ _id: id, eliminatoIl: null }, { dati: 1, tipo: 1 }).lean();
    if (!f) throw new HttpError(404, 'Foto non trovata');
    // L'indirizzo cambia quando cambia la foto (?v=…): si può tenere in cache a lungo.
    res.set({ 'Content-Type': f.tipo, 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.send(comeBuffer(f.dati));
  });
  return r;
}

// Definisce il router per le operazioni amministrative sulle foto dei lavori.
export function routerLavoriAdmin() {
  const r = Router();
  r.get('/', async (_req, res) => { res.json((await elenco()).map(vista)); });

  // Corpo = i byte dell'immagine (già rimpicciolita dal browser); la descrizione arriva nella query.
  r.post('/', raw({ type: [...TIPI_FOTO], limit: MAX_BYTE_FOTO }), async (req, res) => {
    const { alt } = leggi(z.object({ alt: z.string().trim().max(200).default('') }), req.query);
    const dati = req.body;
    if (!Buffer.isBuffer(dati) || dati.length === 0) throw new HttpError(400, 'Nessuna immagine ricevuta (JPEG, PNG o WebP)');
    const tipo = tipoDaiByte(dati);
    if (!tipo) throw new HttpError(400, 'Il file non è un\'immagine JPEG, PNG o WebP');
    if (await FotoLavoro.countDocuments({ eliminatoIl: null }) >= MAX_FOTO) {
      throw new HttpError(409, `Al massimo ${MAX_FOTO} foto: togline una prima di aggiungerne altre`);
    }
    const ultima = await FotoLavoro.findOne({ eliminatoIl: null }, { ordine: 1 }).sort({ ordine: -1 }).lean();
    const f = await FotoLavoro.create({ dati, tipo, alt, ordine: (ultima?.ordine ?? -1) + 1 });
    res.status(201).json(vista(f));
  });

  r.patch('/:id', async (req, res) => {
    const id = leggi(objectId, req.params.id);
    const { alt } = leggi(z.object({ alt: z.string().trim().max(200) }), req.body);
    const f = await FotoLavoro.findOneAndUpdate({ _id: id, eliminatoIl: null }, { $set: { alt } }, { returnDocument: 'after', projection: { alt: 1, updatedAt: 1 } }).lean();
    if (!f) throw new HttpError(404, 'Foto non trovata');
    res.json(vista(f));
  });

  // Nuovo ordine: l'elenco completo degli id, dal primo all'ultimo. Tutto insieme o niente.
  r.put('/ordine', async (req, res) => {
    const { ids } = leggi(z.object({ ids: z.array(objectId).max(MAX_FOTO) }), req.body);
    const attuali = await FotoLavoro.find({ eliminatoIl: null }, { _id: 1 }).lean();
    const insieme = new Set(attuali.map((f) => String(f._id)));
    if (ids.length !== insieme.size || new Set(ids).size !== ids.length || !ids.every((i) => insieme.has(i))) {
      throw new HttpError(400, 'L\'ordine deve contenere tutte le foto, una volta sola');
    }
    await mongoose.connection.transaction(async (session) => {
      await FotoLavoro.bulkWrite(ids.map((id, ordine) => ({ updateOne: { filter: { _id: id }, update: { $set: { ordine } } } })), { session });
    });
    res.json((await elenco()).map(vista));
  });

  // Eliminazione morbida: la foto resta nel DB (e nel backup) e si può recuperare.
  r.delete('/:id', async (req, res) => {
    const id = leggi(objectId, req.params.id);
    const f = await FotoLavoro.updateOne({ _id: id, eliminatoIl: null }, { $set: { eliminatoIl: new Date() } });
    if (f.matchedCount === 0) throw new HttpError(404, 'Foto non trovata');
    // Tiene il DB (e il backup) piccolo: delle foto tolte restano solo le più recenti.
    const vecchie = await FotoLavoro.find({ eliminatoIl: { $ne: null } }, { _id: 1 }).sort({ eliminatoIl: -1 }).skip(MAX_FOTO_TOLTE).lean();
    if (vecchie.length) await FotoLavoro.deleteMany({ _id: { $in: vecchie.map((v) => v._id) } });
    res.status(204).end();
  });
  return r;
}

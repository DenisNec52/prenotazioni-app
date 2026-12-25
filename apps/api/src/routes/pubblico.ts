import { Router } from 'express';
import { z } from 'zod';
import { DateTime } from 'luxon';
import { Operatore, Servizio } from '../db/modelli.js';
import { caricaContesto, disponibilitaDelGiorno } from '../lib/disponibilita.js';
import { caricaImpostazioni } from '../lib/impostazioni.js';
import { HttpError } from '../lib/http.js';
import { dataIso, extraIds, leggi, meseIso, objectId, objectIdOpz } from '../lib/validazione.js';

export function routerPubblico() {
  const r = Router();

  r.get('/attivita', async (_req, res) => {
    const i = await caricaImpostazioni();
    res.json({
      nome: i.nome, descrizione: i.descrizione, indirizzo: i.indirizzo, telefono: i.telefono, orari: i.orari,
      passoMinuti: i.passoMinuti, annullabileFinoMinuti: i.annullabileFinoMinuti, prenotabileFinoGiorni: i.prenotabileFinoGiorni,
      sito: i.sito,
    });
  });

  r.get('/servizi', async (_req, res) => {
    // Limite di sicurezza: un listino ha poche decine di voci, mai migliaia.
    const servizi = await Servizio.find({ eliminatoIl: null, attivo: true }).sort({ ordine: 1, nome: 1 }).limit(200).lean();
    const ids = [...new Set(servizi.flatMap((s) => s.operatori.map(String)))];
    const operatori = await Operatore.find({ _id: { $in: ids }, eliminatoIl: null, attivo: true }, { nome: 1, colore: 1 }).lean(); // una query sola
    const perId = new Map(operatori.map((o) => [String(o._id), { id: String(o._id), nome: o.nome, colore: o.colore }]));
    res.json(servizi.map((s) => ({
      id: String(s._id), nome: s.nome, descrizione: s.descrizione, durataMinuti: s.durataMinuti, prezzoCent: s.prezzoCent,
      operatori: s.operatori.map((o) => perId.get(String(o))).filter((o) => o !== undefined),
    })).filter((s) => s.operatori.length > 0));
  });

  const queryDisp = z.object({ servizio: objectId, extra: extraIds, data: dataIso, operatore: objectIdOpz });
  r.get('/disponibilita', async (req, res) => {
    const q = leggi(queryDisp, req.query);
    const imp = await caricaImpostazioni();
    const inizio = DateTime.fromISO(q.data, { zone: imp.fusoOrario }).startOf('day');
    const ctx = await caricaContesto({ imp, servizioId: q.servizio, extraIds: q.extra, operatoreId: q.operatore, da: inizio.toJSDate(), a: inizio.plus({ days: 1 }).toJSDate() });
    if (!ctx) throw new HttpError(404, 'Servizio non trovato');
    const orari = disponibilitaDelGiorno(ctx, q.data, new Date()).map((s) => ({ inizio: s.inizio.toISOString(), operatori: s.operatori }));
    res.json({ data: q.data, orari });
  });

  const queryGiorni = z.object({ servizio: objectId, extra: extraIds, mese: meseIso, operatore: objectIdOpz });
  r.get('/giorni', async (req, res) => {
    const q = leggi(queryGiorni, req.query);
    const imp = await caricaImpostazioni();
    const primo = DateTime.fromISO(`${q.mese}-01`, { zone: imp.fusoOrario });
    const dopo = primo.plus({ months: 1 });
    // Una sola lettura per tutto il mese; poi il calcolo (puro) giorno per giorno.
    const ctx = await caricaContesto({ imp, servizioId: q.servizio, extraIds: q.extra, operatoreId: q.operatore, da: primo.toJSDate(), a: dopo.toJSDate() });
    if (!ctx) throw new HttpError(404, 'Servizio non trovato');
    const adesso = new Date();
    const giorni: { data: string; liberi: number }[] = [];
    for (let g = primo; g < dopo; g = g.plus({ days: 1 })) {
      const data = g.toISODate()!;
      giorni.push({ data, liberi: disponibilitaDelGiorno(ctx, data, adesso).length });
    }
    res.json({ giorni });
  });

  return r;
}

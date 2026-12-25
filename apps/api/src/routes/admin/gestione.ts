import { Router, json } from 'express';
import { z } from 'zod';
import { DateTime, IANAZone } from 'luxon';
import { Impostazioni, Prenotazione, Servizio, TEMI, Utente } from '../../db/modelli.js';
import { applicaModello } from '../../lib/avvio.js';
import { creaBackup, ripristinaBackup } from '../../lib/backup.js';
import { HttpError } from '../../lib/http.js';
import { caricaImpostazioni } from '../../lib/impostazioni.js';
import { orariSchema } from '../../lib/orari.js';
import { escapeRegex, leggi, pagina, paginazione } from '../../lib/validazione.js';

const impostazioniBody = z.object({
  nome: z.string().trim().min(1).max(100),
  descrizione: z.string().trim().max(2000).default(''),
  indirizzo: z.string().trim().max(200).default(''),
  telefono: z.string().trim().max(30).default(''),
  fusoOrario: z.string().refine((z) => IANAZone.isValidZone(z), 'Fuso orario non valido'),
  passoMinuti: z.union([5, 10, 15, 20, 30, 60].map((n) => z.literal(n)) as [z.ZodLiteral<5>, ...z.ZodLiteral<number>[]]),
  anticipoMinimoMinuti: z.number().int().min(0).max(60 * 24 * 30),
  prenotabileFinoGiorni: z.number().int().min(1).max(365),
  annullabileFinoMinuti: z.number().int().min(0).max(60 * 24 * 30),
  orari: orariSchema,
});
// Definisce i dati del sito (slogan, tema, link Instagram) che vengono salvati nelle impostazioni.
const sitoBody = z.object({
  slogan: z.string().trim().max(120).default(''),
  chiSiamo: z.string().trim().max(2000).default(''),
  avviso: z.string().trim().max(200).default(''),
  tema: z.enum(TEMI).default('terra'),
  // Solo un profilo Instagram vero, in https: il link finisce nel sito pubblico.
  instagram: z.union([z.literal(''), z.url({ protocol: /^https$/, hostname: /^(www\.)?instagram\.com$/, error: 'Inserisci un link https://instagram.com/…' })]).default(''),
  piePagina: z.string().trim().max(200).default(''),
  demo: z.boolean().default(false),
});
const vistaImp = (i: Awaited<ReturnType<typeof caricaImpostazioni>>) => ({
  nome: i.nome, descrizione: i.descrizione, indirizzo: i.indirizzo, telefono: i.telefono, fusoOrario: i.fusoOrario,
  passoMinuti: i.passoMinuti, anticipoMinimoMinuti: i.anticipoMinimoMinuti, prenotabileFinoGiorni: i.prenotabileFinoGiorni,
  annullabileFinoMinuti: i.annullabileFinoMinuti, orari: i.orari, sito: i.sito,
});

export function routerGestione() {
  const r = Router();

  r.get('/impostazioni', async (_req, res) => { res.json(vistaImp(await caricaImpostazioni())); });

  r.put('/impostazioni', async (req, res) => {
    const d = leggi(impostazioniBody, req.body);
    const attuali = await caricaImpostazioni();
    const cambiaPasso = d.passoMinuti !== attuali.passoMinuti;
    if (cambiaPasso && await Servizio.exists({ eliminatoIl: null, $expr: { $ne: [{ $mod: ['$durataMinuti', d.passoMinuti] }, 0] } })) {
      throw new HttpError(409, `Alcuni servizi hanno una durata non multipla di ${d.passoMinuti} minuti: modificali prima`);
    }
    // Le celle anti-doppione non dipendono dal passo: le prenotazioni esistenti restano valide così come sono.
    await Impostazioni.updateOne({ _id: 'attivita' }, { $set: d });
    res.json(vistaImp(await caricaImpostazioni()));
  });

  // Testi e aspetto del sito: rotta a parte, così non tocca orari e passo.
  r.put('/sito', async (req, res) => {
    const sito = leggi(sitoBody, req.body);
    await caricaImpostazioni(); // crea il documento con gli orari di partenza, se manca
    await Impostazioni.updateOne({ _id: 'attivita' }, { $set: { sito } });
    res.json((await caricaImpostazioni()).sito);
  });

  // Cancella listino, operatori e prenotazioni: serve una conferma esplicita, come per il ripristino.
  r.post('/modello', async (req, res) => {
    if (req.get('x-conferma') !== 'SOSTITUISCI') {
      throw new HttpError(400, "Conferma mancante: serve l'header X-Conferma: SOSTITUISCI");
    }
    const { tipo } = leggi(z.object({ tipo: z.enum(['salone', 'barbiere']) }), req.body);
    await applicaModello(tipo);
    res.json({ ok: true, tipo });
  });

  r.get('/clienti', async (req, res) => {
    const q = leggi(paginazione.extend({ q: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().min(1).max(80).optional()) }), req.query);
    const filtro: Record<string, unknown> = { ruolo: 'cliente', eliminatoIl: null };
    if (q.q) { const rx = new RegExp(escapeRegex(q.q), 'i'); filtro.$or = [{ nome: rx }, { email: rx }]; }
    const [utenti, totale] = await Promise.all([
      Utente.find(filtro, { nome: 1, email: 1, telefono: 1 }).sort({ nome: 1, _id: 1 }).skip((q.pagina - 1) * q.perPagina).limit(q.perPagina).lean(),
      Utente.countDocuments(filtro),
    ]);
    // Un'unica aggregazione per tutta la pagina (niente query per cliente).
    const adesso = new Date();
    const stat = await Prenotazione.aggregate<{ _id: unknown; n: number; ultima: Date | null }>([
      { $match: { cliente: { $in: utenti.map((u) => u._id) }, stato: { $ne: 'annullata' } } },
      { $group: {
        _id: '$cliente', n: { $sum: 1 },
        ultima: { $max: { $cond: [{ $and: [{ $lte: ['$inizio', adesso] }, { $in: ['$stato', ['confermata', 'completata']] }] }, '$inizio', null] } },
      } },
    ]);
    const perId = new Map(stat.map((s) => [String(s._id), s]));
    res.json(pagina(utenti.map((u) => ({
      id: String(u._id), nome: u.nome, email: u.email, telefono: u.telefono ?? null,
      prenotazioni: perId.get(String(u._id))?.n ?? 0, ultimaVisita: perId.get(String(u._id))?.ultima?.toISOString() ?? null,
    })), totale, q));
  });

  r.get('/esporta', async (_req, res) => {
    const b = await creaBackup();
    res.set('Content-Disposition', `attachment; filename="backup-${DateTime.now().toISODate()}.json"`);
    res.json(b);
  });

  // Il limite di 10 MB vale solo qui; il parser globale (100 kb) salta questo percorso.
  r.post('/ripristina', json({ limit: '25mb', inflate: false }), async (req, res) => {
    if (req.get('x-conferma') !== 'RIPRISTINA') {
      throw new HttpError(400, 'Conferma mancante: serve l\'header X-Conferma: RIPRISTINA');
    }
    const riepilogo = await ripristinaBackup(req.body);
    res.json({ ok: true, ...riepilogo });
  });

  return r;
}

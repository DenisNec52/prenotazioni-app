import mongoose, { type ClientSession, type Types } from 'mongoose';
import { DateTime } from 'luxon';
import { Occupazione, Operatore, Prenotazione, Utente, type IImpostazioni, type IPrenotazione } from '../db/modelli.js';
import { STATI_CHE_OCCUPANO, caricaContesto, celleOccupate, conteggiGiorno, disponibilitaDelGiorno, scegliOperatore } from './disponibilita.js';
import { HttpError, isDuplicato } from './http.js';
import { avvisaTitolare } from './notifiche.js';
import { caricaImpostazioni } from './impostazioni.js';

// Prenotazione come oggetto semplice (letta con .lean() o .toObject()), non come documento Mongoose.
export type PrenLean = Omit<IPrenotazione, never>;

export interface PrenotazioneVista {
  id: string; inizio: string; fine: string; stato: string; note: string;
  servizio: { id: string; nome: string };
  operatore: { id: string; nome: string; colore: string };
  prezzoCent: number; durataMinuti: number; annullabile: boolean;
  cliente?: { id: string; nome: string; email: string; telefono: string | null } | null;
  ospite?: { nome: string; telefono: string } | null;
}

/** Il cliente può annullare solo una prenotazione confermata con abbastanza anticipo. */
export function annullabile(p: Pick<IPrenotazione, 'stato' | 'inizio'>, imp: IImpostazioni, adesso: Date) {
  return p.stato === 'confermata' && p.inizio.getTime() - adesso.getTime() > imp.annullabileFinoMinuti * 60_000;
}

/**
 * Trasforma una pagina di prenotazioni nella "vista" dell'API. Colori operatori e dati dei clienti
 * si leggono con UNA query ciascuno ($in), mai una per riga.
 */
export async function viste(docs: PrenLean[], imp: IImpostazioni, adesso: Date, admin: boolean): Promise<PrenotazioneVista[]> {
  const idOperatori = [...new Set(docs.map((d) => String(d.operatore)))];
  const idClienti = admin ? [...new Set(docs.filter((d) => d.cliente).map((d) => String(d.cliente)))] : [];
  const [operatori, clienti] = await Promise.all([
    Operatore.find({ _id: { $in: idOperatori } }, { colore: 1 }).lean(),
    idClienti.length ? Utente.find({ _id: { $in: idClienti } }, { nome: 1, email: 1, telefono: 1 }).lean() : Promise.resolve([]),
  ]);
  const colori = new Map(operatori.map((o) => [String(o._id), o.colore]));
  const mappaClienti = new Map(clienti.map((c) => [String(c._id), c]));

  return docs.map((d) => {
    const v: PrenotazioneVista = {
      id: String(d._id), inizio: d.inizio.toISOString(), fine: d.fine.toISOString(), stato: d.stato, note: d.note,
      servizio: { id: String(d.servizio), nome: d.copia.nomeServizio },
      operatore: { id: String(d.operatore), nome: d.copia.nomeOperatore, colore: colori.get(String(d.operatore)) ?? '#888888' },
      prezzoCent: d.copia.prezzoCent, durataMinuti: d.copia.durataMinuti,
      annullabile: admin ? d.stato === 'confermata' : annullabile(d, imp, adesso),
    };
    if (admin) {
      const c = d.cliente ? mappaClienti.get(String(d.cliente)) : null;
      v.cliente = c ? { id: String(c._id), nome: c.nome, email: c.email, telefono: c.telefono ?? null } : null;
      v.ospite = d.ospite ?? null;
    }
    return v;
  });
}

export interface NuovaPrenotazione {
  servizioId: string;
  /** Servizi aggiunti al principale, nello stesso appuntamento. */
  extraIds?: string[];
  operatoreId?: string;
  inizio: Date;
  note: string;
  cliente: Types.ObjectId | null;
  ospite: { nome: string; telefono: string } | null;
  /** Titolare: ignora anticipo minimo e orizzonte, non i doppioni. */
  daTitolare: boolean;
  adesso: Date;
}

/**
 * Ricontrolla la disponibilità sul server e salva prenotazione + occupazioni nella stessa
 * transazione. L'indice unico (operatore, slot) è la garanzia finale contro i doppioni anche
 * con richieste simultanee: chi perde la corsa riceve 409.
 */
export async function creaPrenotazione(n: NuovaPrenotazione): Promise<PrenLean> {
  const imp = await caricaImpostazioni();
  const giorno = DateTime.fromJSDate(n.inizio, { zone: imp.fusoOrario }).toISODate()!;
  const da = DateTime.fromISO(giorno, { zone: imp.fusoOrario }).startOf('day');
  const ctx = await caricaContesto({
    imp, servizioId: n.servizioId, extraIds: n.extraIds, operatoreId: n.operatoreId, da: da.toJSDate(), a: da.plus({ days: 1 }).toJSDate(), soloAttivi: !n.daTitolare,
  });
  if (!ctx) throw new HttpError(404, 'Servizio non trovato');

  const slot = disponibilitaDelGiorno(ctx, giorno, n.adesso, n.daTitolare).find((s) => s.inizio.getTime() === n.inizio.getTime());
  if (!slot) throw new HttpError(409, 'Questo orario non è disponibile: scegline un altro');

  const liberi = ctx.operatori.filter((o) => slot.operatori.includes(o.id));
  const operatore = scegliOperatore(liberi, conteggiGiorno(ctx, giorno));
  const fine = new Date(n.inizio.getTime() + ctx.servizio.durataMinuti * 60_000);

  try {
    const salvata = await mongoose.connection.transaction(async (session) => {
      // Ricontrollo sugli orari veri, come prima lettura della transazione: vede anche chi ha salvato dopo il
      // controllo qui sopra, qualunque griglia di celle abbia usato (es. la versione precedente durante un deploy).
      const occupato = await Prenotazione.exists({
        operatore: operatore.id, stato: { $in: STATI_CHE_OCCUPANO }, inizio: { $lt: fine }, fine: { $gt: n.inizio },
      }).session(session);
      if (occupato) throw new HttpError(409, 'Orario appena preso da un altro cliente, scegline un altro');
      const [creata] = await Prenotazione.create([{
        cliente: n.cliente, ospite: n.ospite, servizio: n.servizioId, operatore: operatore.id,
        inizio: n.inizio, fine, stato: 'confermata', note: n.note,
        copia: { nomeServizio: ctx.servizio.nome, prezzoCent: ctx.servizio.prezzoCent, durataMinuti: ctx.servizio.durataMinuti, nomeOperatore: operatore.nome },
        extra: ctx.extra.map((e) => ({ servizio: e.id, nomeServizio: e.nome, prezzoCent: e.prezzoCent, durataMinuti: e.durataMinuti })),
      }], { session });
      await Occupazione.insertMany(
        celleOccupate(n.inizio, fine).map((slotCella) => ({ operatore: operatore.id, slot: slotCella, prenotazione: creata!._id })),
        { session },
      );
      return creata!.toObject() as PrenLean;
    });
    // Dopo il salvataggio: le prenotazioni fatte dalla titolare stessa non le notifichiamo a lei.
    if (!n.daTitolare) avvisaTitolare('nuova', salvata);
    return salvata;
  } catch (e) {
    if (isDuplicato(e)) throw new HttpError(409, 'Orario appena preso da un altro cliente, scegline un altro');
    throw e;
  }
}

/** Passa la prenotazione ad "annullata" e libera le occupazioni. Da usare dentro una transazione. */
export async function annullaInTransazione(id: Types.ObjectId | string, da: 'cliente' | 'titolare', session: ClientSession) {
  const r = await Prenotazione.findOneAndUpdate(
    { _id: id, stato: 'confermata' },
    { $set: { stato: 'annullata', annullataIl: new Date(), annullataDa: da } },
    { session, returnDocument: 'after', lean: true },
  );
  if (!r) throw new HttpError(409, 'La prenotazione non è più confermata');
  await Occupazione.deleteMany({ prenotazione: id }, { session });
  return r as PrenLean;
}

/** Ricostruisce tutte le occupazioni dalle prenotazioni (dopo un ripristino). */
export async function ricostruisciOccupazioni(session: ClientSession) {
  await Occupazione.deleteMany({}, { session });
  const cursor = Prenotazione.find({ stato: { $in: ['confermata', 'completata', 'assente'] } }, { operatore: 1, inizio: 1, fine: 1 })
    .session(session).lean().cursor();
  let lotto: { operatore: Types.ObjectId; slot: Date; prenotazione: Types.ObjectId }[] = [];
  const scrivi = async () => { if (lotto.length) await Occupazione.insertMany(lotto, { session }); lotto = []; };
  for await (const p of cursor) {
    for (const slot of celleOccupate(p.inizio, p.fine)) lotto.push({ operatore: p.operatore, slot, prenotazione: p._id });
    if (lotto.length >= 2000) await scrivi();
  }
  await scrivi();
}

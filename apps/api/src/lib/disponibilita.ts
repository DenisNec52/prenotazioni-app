import { DateTime } from 'luxon';
import { Chiusura, Operatore, Prenotazione, Servizio, type IImpostazioni, type IServizio, type Orari, type Stato } from '../db/modelli.js';
import type { ClientSession } from 'mongoose';

// ============================================================================
// Parte PURA: nessun accesso al database, quindi facile da testare.
// ============================================================================

export interface OperatoreDisp { id: string; nome: string; orari: Orari | null }
export interface Intervallo { da: Date; a: Date }
export interface InputDisponibilita {
  /** Giorno richiesto, AAAA-MM-GG nel fuso dell'attività. */
  data: string;
  fuso: string;
  passoMinuti: number;
  durataMinuti: number;
  anticipoMinimoMinuti: number;
  prenotabileFinoGiorni: number;
  adesso: Date;
  orariAttivita: Orari;
  operatori: OperatoreDisp[];
  /** operatore null = chiusura dell'intera attività. */
  chiusure: (Intervallo & { operatore: string | null })[];
  /** Prenotazioni che occupano l'agenda (di qualunque operatore tra quelli in gioco). */
  occupati: (Intervallo & { operatore: string })[];
  /** Per le prenotazioni inserite dal titolare: ignora anticipo minimo e orizzonte massimo. */
  ignoraLimiti?: boolean;
}
export interface SlotDisponibile { inizio: Date; operatori: string[] }

const MIN = 60_000;
const sovrappone = (a0: number, a1: number, b: Intervallo) => b.da.getTime() < a1 && b.a.getTime() > a0;

/**
 * Orari di inizio prenotabili in un giorno. Si ragiona in millisecondi UTC reali: le fasce
 * ("09:00") sono convertite nel fuso dell'attività da luxon, così il giorno del cambio d'ora
 * (23 o 25 ore) dà gli intervalli giusti. La griglia dei passi parte dall'inizio di ogni fascia.
 */
export function calcolaDisponibilita(inp: InputDisponibilita): SlotDisponibile[] {
  const giorno = DateTime.fromISO(inp.data, { zone: inp.fuso });
  if (!giorno.isValid) return [];
  const adesso = DateTime.fromJSDate(inp.adesso, { zone: inp.fuso });

  let minimo = Number.NEGATIVE_INFINITY;
  if (!inp.ignoraLimiti) {
    if (giorno.startOf('day') > adesso.startOf('day').plus({ days: inp.prenotabileFinoGiorni })) return [];
    minimo = inp.adesso.getTime() + inp.anticipoMinimoMinuti * MIN;
  }

  const indice = giorno.weekday - 1; // luxon: 1 = lunedì … 7 = domenica
  const durata = inp.durataMinuti * MIN;
  const passo = inp.passoMinuti * MIN;
  const perOrario = new Map<number, string[]>();

  for (const op of inp.operatori) {
    const fasce = (op.orari ?? inp.orariAttivita)[indice]?.fasce ?? [];
    const blocchi: Intervallo[] = [
      ...inp.chiusure.filter((c) => c.operatore === null || c.operatore === op.id),
      ...inp.occupati.filter((o) => o.operatore === op.id),
    ];
    for (const f of fasce) {
      const inizioFascia = DateTime.fromISO(`${inp.data}T${f.da}`, { zone: inp.fuso }).toMillis();
      const fineFascia = DateTime.fromISO(`${inp.data}T${f.a}`, { zone: inp.fuso }).toMillis();
      for (let t = inizioFascia; t + durata <= fineFascia; t += passo) {
        if (t < minimo) continue;
        if (blocchi.some((b) => sovrappone(t, t + durata, b))) continue;
        const lista = perOrario.get(t) ?? [];
        lista.push(op.id);
        perOrario.set(t, lista);
      }
    }
  }
  return [...perOrario.entries()].sort((x, y) => x[0] - y[0]).map(([t, operatori]) => ({ inizio: new Date(t), operatori }));
}

/** Tra gli operatori liberi sceglie chi ha meno prenotazioni quel giorno; a parità, ordine alfabetico. */
export function scegliOperatore(candidati: OperatoreDisp[], conteggi: Record<string, number>): OperatoreDisp {
  return [...candidati].sort((a, b) =>
    (conteggi[a.id] ?? 0) - (conteggi[b.id] ?? 0) || a.nome.localeCompare(b.nome, 'it') || a.id.localeCompare(b.id))[0]!;
}

/** Minuti di una cella anti-doppione. Fissa: è il passo più piccolo ammesso e divide tutti gli altri. */
export const CELLA_MINUTI = 5;

/**
 * Celle della griglia globale (ogni 5 minuti) che cadono in [inizio, fine): servono all'indice unico
 * anti-doppione. Non dipendono dal passo né dall'ora di apertura: due appuntamenti attaccati non hanno
 * mai celle in comune, due che si sovrappongono per almeno 5 minuti ne hanno sempre almeno una.
 */
export function celleOccupate(inizio: Date, fine: Date): Date[] {
  const p = CELLA_MINUTI * MIN;
  const celle: Date[] = [];
  for (let t = Math.ceil(inizio.getTime() / p) * p; t < fine.getTime(); t += p) celle.push(new Date(t));
  return celle;
}

// ============================================================================
// Wrapper che legge il database (poche query per intervallo, mai una per giorno).
// ============================================================================

export const STATI_CHE_OCCUPANO: Stato[] = ['confermata', 'completata', 'assente'];

export interface Contesto {
  imp: IImpostazioni;
  /** Il servizio principale con i totali (nome «A + B», durata e prezzo sommati) se ci sono servizi aggiunti. */
  servizio: Pick<IServizio, 'nome' | 'durataMinuti' | 'prezzoCent'> & { id: string };
  extra: { id: string; nome: string; durataMinuti: number; prezzoCent: number }[];
  operatori: OperatoreDisp[];
  chiusure: InputDisponibilita['chiusure'];
  occupati: InputDisponibilita['occupati'];
}

/**
 * Carica i dati per [da, a). Restituisce null se il servizio (o uno dei servizi aggiunti) non esiste o non è prenotabile.
 * Con servizi aggiunti restano solo gli operatori che sanno fare tutto, e la durata è la somma.
 */
export async function caricaContesto(p: {
  imp: IImpostazioni; servizioId: string; extraIds?: string[]; operatoreId?: string; da: Date; a: Date; soloAttivi?: boolean; session?: ClientSession;
}): Promise<Contesto | null> {
  const { session } = p;
  const extraIds = p.extraIds ?? [];
  if (extraIds.includes(p.servizioId)) return null;
  const tutti = [p.servizioId, ...extraIds];
  const filtroServ: Record<string, unknown> = { _id: { $in: tutti }, eliminatoIl: null };
  if (p.soloAttivi !== false) filtroServ.attivo = true;
  const trovati = await Servizio.find(filtroServ, { nome: 1, durataMinuti: 1, prezzoCent: 1, operatori: 1 }).session(session ?? null).lean();
  if (trovati.length !== tutti.length) return null;
  const perId = new Map(trovati.map((s) => [String(s._id), s]));
  const servizio = perId.get(p.servizioId)!;
  const aggiunti = extraIds.map((id) => perId.get(id)!);

  // Operatori capaci di fare il principale e tutti gli aggiunti.
  const capaci = servizio.operatori.filter((o) => aggiunti.every((s) => s.operatori.some((x) => String(x) === String(o))));
  const filtroOp: Record<string, unknown> = { _id: { $in: capaci }, eliminatoIl: null, attivo: true };
  if (p.operatoreId) filtroOp._id = { $in: capaci.filter((o) => String(o) === p.operatoreId) };
  const ops = await Operatore.find(filtroOp, { nome: 1, orari: 1 }).session(session ?? null).lean();
  const operatori = ops.map((o) => ({ id: String(o._id), nome: o.nome, orari: o.orari ?? null }));
  const ids = ops.map((o) => o._id);

  const [chiusure, prenotazioni] = await Promise.all([
    Chiusura.find({ da: { $lt: p.a }, a: { $gt: p.da }, $or: [{ operatore: null }, { operatore: { $in: ids } }] }, { da: 1, a: 1, operatore: 1 })
      .session(session ?? null).lean(),
    Prenotazione.find({ operatore: { $in: ids }, stato: { $in: STATI_CHE_OCCUPANO }, inizio: { $lt: p.a }, fine: { $gt: p.da } }, { operatore: 1, inizio: 1, fine: 1 })
      .session(session ?? null).lean(),
  ]);
  return {
    imp: p.imp,
    servizio: {
      id: String(servizio._id),
      nome: [servizio, ...aggiunti].map((s) => s.nome).join(' + '),
      durataMinuti: [servizio, ...aggiunti].reduce((t, s) => t + s.durataMinuti, 0),
      prezzoCent: [servizio, ...aggiunti].reduce((t, s) => t + s.prezzoCent, 0),
    },
    extra: aggiunti.map((s) => ({ id: String(s._id), nome: s.nome, durataMinuti: s.durataMinuti, prezzoCent: s.prezzoCent })),
    operatori,
    chiusure: chiusure.map((c) => ({ da: c.da, a: c.a, operatore: c.operatore ? String(c.operatore) : null })),
    occupati: prenotazioni.map((x) => ({ da: x.inizio, a: x.fine, operatore: String(x.operatore) })),
  };
}

export function disponibilitaDelGiorno(ctx: Contesto, data: string, adesso: Date, ignoraLimiti = false): SlotDisponibile[] {
  return calcolaDisponibilita({
    data, fuso: ctx.imp.fusoOrario, passoMinuti: ctx.imp.passoMinuti, durataMinuti: ctx.servizio.durataMinuti,
    anticipoMinimoMinuti: ctx.imp.anticipoMinimoMinuti, prenotabileFinoGiorni: ctx.imp.prenotabileFinoGiorni,
    adesso, orariAttivita: ctx.imp.orari, operatori: ctx.operatori, chiusure: ctx.chiusure, occupati: ctx.occupati, ignoraLimiti,
  });
}

/** Numero di prenotazioni per operatore nel giorno locale `data` (per il bilanciamento). */
export function conteggiGiorno(ctx: Contesto, data: string): Record<string, number> {
  const inizio = DateTime.fromISO(data, { zone: ctx.imp.fusoOrario }).startOf('day').toMillis();
  const fine = DateTime.fromISO(data, { zone: ctx.imp.fusoOrario }).plus({ days: 1 }).startOf('day').toMillis();
  const out: Record<string, number> = {};
  for (const o of ctx.occupati) {
    const t = o.da.getTime();
    if (t >= inizio && t < fine) out[o.operatore] = (out[o.operatore] ?? 0) + 1;
  }
  return out;
}

import { DateTime } from 'luxon';
import { ConversazioneWhatsapp, Operatore, Prenotazione, Servizio, type IConversazioneWhatsapp } from '../../db/modelli.js';
import { caricaContesto, disponibilitaDelGiorno } from '../disponibilita.js';
import { HttpError } from '../http.js';
import { caricaImpostazioni } from '../impostazioni.js';
import { creaPrenotazione } from '../prenotazioni.js';

/** Dopo 30 minuti di silenzio la conversazione riparte da capo. */
const DURATA_MINUTI = 30;
/** Prenotazioni future al massimo per numero: un numero solo non può riempire l'agenda. */
export const MAX_FUTURE_PER_NUMERO = 3;
// Quanti giorni liberi elencare al massimo: su WhatsApp un elenco lungo non si legge.
const GIORNI_MOSTRATI = 7;

const euro = (cent: number) => (cent / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
const durata = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`);
const elenco = (righe: string[]) => righe.map((r, i) => `${i + 1}. ${r}`).join('\n');
const SUGGERIMENTO = 'Rispondi con il numero. Scrivi ANNULLA per ricominciare.';

/** Numero scelto in un elenco di `n` voci (da 1), oppure null. Accetta anche «2.» o « 2 ». */
function numeroScelto(testo: string, n: number, conZero = false): number | null {
  const m = /^\s*(\d{1,3})\s*[.)]?\s*$/.exec(testo);
  if (!m) return null;
  const x = Number(m[1]);
  return (conZero ? x >= 0 : x >= 1) && x <= n ? x : null;
}

// Salva il passo e sposta la scadenza ad altri 30 minuti da adesso.
async function salva(tel: string, c: Partial<IConversazioneWhatsapp>, adesso: Date) {
  await ConversazioneWhatsapp.updateOne(
    { _id: tel },
    { $set: { ...c, scadeIl: new Date(adesso.getTime() + DURATA_MINUTI * 60_000) } },
    { upsert: true },
  );
}

// Al massimo 30 voci: l'elenco numerato deve restare leggibile sul telefono.
async function servizi() {
  return Servizio.find({ eliminatoIl: null, attivo: true }, { nome: 1, durataMinuti: 1, prezzoCent: 1, operatori: 1 })
    .sort({ ordine: 1, nome: 1 }).limit(30).lean();
}

/** Primo messaggio: saluto e listino numerato. */
async function inizia(tel: string, nome: string, adesso: Date, prefisso = ''): Promise<string> {
  const [imp, lista] = await Promise.all([caricaImpostazioni(), servizi()]);
  if (lista.length === 0) {
    await ConversazioneWhatsapp.deleteOne({ _id: tel });
    return `Ciao ${nome}! Al momento non si può prenotare online.${imp.telefono ? ` Chiamaci al ${imp.telefono}.` : ''}`;
  }
  await salva(tel, { passo: 'servizio', servizio: null, operatore: null, inizio: null, scelte: lista.map((s) => String(s._id)) }, adesso);
  return `${prefisso}Ciao ${nome}! Sono l'assistente di ${imp.nome}. Cosa vuoi prenotare?\n\n`
    + `${elenco(lista.map((s) => `${s.nome} · ${euro(s.prezzoCent)} · ${durata(s.durataMinuti)}`))}\n\n${SUGGERIMENTO}`;
}

/** Giorni (fino a 7) con almeno un orario libero, nell'orizzonte di prenotazione. */
async function mostraGiorni(tel: string, c: Pick<IConversazioneWhatsapp, 'servizio' | 'operatore'>, adesso: Date): Promise<string> {
  const imp = await caricaImpostazioni();
  const oggi = DateTime.fromJSDate(adesso, { zone: imp.fusoOrario }).startOf('day');
  const fine = oggi.plus({ days: imp.prenotabileFinoGiorni + 1 });
  const ctx = await caricaContesto({ imp, servizioId: c.servizio!, operatoreId: c.operatore ?? undefined, da: oggi.toJSDate(), a: fine.toJSDate() });
  if (!ctx) return inizia(tel, 'di nuovo', adesso, 'Quel servizio non è più disponibile. ');
  const giorni: { data: string; liberi: number }[] = [];
  for (let g = oggi; g < fine && giorni.length < GIORNI_MOSTRATI; g = g.plus({ days: 1 })) {
    const liberi = disponibilitaDelGiorno(ctx, g.toISODate()!, adesso).length;
    if (liberi > 0) giorni.push({ data: g.toISODate()!, liberi });
  }
  if (giorni.length === 0) {
    await ConversazioneWhatsapp.deleteOne({ _id: tel });
    return `Non ci sono orari liberi nei prossimi giorni.${imp.telefono ? ` Chiamaci al ${imp.telefono}.` : ''}`;
  }
  await salva(tel, { servizio: c.servizio, operatore: c.operatore, passo: 'giorno', scelte: giorni.map((g) => g.data) }, adesso);
  const nomeGiorno = (d: string) => DateTime.fromISO(d, { zone: imp.fusoOrario }).setLocale('it').toFormat('cccc d LLLL');
  return `Quale giorno?\n\n${elenco(giorni.map((g) => `${nomeGiorno(g.data)} (${g.liberi} ${g.liberi === 1 ? 'orario' : 'orari'})`))}\n\n${SUGGERIMENTO}`;
}

// Orari liberi del giorno scelto; se nel frattempo si è riempito, torna all'elenco dei giorni.
async function mostraOrari(tel: string, c: Pick<IConversazioneWhatsapp, 'servizio' | 'operatore'>, data: string, adesso: Date, prefisso = ''): Promise<string> {
  const imp = await caricaImpostazioni();
  const g = DateTime.fromISO(data, { zone: imp.fusoOrario });
  const ctx = await caricaContesto({ imp, servizioId: c.servizio!, operatoreId: c.operatore ?? undefined, da: g.toJSDate(), a: g.plus({ days: 1 }).toJSDate() });
  const orari = ctx ? disponibilitaDelGiorno(ctx, data, adesso) : [];
  if (orari.length === 0) return mostraGiorni(tel, c, adesso);
  await salva(tel, { servizio: c.servizio, operatore: c.operatore, passo: 'orario', scelte: orari.map((o) => o.inizio.toISOString()) }, adesso);
  const ora = (d: Date) => DateTime.fromJSDate(d, { zone: imp.fusoOrario }).toFormat('HH:mm');
  return `${prefisso}A che ora?\n\n${elenco(orari.map((o) => ora(o.inizio)))}\n\n${SUGGERIMENTO}`;
}

/**
 * Risponde a un messaggio WhatsApp guidando la prenotazione: servizio → con chi → giorno → ora → conferma.
 * `tel`: numero del cliente (solo cifre). Restituisce il testo da rimandare.
 */
export async function rispondi(tel: string, nome: string, testo: string | null, adesso = new Date()): Promise<string> {
  if (testo === null) return 'Per prenotare scrivimi un messaggio di testo (non foto o audio).';
  const t = testo.trim().toLowerCase();
  const c = await ConversazioneWhatsapp.findById(tel).lean();

  if (['annulla', 'stop', 'ricomincia', 'menu', 'menù'].includes(t)) {
    await ConversazioneWhatsapp.deleteOne({ _id: tel });
    return t === 'annulla' || t === 'stop'
      ? 'Va bene, ho annullato. Scrivimi quando vuoi per prenotare.'
      : inizia(tel, nome, adesso);
  }
  if (!c || c.scadeIl < adesso) return inizia(tel, nome, adesso);

  const nonCapito = 'Non ho capito. ';
  switch (c.passo) {
    case 'servizio': {
      const n = numeroScelto(t, c.scelte.length);
      if (!n) return `${nonCapito}${SUGGERIMENTO}`;
      const servizio = await Servizio.findOne({ _id: c.scelte[n - 1], eliminatoIl: null, attivo: true }, { operatori: 1 }).lean();
      if (!servizio) return inizia(tel, nome, adesso, 'Quel servizio non è più disponibile. ');
      const operatori = await Operatore.find({ _id: { $in: servizio.operatori }, eliminatoIl: null, attivo: true }, { nome: 1 }).sort({ nome: 1 }).lean();
      if (operatori.length <= 1) return mostraGiorni(tel, { servizio: String(servizio._id), operatore: operatori[0] ? String(operatori[0]._id) : null }, adesso);
      await salva(tel, { passo: 'operatore', servizio: String(servizio._id), scelte: operatori.map((o) => String(o._id)) }, adesso);
      return `Con chi?\n\n0. Chi è libero (più orari)\n${elenco(operatori.map((o) => o.nome))}\n\n${SUGGERIMENTO}`;
    }
    case 'operatore': {
      const n = numeroScelto(t, c.scelte.length, true);
      if (n === null) return `${nonCapito}${SUGGERIMENTO}`;
      return mostraGiorni(tel, { servizio: c.servizio, operatore: n === 0 ? null : c.scelte[n - 1]! }, adesso);
    }
    case 'giorno': {
      const n = numeroScelto(t, c.scelte.length);
      if (!n) return `${nonCapito}${SUGGERIMENTO}`;
      return mostraOrari(tel, c, c.scelte[n - 1]!, adesso);
    }
    case 'orario': {
      const n = numeroScelto(t, c.scelte.length);
      if (!n) return `${nonCapito}${SUGGERIMENTO}`;
      const inizio = new Date(c.scelte[n - 1]!);
      const [imp, servizio, operatore] = await Promise.all([
        caricaImpostazioni(),
        Servizio.findById(c.servizio, { nome: 1, prezzoCent: 1 }).lean(),
        c.operatore ? Operatore.findById(c.operatore, { nome: 1 }).lean() : null,
      ]);
      if (!servizio) return inizia(tel, nome, adesso, 'Quel servizio non è più disponibile. ');
      await salva(tel, { passo: 'conferma', inizio, scelte: [] }, adesso);
      const quando = DateTime.fromJSDate(inizio, { zone: imp.fusoOrario }).setLocale('it').toFormat("cccc d LLLL 'alle' HH:mm");
      return `Riepilogo:\n${servizio.nome} · ${euro(servizio.prezzoCent)}\n${operatore ? `Con ${operatore.nome}` : 'Con chi è libero'}\n${quando}\n\nScrivi SI per confermare, oppure ANNULLA.`;
    }
    case 'conferma': {
      if (!['si', 'sì', 'ok', 'conferma', 'confermo'].includes(t)) return 'Scrivi SI per confermare, oppure ANNULLA.';
      const futuri = await Prenotazione.countDocuments({ 'ospite.telefono': `+${tel}`, stato: 'confermata', inizio: { $gt: adesso } });
      if (futuri >= MAX_FUTURE_PER_NUMERO) {
        await ConversazioneWhatsapp.deleteOne({ _id: tel });
        return `Hai già ${futuri} appuntamenti in programma: per prenotarne altri chiamaci, per favore.`;
      }
      try {
        const p = await creaPrenotazione({
          servizioId: c.servizio!, operatoreId: c.operatore ?? undefined, inizio: c.inizio!, note: 'Prenotata su WhatsApp',
          cliente: null, ospite: { nome, telefono: `+${tel}` }, daTitolare: false, adesso,
        });
        await ConversazioneWhatsapp.deleteOne({ _id: tel });
        const imp = await caricaImpostazioni();
        const quando = DateTime.fromJSDate(p.inizio, { zone: imp.fusoOrario }).setLocale('it').toFormat("cccc d LLLL 'alle' HH:mm");
        return `Fatto! Ti aspettiamo ${quando} per ${p.copia.nomeServizio} con ${p.copia.nomeOperatore}.`
          + `${imp.indirizzo ? `\n${imp.indirizzo}` : ''}${imp.telefono ? `\nPer spostare o annullare chiama il ${imp.telefono}.` : ''}`;
      } catch (e) {
        if (e instanceof HttpError && e.status === 409) {
          const data = DateTime.fromJSDate(c.inizio!, { zone: (await caricaImpostazioni()).fusoOrario }).toISODate()!;
          return mostraOrari(tel, c, data, adesso, 'Quell\'orario è stato appena preso. ');
        }
        throw e;
      }
    }
  }
}

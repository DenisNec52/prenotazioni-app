import { DateTime } from 'luxon';
import type { Types } from 'mongoose';
import { WebPushError, generateVAPIDKeys, sendNotification, type PushSubscription } from 'web-push';
import { ChiaviPush, IscrizionePush, Utente } from '../db/modelli.js';
import { env } from '../env.js';
import { caricaImpostazioni } from './impostazioni.js';
import type { PrenLean } from './prenotazioni.js';

/**
 * Notifiche sul telefono della titolare (Web Push). Su iPhone arrivano solo se il sito è
 * installato nella schermata Home (iOS 16.4 o successivo). Il contenuto è cifrato dal server
 * fino al telefono: il servizio push di Apple/Google non lo può leggere.
 */

// Solo i servizi push veri: niente indirizzi arbitrari a cui il server farebbe richieste.
const HOST_PUSH = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /\.notify\.windows\.com$/];
// Controlla che l'indirizzo sia un endpoint push valido (es. Google, Apple, Windows).
export function endpointValido(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && HOST_PUSH.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

// Copia in memoria delle chiavi, per non rileggerle dal DB a ogni avviso (a non rigenerarle ci pensa il DB).
let cache: { publicKey: string; privateKey: string } | null = null;
/** Chiavi VAPID: dalle variabili d'ambiente se ci sono, altrimenti generate una volta e salvate nel DB. */
export async function chiaviVapid() {
  if (cache) return cache;
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) return (cache = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY });
  const nuove = generateVAPIDKeys();
  // $setOnInsert: se due richieste arrivano insieme, vince la prima e tutte usano le stesse chiavi.
  const doc = await ChiaviPush.findOneAndUpdate(
    { _id: 'vapid' }, { $setOnInsert: { pubblica: nuove.publicKey, privata: nuove.privateKey } },
    { upsert: true, returnDocument: 'after', lean: true },
  );
  return (cache = { publicKey: doc!.pubblica, privateKey: doc!.privata });
}

// Chi firma le notifiche: Apple rifiuta "localhost", serve un indirizzo https o mailto.
const soggetto = () => env.ALLOWED_ORIGINS.find((o) => o.startsWith('https://')) ?? 'mailto:avvisi@example.com';

// Definisce il tipo di funzione usata per inviare notifiche (solo per test).
type Invio = (sub: PushSubscription, payload: string) => Promise<unknown>;
let invioPerTest: Invio | null = null;
/** Solo per i test: sostituisce l'invio vero. */
export const impostaInvioPerTest = (f: Invio | null) => { invioPerTest = f; };

// Struttura di un avviso: titolo, testo e link per l'utente.
export interface Avviso { titolo: string; testo: string; url: string }

/** Manda l'avviso a tutti i dispositivi iscritti degli utenti indicati. Toglie le iscrizioni scadute. Restituisce quante sono partite. */
export async function inviaA(utenti: (string | Types.ObjectId)[], avviso: Avviso): Promise<number> {
  const iscrizioni = await IscrizionePush.find({ utente: { $in: utenti } }, { endpoint: 1, p256dh: 1, auth: 1 }).lean();
  if (!iscrizioni.length) return 0;
  const k = await chiaviVapid();
  const payload = JSON.stringify(avviso);
  const esiti = await Promise.all(iscrizioni.map(async (i) => {
    const sub = { endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } };
    try {
      if (invioPerTest) await invioPerTest(sub, payload);
      else await sendNotification(sub, payload, {
        vapidDetails: { subject: soggetto(), publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 24 * 3600, urgency: 'high', timeout: 10_000,
      });
      return true;
    } catch (e) {
      // 404/410: il telefono ha tolto il permesso o l'app è stata disinstallata.
      if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) await IscrizionePush.deleteOne({ _id: i._id });
      else console.error('[notifiche] invio non riuscito', e instanceof WebPushError ? e.statusCode : (e as Error)?.message);
      return false;
    }
  }));
  return esiti.filter(Boolean).length;
}

/**
 * Avvisa la titolare di una prenotazione nuova o annullata da una cliente.
 * Non blocca mai la risposta e non fa fallire nulla: se l'avviso non parte, la prenotazione resta valida.
 */
export function avvisaTitolare(evento: 'nuova' | 'annullata', p: PrenLean): void {
  void (async () => {
    const titolari = await Utente.find({ ruolo: 'titolare', eliminatoIl: null }, { _id: 1 }).lean();
    if (!titolari.length) return;
    const [imp, cliente] = await Promise.all([
      caricaImpostazioni(),
      p.cliente ? Utente.findById(p.cliente, { nome: 1 }).lean() : null,
    ]);
    const quando = DateTime.fromJSDate(p.inizio, { zone: imp.fusoOrario }).setLocale('it');
    const chi = p.ospite?.nome ?? cliente?.nome ?? 'Cliente';
    await inviaA(titolari.map((t) => t._id), {
      titolo: evento === 'nuova' ? 'Nuova prenotazione' : 'Prenotazione annullata',
      testo: `${chi} · ${p.copia.nomeServizio} · ${quando.toFormat("ccc d LLL 'alle' HH:mm")}`,
      url: `/gestione/agenda?giorno=${quando.toISODate()}`,
    });
  })().catch((e) => console.error('[notifiche] errore', (e as Error)?.message));
}

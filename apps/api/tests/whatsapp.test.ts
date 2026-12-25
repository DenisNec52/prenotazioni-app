import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ConversazioneWhatsapp, MessaggioWhatsapp, Prenotazione } from '../src/db/modelli.js';
import { MAX_FUTURE_PER_NUMERO } from '../src/lib/whatsapp/conversazione.js';
import { avvia, chiudi, pulisci, request, scenario } from './aiuti.js';

const SEGRETO = 'segreto-app-di-prova-123';
const VERIFICA = 'token-verifica-di-prova';
const TEL = '393331234567';

let inviati: { a: string; testo: string }[] = [];
const app = createApp({}, {
  whatsapp: { appSecret: SEGRETO, verifyToken: VERIFICA, invia: async (a, testo) => { inviati.push({ a, testo }); } },
});

beforeAll(avvia);
afterAll(chiudi);
beforeEach(async () => {
  await pulisci();
  await ConversazioneWhatsapp.deleteMany({});
  await MessaggioWhatsapp.deleteMany({});
  inviati = [];
});

let n = 0;
function corpo(testo: string, id = `wamid.${++n}`) {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ id: '1', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp',
      contacts: [{ wa_id: TEL, profile: { name: 'Mario Rossi' } }],
      messages: [{ id, from: TEL, timestamp: '1', type: 'text', text: { body: testo } }],
    } }] }],
  });
}
const firma = (b: string, s = SEGRETO) => `sha256=${createHmac('sha256', s).update(b).digest('hex')}`;

/** Manda un messaggio firmato e restituisce la risposta dell'assistente. */
async function scrivi(testo: string) {
  const b = corpo(testo);
  const r = await request(app).post('/api/whatsapp/webhook').set('Content-Type', 'application/json').set('X-Hub-Signature-256', firma(b)).send(b);
  expect(r.status).toBe(200);
  return inviati.at(-1)?.testo ?? '';
}

/** Arriva fino al riepilogo: servizio 1, chi è libero, primo giorno, primo orario. */
async function finoAlRiepilogo() {
  expect(await scrivi('ciao')).toContain('Taglio');
  expect(await scrivi('1')).toContain('Con chi?');
  expect(await scrivi('0')).toContain('Quale giorno?');
  expect(await scrivi('1')).toContain('A che ora?');
  expect(await scrivi('1')).toContain('Riepilogo');
}

describe('whatsapp spento', () => {
  it('senza configurazione le rotte non esistono', async () => {
    const spento = createApp();
    expect((await request(spento).get('/api/whatsapp/webhook')).status).toBe(404);
    expect((await request(spento).post('/api/whatsapp/webhook').send({})).status).toBe(404);
  });
});

describe('webhook', () => {
  it('verifica: rimanda la challenge solo col token giusto', async () => {
    const ok = await request(app).get('/api/whatsapp/webhook').query({ 'hub.mode': 'subscribe', 'hub.verify_token': VERIFICA, 'hub.challenge': '12345' });
    expect(ok.status).toBe(200);
    expect(ok.text).toBe('12345');
    const no = await request(app).get('/api/whatsapp/webhook').query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'sbagliato', 'hub.challenge': '12345' });
    expect(no.status).toBe(403);
  });

  it('rifiuta messaggi senza firma o con firma sbagliata', async () => {
    await scenario();
    const b = corpo('ciao');
    expect((await request(app).post('/api/whatsapp/webhook').set('Content-Type', 'application/json').send(b)).status).toBe(401);
    const r = await request(app).post('/api/whatsapp/webhook').set('Content-Type', 'application/json').set('X-Hub-Signature-256', firma(b, 'altro-segreto-xxxxx')).send(b);
    expect(r.status).toBe(401);
    expect(inviati).toHaveLength(0);
  });

  it('un messaggio rimandato da Meta viene gestito una volta sola', async () => {
    await scenario();
    const b = corpo('ciao', 'wamid.doppio');
    for (let i = 0; i < 2; i++) {
      await request(app).post('/api/whatsapp/webhook').set('Content-Type', 'application/json').set('X-Hub-Signature-256', firma(b)).send(b);
    }
    expect(inviati).toHaveLength(1);
  });
});

describe('conversazione', () => {
  it('prenota dall\'inizio alla fine e la prenotazione compare nel sito', async () => {
    await scenario();
    await finoAlRiepilogo();
    expect(await scrivi('SI')).toContain('Fatto!');
    const p = await Prenotazione.findOne({ 'ospite.telefono': `+${TEL}` }).lean();
    expect(p?.stato).toBe('confermata');
    expect(p?.ospite?.nome).toBe('Mario Rossi');
    expect(p?.note).toBe('Prenotata su WhatsApp');
    expect(await ConversazioneWhatsapp.countDocuments()).toBe(0);
  });

  it('ANNULLA ferma tutto e non crea niente', async () => {
    await scenario();
    await finoAlRiepilogo();
    expect(await scrivi('annulla')).toContain('annullato');
    expect(await Prenotazione.countDocuments()).toBe(0);
  });

  it('risposte non valide: chiede di nuovo', async () => {
    await scenario();
    await scrivi('ciao');
    expect(await scrivi('99')).toContain('Non ho capito');
    expect(await scrivi('boh')).toContain('Non ho capito');
  });

  it(`al massimo ${MAX_FUTURE_PER_NUMERO} prenotazioni future per numero`, async () => {
    await scenario();
    for (let i = 0; i < MAX_FUTURE_PER_NUMERO; i++) {
      await finoAlRiepilogo();
      expect(await scrivi('si')).toContain('Fatto!');
    }
    await finoAlRiepilogo();
    expect(await scrivi('si')).toContain('chiamaci');
    expect(await Prenotazione.countDocuments()).toBe(MAX_FUTURE_PER_NUMERO);
  });
});

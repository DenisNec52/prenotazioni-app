import { randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { IscrizionePush } from '../src/db/modelli.js';
import { impostaInvioPerTest } from '../src/lib/notifiche.js';
import { PASSWORD, accedi, alle, avvia, chiudi, creaUtente, giornoTra, pulisci, request, scenario } from './aiuti.js';

const app = createApp();
beforeAll(avvia);
afterAll(chiudi);
beforeEach(pulisci);
afterEach(() => impostaInvioPerTest(null));

const b64 = (n: number) => randomBytes(n).toString('base64url');
const iscrizione = (endpoint = `https://web.push.apple.com/${b64(20)}`) => ({ endpoint, keys: { p256dh: b64(65), auth: b64(16) } });
/** Raccoglie gli avvisi «inviati» al posto del servizio push vero. */
function postino() {
  const arrivati: { endpoint: string; avviso: { titolo: string; testo: string; url: string } }[] = [];
  impostaInvioPerTest(async (sub, payload) => { arrivati.push({ endpoint: sub.endpoint, avviso: JSON.parse(payload) }); });
  return arrivati;
}

describe('notifiche alla titolare', () => {
  it('iscrizione: solo la titolare, solo servizi push veri', async () => {
    await creaUtente('t@example.com', 'titolare');
    await creaUtente('c@example.com');
    const t = await accedi(app, 't@example.com');
    const c = await accedi(app, 'c@example.com');
    expect((await c.post('/api/admin/notifiche/iscrizione').send(iscrizione())).status).toBe(403);
    expect((await t.get('/api/admin/notifiche/chiave')).body.chiave).toMatch(/^[A-Za-z0-9_-]{87}$/);
    expect((await t.post('/api/admin/notifiche/iscrizione').send(iscrizione('https://sito-malevolo.example/x'))).status).toBe(400);
    expect((await t.post('/api/admin/notifiche/iscrizione').send(iscrizione('http://web.push.apple.com/x'))).status).toBe(400);
    expect((await t.post('/api/admin/notifiche/iscrizione').send(iscrizione())).status).toBe(204);
    expect(await IscrizionePush.countDocuments()).toBe(1);
  });

  it('la chiave pubblica resta la stessa tra una richiesta e l\'altra', async () => {
    await creaUtente('t@example.com', 'titolare');
    const t = await accedi(app, 't@example.com');
    const [a, b] = await Promise.all([t.get('/api/admin/notifiche/chiave'), t.get('/api/admin/notifiche/chiave')]);
    expect(a.body.chiave).toBe(b.body.chiave);
  });

  it('una cliente prenota e poi annulla: la titolare riceve due avvisi; quando prenota lei, nessuno', async () => {
    const { taglio, anna } = await scenario();
    await creaUtente('t@example.com', 'titolare');
    await creaUtente('c@example.com', 'cliente', 'Giulia Rossi');
    const t = await accedi(app, 't@example.com');
    await t.post('/api/admin/notifiche/iscrizione').send(iscrizione());
    const arrivati = postino();
    const c = await accedi(app, 'c@example.com');
    const data = giornoTra(5);
    const p = await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, '10:00') });
    expect(p.status).toBe(201);
    await vi.waitFor(() => expect(arrivati).toHaveLength(1));
    expect(arrivati[0]!.avviso).toMatchObject({ titolo: 'Nuova prenotazione', url: `/gestione/agenda?giorno=${data}` });
    expect(arrivati[0]!.avviso.testo).toMatch(/^Giulia Rossi · Taglio · .+ alle 10:00$/);
    expect((await c.post(`/api/mie/prenotazioni/${p.body.id}/annulla`)).status).toBe(200);
    await vi.waitFor(() => expect(arrivati).toHaveLength(2));
    expect(arrivati[1]!.avviso.titolo).toBe('Prenotazione annullata');
    // La titolare che prenota per un'ospite non riceve avvisi di se stessa.
    await t.post('/api/admin/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, '11:00'), ospite: { nome: 'Ospite', telefono: '' } });
    await new Promise((r) => setTimeout(r, 200));
    expect(arrivati).toHaveLength(2);
  });

  it('una cliente elimina l\'account: un avviso per ogni prenotazione futura annullata, senza i suoi dati', async () => {
    const { taglio, anna } = await scenario();
    await creaUtente('t@example.com', 'titolare');
    await creaUtente('c@example.com', 'cliente', 'Giulia Rossi');
    const t = await accedi(app, 't@example.com');
    await t.post('/api/admin/notifiche/iscrizione').send(iscrizione());
    const c = await accedi(app, 'c@example.com');
    const giorni = [giornoTra(5), giornoTra(6), giornoTra(7)];
    const ids: string[] = [];
    for (const g of giorni) {
      ids.push((await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(g, '10:00'), note: 'Citofono Rossi' })).body.id);
    }
    await c.post(`/api/mie/prenotazioni/${ids[2]}/annulla`); // già annullata prima: niente secondo avviso
    await new Promise((r) => setTimeout(r, 200));
    const arrivati = postino();
    expect((await c.delete('/api/mie/account').send({ password: 'sbagliata' })).status).toBe(403);
    expect((await c.delete('/api/mie/account').send({ password: PASSWORD })).status).toBe(204);
    await vi.waitFor(() => expect(arrivati).toHaveLength(2));
    await new Promise((r) => setTimeout(r, 200));
    expect(arrivati).toHaveLength(2);
    expect(arrivati.map((a) => a.avviso.url).sort()).toEqual(giorni.slice(0, 2).map((g) => `/gestione/agenda?giorno=${g}`));
    for (const { avviso } of arrivati) {
      expect(avviso.titolo).toBe('Prenotazione annullata');
      expect(avviso.testo).toMatch(/^Account eliminato · Taglio · .+ alle 10:00$/);
      expect(JSON.stringify(avviso)).not.toMatch(/Giulia|Rossi|c@example/);
    }
  });

  it('se il telefono ha tolto il permesso (410) l\'iscrizione si cancella; la prenotazione resta valida', async () => {
    const { taglio, anna } = await scenario();
    await creaUtente('t@example.com', 'titolare');
    await creaUtente('c@example.com');
    const t = await accedi(app, 't@example.com');
    await t.post('/api/admin/notifiche/iscrizione').send(iscrizione());
    const { WebPushError } = await import('web-push');
    impostaInvioPerTest(async () => { throw Object.assign(Object.create(WebPushError.prototype), { statusCode: 410 }); });
    const c = await accedi(app, 'c@example.com');
    const p = await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giornoTra(5), '10:00') });
    expect(p.status).toBe(201);
    await vi.waitFor(async () => expect(await IscrizionePush.countDocuments()).toBe(0));
  });

  it('prova e disattiva', async () => {
    await creaUtente('t@example.com', 'titolare');
    const t = await accedi(app, 't@example.com');
    expect((await t.post('/api/admin/notifiche/prova')).status).toBe(409);
    const sub = iscrizione();
    await t.post('/api/admin/notifiche/iscrizione').send(sub);
    const arrivati = postino();
    expect((await t.post('/api/admin/notifiche/prova')).body).toEqual({ inviate: 1 });
    expect(arrivati[0]!.avviso.titolo).toBe('Notifiche attive');
    expect((await t.delete('/api/admin/notifiche/iscrizione').send({ endpoint: sub.endpoint })).status).toBe(204);
    expect(await IscrizionePush.countDocuments()).toBe(0);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { FotoLavoro, MAX_FOTO } from '../src/db/modelli.js';
import { creaBackup, ripristinaBackup } from '../src/lib/backup.js';
import { accedi, avvia, chiudi, creaUtente, pulisci, scenario } from './aiuti.js';

const app = createApp({ admin: 1000 });
beforeAll(avvia);
afterAll(chiudi);
beforeEach(pulisci);

/** Un finto JPEG: bastano i primi byte giusti. */
const jpeg = (n = 200) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n, 7)]);

async function titolare() {
  await scenario();
  await creaUtente('chiara@prova.it', 'titolare', 'Chiara');
  return accedi(app, 'chiara@prova.it');
}
const carica = (t: Awaited<ReturnType<typeof titolare>>, alt = 'Lavoro di prova', dati = jpeg()) =>
  t.post(`/api/admin/lavori?alt=${encodeURIComponent(alt)}`).set('Content-Type', 'image/jpeg').send(dati);

describe('Galleria dei lavori', () => {
  it('senza foto l\'elenco pubblico è vuoto', async () => {
    const r = await request(app).get('/api/pubblico/lavori');
    expect(r.status).toBe(200);
    expect(r.body).toEqual([]);
  });

  it('il titolare carica una foto: compare nell\'elenco e si scarica con il tipo giusto', async () => {
    const t = await titolare();
    const c = await carica(t);
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ id: expect.any(String), alt: 'Lavoro di prova', src: expect.stringMatching(/^\/api\/pubblico\/lavori\/[a-f0-9]{24}\?v=\d+$/) });
    const elenco = await request(app).get('/api/pubblico/lavori');
    expect(elenco.body).toHaveLength(1);
    const img = await request(app).get(c.body.src);
    expect(img.status).toBe(200);
    expect(img.headers['content-type']).toBe('image/jpeg');
    expect(img.headers['cache-control']).toContain('immutable');
    expect(Buffer.compare(img.body, jpeg())).toBe(0);
  });

  it('solo il titolare: senza accesso 401, cliente 403', async () => {
    await scenario();
    expect((await request(app).post('/api/admin/lavori').set('Content-Type', 'image/jpeg').send(jpeg())).status).toBe(401);
    await creaUtente('cli@prova.it');
    const cli = await accedi(app, 'cli@prova.it');
    expect((await cli.post('/api/admin/lavori').set('Content-Type', 'image/jpeg').send(jpeg())).status).toBe(403);
  });

  it('rifiuta un file che non è un\'immagine, anche se dichiara di esserlo, e uno troppo grande', async () => {
    const t = await titolare();
    const finto = await t.post('/api/admin/lavori').set('Content-Type', 'image/jpeg').send(Buffer.from('<script>alert(1)</script>'));
    expect(finto.status).toBe(400);
    const json = await t.post('/api/admin/lavori').send({ a: 1 });
    expect(json.status).toBe(400);
    const grande = await carica(t, 'x', jpeg(600 * 1024));
    expect(grande.status).toBe(413);
    expect(await FotoLavoro.countDocuments()).toBe(0);
  });

  it(`al massimo ${MAX_FOTO} foto`, async () => {
    const t = await titolare();
    for (let i = 0; i < MAX_FOTO; i++) expect((await carica(t, `foto ${i}`)).status).toBe(201);
    expect((await carica(t)).status).toBe(409);
  });

  it('cambia descrizione e ordine; l\'ordine deve contenere tutte le foto', async () => {
    const t = await titolare();
    const a = (await carica(t, 'A')).body.id;
    const b = (await carica(t, 'B')).body.id;
    expect((await t.patch(`/api/admin/lavori/${a}`).send({ alt: 'A nuova' })).body.alt).toBe('A nuova');
    expect((await t.put('/api/admin/lavori/ordine').send({ ids: [b] })).status).toBe(400);
    expect((await t.put('/api/admin/lavori/ordine').send({ ids: [b, b] })).status).toBe(400);
    const r = await t.put('/api/admin/lavori/ordine').send({ ids: [b, a] });
    expect(r.status).toBe(200);
    expect(r.body.map((f: { alt: string }) => f.alt)).toEqual(['B', 'A nuova']);
  });

  it('togliere una foto è un\'eliminazione morbida: sparisce dal sito ma resta nel DB', async () => {
    const t = await titolare();
    const c = (await carica(t)).body;
    expect((await t.delete(`/api/admin/lavori/${c.id}`)).status).toBe(204);
    expect((await request(app).get('/api/pubblico/lavori')).body).toEqual([]);
    expect((await request(app).get(c.src)).status).toBe(404);
    expect(await FotoLavoro.countDocuments({ eliminatoIl: { $ne: null } })).toBe(1);
  });

  it('le foto entrano nel backup e tornano col ripristino', async () => {
    const t = await titolare();
    await carica(t, 'Da salvare');
    const b = await creaBackup();
    expect(b.lavori).toHaveLength(1);
    await FotoLavoro.deleteMany({});
    const r = await ripristinaBackup(b);
    expect(r.lavori).toBe(1);
    const f = await FotoLavoro.findOne().lean();
    expect(f?.alt).toBe('Da salvare');
    const img = await request(app).get(`/api/pubblico/lavori/${String(f!._id)}`);
    expect(Buffer.compare(img.body, jpeg())).toBe(0);
  });
});

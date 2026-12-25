import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { Chiusura, Operatore, Servizio } from '../src/db/modelli.js';
import { alle, avvia, chiudi, giornoTra, pulisci, scenario } from './aiuti.js';

const app = createApp();
beforeAll(avvia);
afterAll(chiudi);
beforeEach(pulisci);

describe('API pubblica', () => {
  it('attività: dati e orari, senza campi interni', async () => {
    await scenario();
    const r = await request(app).get('/api/pubblico/attivita');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ nome: 'Salone Test', passoMinuti: 15, annullabileFinoMinuti: 1440, prenotabileFinoGiorni: 60 });
    expect(r.body.orari).toHaveLength(7);
    expect(r.body.anticipoMinimoMinuti).toBeUndefined();
  });

  it('servizi: solo attivi e non eliminati, con operatori, per ordine', async () => {
    const { anna, bruno } = await scenario();
    await Servizio.create({ nome: 'Disattivato', durataMinuti: 30, prezzoCent: 1000, operatori: [anna._id], attivo: false });
    await Servizio.create({ nome: 'Eliminato', durataMinuti: 30, prezzoCent: 1000, operatori: [anna._id], eliminatoIl: new Date() });
    await Servizio.create({ nome: 'Barba', durataMinuti: 30, prezzoCent: 1500, operatori: [bruno._id], ordine: 0 });
    const r = await request(app).get('/api/pubblico/servizi');
    expect(r.status).toBe(200);
    expect(r.body.map((s: { nome: string }) => s.nome)).toEqual(['Barba', 'Taglio']);
    expect(r.body[1].operatori.map((o: { nome: string }) => o.nome)).toEqual(['Anna', 'Bruno']);
    expect(r.body[1].operatori[0]).toEqual({ id: expect.any(String), nome: 'Anna', colore: '#e11d48' });
  });

  it('un operatore eliminato o disattivato sparisce dal servizio', async () => {
    const { anna, taglio } = await scenario();
    await Operatore.updateOne({ _id: anna._id }, { eliminatoIl: new Date() });
    const r = await request(app).get('/api/pubblico/servizi');
    expect(r.body[0].operatori.map((o: { nome: string }) => o.nome)).toEqual(['Bruno']);
    const d = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&data=${giornoTra(5)}`);
    expect(d.body.orari.every((o: { operatori: string[] }) => o.operatori.length === 1)).toBe(true);
  });

  it('disponibilità: orari ogni 15 minuti, ultimo alle 17:30', async () => {
    const { taglio, anna, bruno } = await scenario();
    const data = giornoTra(5);
    const r = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&data=${data}`);
    expect(r.status).toBe(200);
    expect(r.body.data).toBe(data);
    expect(r.body.orari[0]).toEqual({ inizio: alle(data, '09:00'), operatori: [String(anna._id), String(bruno._id)] });
    expect(r.body.orari.at(-1).inizio).toBe(alle(data, '17:30'));
    expect(r.body.orari).toHaveLength(35); // 09:00..17:30 ogni 15 minuti
  });

  it('disponibilità filtrata per operatore e chiusura', async () => {
    const { taglio, anna } = await scenario();
    const data = giornoTra(5);
    await Chiusura.create({ da: new Date(alle(data, '09:00')), a: new Date(alle(data, '12:00')), operatore: anna._id, motivo: 'Visita' });
    const r = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&data=${data}&operatore=${anna._id}`);
    expect(r.body.orari[0].inizio).toBe(alle(data, '12:00')); // Anna riprende a mezzogiorno
    const tutti = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&data=${data}`);
    expect(tutti.body.orari[0].inizio).toBe(alle(data, '09:00')); // Bruno c'è
  });

  it('disponibilità: anticipo minimo e orizzonte sul server', async () => {
    const { taglio } = await scenario();
    const lontano = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&data=${giornoTra(90)}`);
    expect(lontano.body.orari).toEqual([]);
    const ieri = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&data=${giornoTra(-1)}`);
    expect(ieri.body.orari).toEqual([]);
  });

  it('giorni del mese: conteggio liberi, 0 per i giorni passati', async () => {
    const { taglio } = await scenario();
    const data = giornoTra(10);
    const mese = data.slice(0, 7);
    const r = await request(app).get(`/api/pubblico/giorni?servizio=${taglio._id}&mese=${mese}`);
    expect(r.status).toBe(200);
    const giorno = r.body.giorni.find((g: { data: string }) => g.data === data);
    expect(giorno.liberi).toBe(35);
    expect(r.body.giorni.length).toBeGreaterThanOrEqual(28);
    const passato = await request(app).get(`/api/pubblico/giorni?servizio=${taglio._id}&mese=2020-01`);
    expect(passato.body.giorni.every((g: { liberi: number }) => g.liberi === 0)).toBe(true);
  });

  it('input sbagliati: 400; servizio inesistente: 404', async () => {
    const { taglio } = await scenario();
    expect((await request(app).get('/api/pubblico/disponibilita?servizio=abc&data=2026-01-01')).status).toBe(400);
    expect((await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&data=31-12-2026`)).status).toBe(400);
    expect((await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&data=2026-02-30`)).status).toBe(400);
    expect((await request(app).get(`/api/pubblico/giorni?servizio=${taglio._id}&mese=2026-13`)).status).toBe(400);
    const r = await request(app).get('/api/pubblico/disponibilita?servizio=000000000000000000000000&data=2026-01-01');
    expect(r.status).toBe(404);
    expect((await request(app).get(`/api/pubblico/disponibilita?servizio[$ne]=x&data=2026-01-01`)).status).toBe(400);
  });
});

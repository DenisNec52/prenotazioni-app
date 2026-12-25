import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Occupazione, Prenotazione, Servizio } from '../src/db/modelli.js';
import { creaBackup, ripristinaBackup } from '../src/lib/backup.js';
import { accedi, alle, avvia, chiudi, creaUtente, giornoTra, pulisci, request, scenario } from './aiuti.js';

const app = createApp();
beforeAll(avvia);
afterAll(chiudi);
beforeEach(pulisci);

/** Scenario base più «Piega» (45 min, 15 €, Anna e Bruno) e «Colore» (60 min, solo Anna). */
async function conExtra() {
  const s = await scenario();
  const piega = await Servizio.create({ nome: 'Piega', durataMinuti: 45, prezzoCent: 1500, operatori: [s.anna._id, s.bruno._id], ordine: 2 });
  const colore = await Servizio.create({ nome: 'Colore', durataMinuti: 60, prezzoCent: 4000, operatori: [s.anna._id], ordine: 3 });
  await creaUtente('c@example.com');
  return { ...s, piega, colore, c: await accedi(app, 'c@example.com') };
}

describe('servizi aggiunti nella stessa prenotazione', () => {
  it('prenota taglio + piega: durata e prezzo sommati, nome unito, occupazioni per tutta la durata', async () => {
    const { taglio, piega, anna, c } = await conExtra();
    const data = giornoTra(5);
    const r = await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), extra: [String(piega._id)], operatore: String(anna._id), inizio: alle(data, '10:00') });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ servizio: { nome: 'Taglio + Piega' }, durataMinuti: 75, prezzoCent: 4000, fine: alle(data, '11:15') });
    expect(await Occupazione.countDocuments({ prenotazione: r.body.id })).toBe(15); // 10:00 … 11:10, ogni 5 minuti
    const p = await Prenotazione.findById(r.body.id).lean();
    expect(p?.extra).toEqual([{ servizio: piega._id, nomeServizio: 'Piega', prezzoCent: 1500, durataMinuti: 45 }]);
  });

  it('disponibilità: con un servizio aggiunto l\'ultimo orario arriva prima e restano solo gli operatori capaci', async () => {
    const { taglio, colore, anna } = await conExtra();
    const data = giornoTra(5);
    const r = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&extra=${colore._id}&data=${data}`);
    expect(r.status).toBe(200);
    expect(r.body.orari.at(-1).inizio).toBe(alle(data, '16:30')); // 90 minuti entro le 18:00
    expect(r.body.orari.every((o: { operatori: string[] }) => o.operatori.length === 1 && o.operatori[0] === String(anna._id))).toBe(true);
    const g = await request(app).get(`/api/pubblico/giorni?servizio=${taglio._id}&extra=${colore._id}&mese=${data.slice(0, 7)}`);
    expect(g.status).toBe(200);
  });

  it('rifiuta un servizio aggiunto con chi non sa farlo, doppioni e servizi inesistenti', async () => {
    const { taglio, colore, piega, bruno, c } = await conExtra();
    const data = giornoTra(5);
    const conBruno = await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), extra: [String(colore._id)], operatore: String(bruno._id), inizio: alle(data, '10:00') });
    expect(conBruno.status).toBe(409);
    const doppio = await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), extra: [String(piega._id), String(piega._id)], inizio: alle(data, '10:00') });
    expect(doppio.status).toBe(400);
    const stesso = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&extra=${taglio._id}&data=${data}`);
    expect(stesso.status).toBe(404);
    const inesistente = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&extra=${'a'.repeat(24)}&data=${data}`);
    expect(inesistente.status).toBe(404);
    const troppi = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&extra=${Array.from({ length: 5 }, (_, i) => String(i).repeat(24)).join(',')}&data=${data}`);
    expect(troppi.status).toBe(400);
  });

  it('un servizio aggiunto che si sovrappone a un\'altra prenotazione non è prenotabile', async () => {
    const { taglio, piega, anna, c } = await conExtra();
    const data = giornoTra(5);
    expect((await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, '11:00') })).status).toBe(201);
    // 10:00 + 75 minuti finisce alle 11:15: tocca la prenotazione delle 11:00.
    const r = await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), extra: [String(piega._id)], operatore: String(anna._id), inizio: alle(data, '10:00') });
    expect(r.status).toBe(409);
  });

  it('i servizi aggiunti restano nel backup', async () => {
    const { taglio, piega, c } = await conExtra();
    await creaUtente('titolare@example.com', 'titolare'); // il ripristino vuole un titolare
    await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), extra: [String(piega._id)], inizio: alle(giornoTra(5), '10:00') });
    const b = await creaBackup();
    await ripristinaBackup(b);
    const p = await Prenotazione.findOne().lean();
    expect(p?.extra[0]?.nomeServizio).toBe('Piega');
    expect(await Occupazione.countDocuments()).toBe(15);
  });

  it('il titolare inserisce per telefono taglio + colore con Anna', async () => {
    const { taglio, colore, anna } = await conExtra();
    await creaUtente('titolare@example.com', 'titolare');
    const t = await accedi(app, 'titolare@example.com');
    const r = await t.post('/api/admin/prenotazioni').send({
      servizio: String(taglio._id), extra: [String(colore._id)], operatore: String(anna._id),
      inizio: alle(giornoTra(3), '15:00'), ospite: { nome: 'Lucia', telefono: '333 1234567' },
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ servizio: { nome: 'Taglio + Colore' }, durataMinuti: 90, prezzoCent: 6500 });
  });
});

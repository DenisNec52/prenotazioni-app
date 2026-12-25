import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { Impostazioni, Occupazione, Prenotazione } from '../src/db/modelli.js';
import { accedi, alle, avvia, chiudi, creaUtente, giornoTra, pulisci, scenario } from './aiuti.js';

const app = createApp();
beforeAll(avvia);
afterAll(chiudi);
beforeEach(async () => {
  await pulisci();
  await creaUtente('titolare@example.com', 'titolare');
  await creaUtente('cliente@example.com');
});
afterEach(() => { vi.restoreAllMocks(); });

const giorno = giornoTra(5);

describe('orari di apertura fuori dalla griglia del passo', () => {
  // Apertura alle 09:10 con passo 15: gli orari sono 09:10, 09:25, 09:40…
  async function apertoAlle(da: string) {
    const s = await scenario();
    await Impostazioni.updateOne({ _id: 'attivita' }, { $set: { orari: Array.from({ length: 7 }, () => ({ fasce: [{ da, a: '18:00' }] })) } });
    const c = await accedi(app, 'cliente@example.com');
    const prenota = (ora: string) => c.post('/api/mie/prenotazioni')
      .send({ servizio: String(s.taglio._id), operatore: String(s.anna._id), inizio: alle(giorno, ora) });
    return { ...s, c, prenota };
  }

  it.each([['09:10', '09:40', '10:10'], ['09:07', '09:37', '10:07']])('apertura %s: due appuntamenti uno dopo l\'altro non si danno fastidio', async (prima, seconda, terza) => {
    const { prenota } = await apertoAlle(prima);
    expect((await prenota(prima)).status).toBe(201);
    expect((await prenota(terza)).status).toBe(201);
    expect((await prenota(seconda)).status).toBe(201); // in mezzo, attaccato a tutti e due
  });

  it('richieste contemporanee sovrapposte: ne passa una sola', async () => {
    const { prenota } = await apertoAlle('09:10');
    const stati = (await Promise.all(['09:10', '09:25', '09:10', '09:25'].map(prenota))).map((r) => r.status);
    expect(stati.filter((s) => s === 201)).toHaveLength(1);
    expect(stati.filter((s) => s === 409)).toHaveLength(3);
  });
});

describe('cambio del passo', () => {
  it('con appuntamenti attaccati alle 10:15 e alle 10:45 si può passare a 30 minuti, e restano occupati', async () => {
    const { taglio, anna } = await scenario();
    const t = await accedi(app, 'titolare@example.com');
    const nuova = (ora: string) => t.post('/api/admin/prenotazioni')
      .send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giorno, ora), ospite: { nome: 'Ospite' } });
    expect((await nuova('10:15')).status).toBe(201);
    expect((await nuova('10:45')).status).toBe(201);
    const imp = (await t.get('/api/admin/impostazioni')).body;
    expect((await t.put('/api/admin/impostazioni').send({ ...imp, passoMinuti: 30 })).status).toBe(200);
    for (const ora of ['10:00', '10:30', '11:00']) expect((await nuova(ora)).status).toBe(409);
    expect((await nuova('11:30')).status).toBe(201);
  });
});

describe('cambio di stato mentre il cliente annulla', () => {
  it('una prenotazione annullata nel frattempo non torna attiva', async () => {
    const { taglio, anna } = await scenario();
    const c = await accedi(app, 'cliente@example.com');
    const t = await accedi(app, 'titolare@example.com');
    const corpo = { servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giorno, '10:00') };
    const { id } = (await c.post('/api/mie/prenotazioni').send(corpo)).body as { id: string };
    // Il cliente annulla subito dopo che il server ha letto la prenotazione per il titolare.
    const leggi = Prenotazione.findById.bind(Prenotazione);
    vi.spyOn(Prenotazione, 'findById').mockImplementationOnce(((x: string) => ({
      lean: async () => {
        const p = await leggi(x).lean();
        expect((await c.post(`/api/mie/prenotazioni/${id}/annulla`)).status).toBe(200);
        return p;
      },
    })) as unknown as typeof Prenotazione.findById);
    expect((await t.patch(`/api/admin/prenotazioni/${id}`).send({ stato: 'completata' })).status).toBe(409);
    expect((await Prenotazione.findById(id).lean())?.stato).toBe('annullata');
    expect(await Occupazione.countDocuments({})).toBe(0);
  });
});

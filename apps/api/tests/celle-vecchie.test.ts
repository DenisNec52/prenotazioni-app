import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { Impostazioni, Occupazione, Prenotazione, Servizio } from '../src/db/modelli.js';
import { celleOccupate } from '../src/lib/disponibilita.js';
import { accedi, alle, avvia, chiudi, creaUtente, giornoTra, pulisci, scenario } from './aiuti.js';

/**
 * Convivenza con le occupazioni scritte dalla versione precedente: una cella ogni `passo` minuti, partendo
 * dal multiplo del passo prima dell'inizio (09:00–09:30 con passo 15 → solo 09:00 e 09:15).
 */
const MIN = 60_000;
function celleVecchie(inizio: Date, fine: Date, passo: number): Date[] {
  const p = passo * MIN;
  const celle: Date[] = [];
  for (let t = Math.floor(inizio.getTime() / p) * p; t < fine.getTime(); t += p) celle.push(new Date(t));
  return celle;
}

const app = createApp();
const giorno = giornoTra(5);
beforeAll(avvia);
afterAll(chiudi);
beforeEach(async () => {
  await pulisci();
  await creaUtente('titolare@example.com', 'titolare');
  await creaUtente('uno@example.com');
  await creaUtente('due@example.com');
});
afterEach(() => { vi.restoreAllMocks(); });

/** Servizio breve da 10 minuti con Anna, e la scrittura «alla vecchia maniera» di una prenotazione da 30. */
async function prepara(passoMinuti: number) {
  const { anna, taglio } = await scenario();
  await Impostazioni.updateOne({ _id: 'attivita' }, { $set: { passoMinuti } });
  const breve = await Servizio.create({ nome: 'Ritocco', durataMinuti: 10, prezzoCent: 500, operatori: [anna._id], ordine: 2 });
  const scriviVecchia = async (ora: string, passo = 15) => {
    const inizio = new Date(alle(giorno, ora));
    const fine = new Date(inizio.getTime() + 30 * MIN);
    const p = await Prenotazione.create({
      ospite: { nome: 'Già in agenda', telefono: '' }, servizio: taglio._id, operatore: anna._id, inizio, fine, stato: 'confermata',
      copia: { nomeServizio: 'Taglio', prezzoCent: 2500, durataMinuti: 30, nomeOperatore: 'Anna' },
    });
    await Occupazione.insertMany(celleVecchie(inizio, fine, passo).map((slot) => ({ operatore: anna._id, slot, prenotazione: p._id })));
  };
  const corpo = (ora: string, servizio = breve._id) => ({ servizio: String(servizio), operatore: String(anna._id), inizio: alle(giorno, ora) });
  const attive = () => Prenotazione.countDocuments({ stato: 'confermata' });
  return { anna, taglio, scriviVecchia, corpo, attive };
}

describe('prenotazioni già salvate con le celle vecchie', () => {
  it('una richiesta sovrapposta e non allineata è rifiutata, del cliente e del titolare', async () => {
    const { scriviVecchia, corpo, attive } = await prepara(5);
    await scriviVecchia('09:00');
    const c = await accedi(app, 'uno@example.com');
    const t = await accedi(app, 'titolare@example.com');
    for (const ora of ['09:05', '09:20', '09:25']) {
      expect((await c.post('/api/mie/prenotazioni').send(corpo(ora))).status).toBe(409);
      expect((await t.post('/api/admin/prenotazioni').send({ ...corpo(ora), ospite: { nome: 'Nuovo' } })).status).toBe(409);
    }
    expect(await attive()).toBe(1);
    expect((await c.post('/api/mie/prenotazioni').send(corpo('09:30'))).status).toBe(201); // appena dopo è libero
  });

  it('due richieste contemporanee sopra una prenotazione vecchia: rifiutate tutte e due', async () => {
    const { scriviVecchia, corpo, attive } = await prepara(5);
    await scriviVecchia('09:00');
    const [a, b] = [await accedi(app, 'uno@example.com'), await accedi(app, 'due@example.com')];
    const r = await Promise.all([a.post('/api/mie/prenotazioni').send(corpo('09:05')), b.post('/api/mie/prenotazioni').send(corpo('09:05'))]);
    expect(r.map((x) => x.status)).toEqual([409, 409]);
    expect(await attive()).toBe(1);
  });

  it('dopo il cambio del passo da 15 a 5 la prenotazione vecchia resta protetta', async () => {
    const { scriviVecchia, corpo, attive } = await prepara(15);
    await Servizio.updateOne({ nome: 'Ritocco' }, { $set: { durataMinuti: 15 } });
    await scriviVecchia('09:00');
    const t = await accedi(app, 'titolare@example.com');
    const imp = (await t.get('/api/admin/impostazioni')).body;
    expect((await t.put('/api/admin/impostazioni').send({ ...imp, passoMinuti: 5 })).status).toBe(200);
    for (const ora of ['09:05', '09:10', '09:20']) {
      expect((await t.post('/api/admin/prenotazioni').send({ ...corpo(ora), ospite: { nome: 'Nuovo' } })).status).toBe(409);
    }
    expect(await attive()).toBe(1);
  });
});

describe('versione vecchia e nuova attive insieme (durante un deploy)', () => {
  /** La versione vecchia salva una prenotazione dopo il nostro controllo di disponibilità e prima della nostra transazione. */
  function nelFrattempo(scrivi: () => Promise<void>) {
    const vera = mongoose.connection.transaction.bind(mongoose.connection);
    vi.spyOn(mongoose.connection, 'transaction').mockImplementationOnce((async (...a: Parameters<typeof vera>) => {
      await scrivi();
      return vera(...a);
    }) as typeof mongoose.connection.transaction);
  }

  it.each(['09:05', '09:20'])('la vecchia scrive 09:00–09:30 a celle da 15 mentre la nuova prenota alle %s: vince una sola', async (ora) => {
    const { scriviVecchia, corpo, attive } = await prepara(5);
    const c = await accedi(app, 'uno@example.com');
    nelFrattempo(() => scriviVecchia('09:00'));
    expect((await c.post('/api/mie/prenotazioni').send(corpo(ora))).status).toBe(409);
    expect(await attive()).toBe(1);
  });

  it('stesso passo: ogni sovrapposizione possibile ha una cella in comune, qualunque versione scriva per prima', () => {
    const base = Date.parse('2026-06-15T07:00:00Z');
    for (const passo of [5, 10, 15, 20, 30, 60]) {
      for (let apertura = 0; apertura < 60; apertura++) { // minuto di apertura: 09:00, 09:01…
        for (const [n, m] of [[1, 1], [1, 3], [3, 1], [2, 2]] as const) { // durate in passi: vecchia, nuova
          for (let scarto = -m + 1; scarto < n; scarto++) {
            const vecchia = base + apertura * MIN;
            const nuova = vecchia + scarto * passo * MIN;
            const v = celleVecchie(new Date(vecchia), new Date(vecchia + n * passo * MIN), passo).map(Number);
            const u = celleOccupate(new Date(nuova), new Date(nuova + m * passo * MIN)).map(Number);
            if (!v.some((x) => u.includes(x))) throw new Error(`nessuna cella in comune: passo ${passo}, apertura :${apertura}, durate ${n}/${m}, scarto ${scarto}`);
          }
        }
      }
    }
  });
});

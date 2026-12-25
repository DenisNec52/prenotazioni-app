import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Occupazione, Prenotazione, Utente } from '../src/db/modelli.js';
import { PASSWORD, accedi, alle, avvia, chiudi, creaUtente, giornoTra, pulisci, request, scenario } from './aiuti.js';

const app = createApp();
beforeAll(avvia);
afterAll(chiudi);
beforeEach(pulisci);

describe('prenotazione cliente', () => {
  it('crea una prenotazione: 201, vista senza dati admin, occupazioni scritte', async () => {
    const { taglio, anna } = await scenario();
    await creaUtente('c@example.com');
    const c = await accedi(app, 'c@example.com');
    const data = giornoTra(5);
    const r = await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, '10:00'), note: 'Ciao' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      inizio: alle(data, '10:00'), fine: alle(data, '10:30'), stato: 'confermata', note: 'Ciao', prezzoCent: 2500, durataMinuti: 30, annullabile: true,
      servizio: { nome: 'Taglio' }, operatore: { id: String(anna._id), nome: 'Anna', colore: '#e11d48' },
    });
    expect(r.body.cliente).toBeUndefined();
    expect(r.body.ospite).toBeUndefined();
    expect(await Occupazione.countDocuments({ prenotazione: r.body.id })).toBe(6); // 10:00 … 10:25, ogni 5 minuti
    // L'orario non è più offerto ad Anna, ma resta a Bruno.
    const d = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&data=${data}`);
    const slot = d.body.orari.find((o: { inizio: string }) => o.inizio === alle(data, '10:00'));
    expect(slot.operatori).not.toContain(String(anna._id));
    expect(slot.operatori).toHaveLength(1);
  });

  it('serve l\'accesso', async () => {
    const { taglio } = await scenario();
    const r = await request(app).post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), inizio: alle(giornoTra(5), '10:00') });
    expect(r.status).toBe(401);
    expect((await request(app).get('/api/mie/prenotazioni')).status).toBe(401);
    expect((await request(app).get('/api/mie/esporta')).status).toBe(401);
  });

  it('senza operatore: assegna chi ha meno prenotazioni quel giorno, a parità Anna', async () => {
    const { taglio } = await scenario();
    await creaUtente('c@example.com');
    const c = await accedi(app, 'c@example.com');
    const data = giornoTra(5);
    const prenota = (ora: string) => c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), inizio: alle(data, ora) });
    expect((await prenota('10:00')).body.operatore.nome).toBe('Anna'); // 0-0, alfabetico
    expect((await prenota('11:00')).body.operatore.nome).toBe('Bruno'); // Anna ne ha 1
    expect((await prenota('12:00')).body.operatore.nome).toBe('Anna'); // 1-1
  });

  it('5 richieste identiche in parallelo: una sola 201, le altre 409', async () => {
    const { taglio, anna } = await scenario();
    await creaUtente('c@example.com');
    const c = await accedi(app, 'c@example.com');
    const corpo = { servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giornoTra(5), '10:00') };
    const risposte = await Promise.all(Array.from({ length: 5 }, () => c.post('/api/mie/prenotazioni').send(corpo)));
    expect(risposte.filter((r) => r.status === 201)).toHaveLength(1);
    expect(risposte.filter((r) => r.status === 409)).toHaveLength(4);
    expect(await Prenotazione.countDocuments({})).toBe(1);
    expect(await Occupazione.countDocuments({})).toBe(6);
  });

  it('due clienti diversi in parallelo sullo stesso orario e operatore: uno solo vince', async () => {
    const { taglio, anna } = await scenario();
    await creaUtente('uno@example.com');
    await creaUtente('due@example.com');
    const [a, b] = await Promise.all([accedi(app, 'uno@example.com'), accedi(app, 'due@example.com')]);
    const corpo = { servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giornoTra(6), '15:00') };
    const r = await Promise.all([a.post('/api/mie/prenotazioni').send(corpo), b.post('/api/mie/prenotazioni').send(corpo), a.post('/api/mie/prenotazioni').send(corpo), b.post('/api/mie/prenotazioni').send(corpo)]);
    expect(r.filter((x) => x.status === 201)).toHaveLength(1);
    expect(r.filter((x) => x.status === 409).every((x) => x.body.errore.length > 0)).toBe(true);
  });

  it('senza operatore e in parallelo: le prenotazioni si distribuiscono, mai due sullo stesso operatore', async () => {
    const { taglio } = await scenario();
    await creaUtente('c@example.com');
    const c = await accedi(app, 'c@example.com');
    const corpo = { servizio: String(taglio._id), inizio: alle(giornoTra(5), '10:00') };
    const r = await Promise.all(Array.from({ length: 6 }, () => c.post('/api/mie/prenotazioni').send(corpo)));
    expect(r.filter((x) => x.status === 201).length).toBeLessThanOrEqual(2); // due operatori
    expect(r.filter((x) => x.status === 201).length).toBeGreaterThanOrEqual(1);
    expect(await Prenotazione.countDocuments({})).toBe(r.filter((x) => x.status === 201).length);
  });

  it('rifiuta orari non disponibili: fuori orario, troppo vicini, non sulla griglia, giorno lontano', async () => {
    const { taglio } = await scenario();
    await creaUtente('c@example.com');
    const c = await accedi(app, 'c@example.com');
    const prova = (inizio: string) => c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), inizio });
    expect((await prova(alle(giornoTra(5), '08:00'))).status).toBe(409); // prima dell'apertura
    expect((await prova(alle(giornoTra(5), '17:45'))).status).toBe(409); // finirebbe dopo la chiusura
    expect((await prova(alle(giornoTra(5), '10:07'))).status).toBe(409); // non sulla griglia
    expect((await prova(new Date(Date.now() + 30 * 60_000).toISOString())).status).toBe(409); // anticipo minimo
    expect((await prova(alle(giornoTra(90), '10:00'))).status).toBe(409); // oltre 60 giorni
    expect(await Prenotazione.countDocuments({})).toBe(0);
  });

  it('validazione: 400 per id, data e note non validi', async () => {
    const { taglio } = await scenario();
    await creaUtente('c@example.com');
    const c = await accedi(app, 'c@example.com');
    const inizio = alle(giornoTra(5), '10:00');
    expect((await c.post('/api/mie/prenotazioni').send({ servizio: 'x', inizio })).status).toBe(400);
    expect((await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), inizio: 'domani' })).status).toBe(400);
    expect((await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), inizio, note: 'x'.repeat(501) })).status).toBe(400);
    expect((await c.post('/api/mie/prenotazioni').send({ servizio: { $ne: null }, inizio })).status).toBe(400);
    const r = await c.post('/api/mie/prenotazioni').send({ servizio: '000000000000000000000000', inizio });
    expect(r.status).toBe(404);
  });

  it('un servizio disattivato non si prenota', async () => {
    const { taglio } = await scenario();
    await taglio.updateOne({ attivo: false });
    await creaUtente('c@example.com');
    const c = await accedi(app, 'c@example.com');
    const r = await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), inizio: alle(giornoTra(5), '10:00') });
    expect(r.status).toBe(404);
  });

  it('rate limit prenotazioni: per utente', async () => {
    const { taglio } = await scenario();
    const limitata = createApp({ prenotazioniOra: 2 });
    await creaUtente('c@example.com');
    const c = await accedi(limitata, 'c@example.com');
    const prenota = (ora: string) => c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), inizio: alle(giornoTra(5), ora) });
    expect((await prenota('09:00')).status).toBe(201);
    expect((await prenota('10:00')).status).toBe(201);
    expect((await prenota('11:00')).status).toBe(429);
  });
});

describe('lista e permessi del cliente', () => {
  it('ogni cliente vede solo le proprie; paginazione e future/passate', async () => {
    const { taglio, anna } = await scenario();
    const a = await creaUtente('a@example.com');
    await creaUtente('b@example.com');
    const ca = await accedi(app, 'a@example.com');
    const cb = await accedi(app, 'b@example.com');
    const data = giornoTra(5);
    for (const ora of ['09:00', '10:00', '11:00']) await ca.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, ora) });
    await cb.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, '12:00') });
    // Una prenotazione passata, inserita direttamente.
    await Prenotazione.create({
      cliente: a._id, servizio: taglio._id, operatore: anna._id, inizio: new Date('2025-01-10T09:00:00Z'), fine: new Date('2025-01-10T09:30:00Z'),
      stato: 'completata', copia: { nomeServizio: 'Taglio', prezzoCent: 2500, durataMinuti: 30, nomeOperatore: 'Anna' },
    });

    const p1 = await ca.get('/api/mie/prenotazioni?quando=future&perPagina=2&pagina=1');
    expect(p1.status).toBe(200);
    expect(p1.body).toMatchObject({ totale: 3, pagina: 1, perPagina: 2 });
    expect(p1.body.elementi).toHaveLength(2);
    expect(p1.body.elementi[0].inizio < p1.body.elementi[1].inizio).toBe(true);
    const p2 = await ca.get('/api/mie/prenotazioni?quando=future&perPagina=2&pagina=2');
    expect(p2.body.elementi).toHaveLength(1);
    const passate = await ca.get('/api/mie/prenotazioni?quando=passate');
    expect(passate.body.totale).toBe(1);
    expect(passate.body.elementi[0].stato).toBe('completata');
    const dib = await cb.get('/api/mie/prenotazioni');
    expect(dib.body.totale).toBe(1);
    expect(dib.body.elementi[0].inizio).toBe(alle(data, '12:00'));
  });

  it('paginazione: parametri fuori range → 400', async () => {
    await creaUtente('a@example.com');
    const c = await accedi(app, 'a@example.com');
    for (const q of ['perPagina=0', 'perPagina=101', 'pagina=0', 'pagina=abc', 'quando=mai']) {
      expect((await c.get(`/api/mie/prenotazioni?${q}`)).status, q).toBe(400);
    }
  });

  it('non si annulla la prenotazione di un altro (404), anche con id valido', async () => {
    const { taglio, anna } = await scenario();
    await creaUtente('a@example.com');
    await creaUtente('b@example.com');
    const ca = await accedi(app, 'a@example.com');
    const cb = await accedi(app, 'b@example.com');
    const r = await ca.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giornoTra(5), '10:00') });
    const tentativo = await cb.post(`/api/mie/prenotazioni/${r.body.id}/annulla`);
    expect(tentativo.status).toBe(404);
    expect((await Prenotazione.findById(r.body.id))!.stato).toBe('confermata');
    expect((await cb.post('/api/mie/prenotazioni/non-valido/annulla')).status).toBe(400);
  });
});

describe('annullamento', () => {
  it('annulla, libera l\'orario e rimuove le occupazioni', async () => {
    const { taglio, anna } = await scenario();
    await creaUtente('a@example.com');
    const c = await accedi(app, 'a@example.com');
    const data = giornoTra(5);
    const corpo = { servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, '10:00') };
    const r = await c.post('/api/mie/prenotazioni').send(corpo);
    const a = await c.post(`/api/mie/prenotazioni/${r.body.id}/annulla`);
    expect(a.status).toBe(200);
    expect(a.body.stato).toBe('annullata');
    const dopo = await Prenotazione.findById(r.body.id).lean();
    expect(dopo).toMatchObject({ stato: 'annullata', annullataDa: 'cliente' });
    expect(dopo!.annullataIl).toBeInstanceOf(Date);
    expect(await Occupazione.countDocuments({})).toBe(0);
    // Lo stesso orario si può prenotare di nuovo.
    expect((await c.post('/api/mie/prenotazioni').send(corpo)).status).toBe(201);
    // Annullare due volte: 409.
    expect((await c.post(`/api/mie/prenotazioni/${r.body.id}/annulla`)).status).toBe(409);
  });

  it('troppo tardi (entro annullabileFinoMinuti): 409 con messaggio, prenotazione intatta', async () => {
    const { taglio, anna } = await scenario();
    const u = await creaUtente('a@example.com');
    const c = await accedi(app, 'a@example.com');
    const inizio = new Date(Date.now() + 3 * 3600_000); // tra 3 ore, il limite è 24
    const p = await Prenotazione.create({
      cliente: u._id, servizio: taglio._id, operatore: anna._id, inizio, fine: new Date(inizio.getTime() + 1800_000),
      copia: { nomeServizio: 'Taglio', prezzoCent: 2500, durataMinuti: 30, nomeOperatore: 'Anna' },
    });
    const r = await c.post(`/api/mie/prenotazioni/${p._id}/annulla`);
    expect(r.status).toBe(409);
    expect(r.body.errore).toBe('Troppo tardi per annullare online: chiama l\'attività');
    expect((await Prenotazione.findById(p._id))!.stato).toBe('confermata');
    // La vista dice che non è annullabile.
    const l = await c.get('/api/mie/prenotazioni');
    expect(l.body.elementi[0].annullabile).toBe(false);
  });
});

describe('dati personali', () => {
  it('esporta: profilo e prenotazioni, senza hash né dati altrui', async () => {
    const { taglio, anna } = await scenario();
    await creaUtente('a@example.com');
    await creaUtente('b@example.com');
    const ca = await accedi(app, 'a@example.com');
    const cb = await accedi(app, 'b@example.com');
    await ca.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giornoTra(5), '10:00') });
    await cb.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giornoTra(5), '11:00') });
    const r = await ca.get('/api/mie/esporta');
    expect(r.status).toBe(200);
    expect(r.headers['content-disposition']).toMatch(/attachment/);
    expect(r.body.profilo.email).toBe('a@example.com');
    expect(r.body.prenotazioni).toHaveLength(1);
    expect(JSON.stringify(r.body)).not.toMatch(/argon2|passwordHash|b@example/);
  });

  it('elimina account: password errata 403; poi soft delete, prenotazioni future annullate, cookie cancellato', async () => {
    const { taglio, anna } = await scenario();
    const u = await creaUtente('a@example.com');
    const c = await accedi(app, 'a@example.com');
    const r = await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giornoTra(5), '10:00') });
    expect((await c.delete('/api/mie/account').send({ password: 'sbagliata123' })).status).toBe(403);
    expect((await c.delete('/api/mie/account').send({})).status).toBe(400);
    const del = await c.delete('/api/mie/account').send({ password: PASSWORD });
    expect(del.status).toBe(204);
    expect(String(del.headers['set-cookie'])).toMatch(/sessione=;/);
    const dopo = await Utente.findById(u._id).lean();
    expect(dopo!.eliminatoIl).toBeInstanceOf(Date); // soft delete: il record resta
    expect(await Prenotazione.countDocuments({ _id: r.body.id, stato: 'annullata', annullataDa: 'cliente' })).toBe(1);
    expect(await Occupazione.countDocuments({})).toBe(0);
    // Non può più accedere, e la stessa email si può riusare.
    expect((await request(app).post('/api/auth/accedi').send({ email: 'a@example.com', password: PASSWORD })).status).toBe(401);
    expect((await request(app).post('/api/auth/registrati').send({ email: 'a@example.com', password: PASSWORD, nome: 'Di nuovo' })).status).toBe(201);
  });
});

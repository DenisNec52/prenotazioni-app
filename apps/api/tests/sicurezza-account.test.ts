import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { Prenotazione, Utente } from '../src/db/modelli.js';
import { PASSWORD, accedi, alle, avvia, chiudi, creaUtente, giornoTra, pulisci, scenario } from './aiuti.js';

const app = createApp({ accesso: 1000 });
beforeAll(avvia);
afterAll(chiudi);
beforeEach(pulisci);

describe('sicurezza degli account', () => {
  it('registrazione: rifiuta password famose e uguali all\'email', async () => {
    const reg = (password: string) => request(app).post('/api/auth/registrati').send({ email: 'giulia@example.com', password, nome: 'Giulia' });
    expect((await reg('password123')).body.campi.password).toMatch(/facile/);
    expect((await reg('aaaaaaaaaa')).body.campi.password).toMatch(/facile/);
    expect((await reg('giulia@example.com')).body.campi.password).toMatch(/email/);
    expect((await reg('Rose-di-luna-27')).status).toBe(201);
  });

  it('cambio password: serve quella attuale, la nuova funziona e gli altri dispositivi escono', async () => {
    await creaUtente('c@example.com');
    const telefono = await accedi(app, 'c@example.com');
    const pc = await accedi(app, 'c@example.com');
    expect((await pc.post('/api/mie/password').send({ attuale: 'sbagliata', nuova: 'Nuova-password-77' })).status).toBe(403);
    expect((await pc.post('/api/mie/password').send({ attuale: PASSWORD, nuova: 'password1' })).status).toBe(400);
    expect((await pc.post('/api/mie/password').send({ attuale: PASSWORD, nuova: 'Nuova-password-77' })).status).toBe(204);
    expect((await pc.get('/api/auth/io')).status).toBe(200); // chi l'ha cambiata resta dentro
    expect((await telefono.get('/api/auth/io')).status).toBe(401); // l'altro dispositivo no
    expect((await request(app).post('/api/auth/accedi').send({ email: 'c@example.com', password: PASSWORD })).status).toBe(401);
    expect((await request(app).post('/api/auth/accedi').send({ email: 'c@example.com', password: 'Nuova-password-77' })).status).toBe(200);
  });

  it('esci da tutti i dispositivi', async () => {
    await creaUtente('c@example.com');
    const a = await accedi(app, 'c@example.com');
    const b = await accedi(app, 'c@example.com');
    expect((await a.post('/api/mie/esci-ovunque')).status).toBe(204);
    expect((await a.get('/api/auth/io')).status).toBe(401);
    expect((await b.get('/api/auth/io')).status).toBe(401);
    expect((await accedi(app, 'c@example.com').then((c) => c.get('/api/auth/io'))).status).toBe(200); // rientrare si può
  });

  it('limite per account: dopo troppi tentativi sbagliati sulla stessa email si blocca, anche da indirizzi diversi', async () => {
    const app2 = createApp({ accesso: 1000, account: 3 });
    await creaUtente('c@example.com');
    const prova = (ip: string, password = 'sbagliata-x') =>
      request(app2).post('/api/auth/accedi').set('X-Forwarded-For', `${ip}, 104.23.122.84, 10.195.187.199`).send({ email: 'c@example.com', password });
    for (const ip of ['1.1.1.1', '2.2.2.2', '3.3.3.3']) expect((await prova(ip)).status).toBe(401);
    expect((await prova('4.4.4.4', PASSWORD)).status).toBe(429); // bloccato anche con la password giusta, per 15 minuti
    // Un'altra email non è toccata.
    await creaUtente('altra@example.com');
    expect((await request(app2).post('/api/auth/accedi').send({ email: 'altra@example.com', password: PASSWORD })).status).toBe(200);
  });

  it('elimina account: cancella davvero nome, email e telefono; le prenotazioni passate restano senza dati', async () => {
    const { taglio } = await scenario();
    const u = await creaUtente('c@example.com', 'cliente', 'Giulia Rossi');
    await Utente.updateOne({ _id: u._id }, { telefono: '333 1234567' });
    await Prenotazione.create({
      cliente: u._id, servizio: taglio._id, operatore: taglio.operatori[0], inizio: new Date(alle(giornoTra(-10), '10:00')),
      fine: new Date(alle(giornoTra(-10), '10:30')), stato: 'completata', note: 'Sono Giulia, chiamami al 333 1234567', copia: { nomeServizio: 'Taglio', prezzoCent: 2500, durataMinuti: 30, nomeOperatore: 'Anna' },
    });
    const c = await accedi(app, 'c@example.com');
    expect((await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), inizio: alle(giornoTra(5), '10:00'), note: 'Citofono Rossi' })).status).toBe(201);
    expect((await c.delete('/api/mie/account').send({ password: PASSWORD })).status).toBe(204);
    const dopo = await Utente.findById(u._id).lean();
    expect(dopo).toMatchObject({ nome: 'Account eliminato', telefono: null });
    expect(dopo?.email).not.toContain('c@example.com');
    expect(dopo?.eliminatoIl).toBeInstanceOf(Date);
    const rimaste = await Prenotazione.find({ cliente: u._id }).sort({ inizio: 1 }).lean();
    expect(rimaste.map((p) => [p.stato, p.note])).toEqual([['completata', ''], ['annullata', '']]); // le note possono contenere dati personali
    // La stessa email può registrarsi di nuovo.
    expect((await request(app).post('/api/auth/registrati').send({ email: 'c@example.com', password: 'Rose-di-luna-27', nome: 'Giulia' })).status).toBe(201);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { Utente } from '../src/db/modelli.js';
import { PASSWORD, accedi, avvia, chiudi, creaUtente, pulisci } from './aiuti.js';

const app = createApp();
beforeAll(avvia);
afterAll(chiudi);
beforeEach(pulisci);

describe('accesso', () => {
  it('salute', async () => {
    const r = await request(app).get('/api/salute');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
  });

  it('registrazione: 201, utente pubblico (senza hash) e cookie httpOnly', async () => {
    const r = await request(app).post('/api/auth/registrati').send({ email: 'Mario@Example.com ', password: PASSWORD, nome: 'Mario', telefono: '333 1234567' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ email: 'mario@example.com', nome: 'Mario', telefono: '333 1234567', ruolo: 'cliente' });
    expect(r.body.passwordHash).toBeUndefined();
    const cookie = String(r.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const u = await Utente.findOne({ email: 'mario@example.com' }).lean();
    expect(u?.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('non si può diventare titolare registrandosi', async () => {
    const r = await request(app).post('/api/auth/registrati').send({ email: 'x@example.com', password: PASSWORD, nome: 'X', ruolo: 'titolare' });
    expect(r.body.ruolo).toBe('cliente');
  });

  it('email già usata: 409', async () => {
    await creaUtente('a@example.com');
    const r = await request(app).post('/api/auth/registrati').send({ email: 'A@example.com', password: PASSWORD, nome: 'A' });
    expect(r.status).toBe(409);
    expect(r.body.errore).toMatch(/già/);
  });

  it('input sbagliati: 400 con messaggi in italiano e campi', async () => {
    const r = await request(app).post('/api/auth/registrati').send({ email: 'non-una-email', password: 'corta', nome: '' });
    expect(r.status).toBe(400);
    expect(r.body.errore).toBe('Dati non validi');
    expect(Object.keys(r.body.campi).sort()).toEqual(['email', 'nome', 'password']);
    const r2 = await request(app).post('/api/auth/accedi').send({ email: { $ne: null }, password: { $ne: null } });
    expect(r2.status).toBe(400);
    const r3 = await request(app).post('/api/auth/accedi').set('Content-Type', 'application/json').send('{rotto');
    expect(r3.status).toBe(400);
  });

  it('accesso: ok, errore generico se email o password sbagliate', async () => {
    await creaUtente('b@example.com');
    const ok = await request(app).post('/api/auth/accedi').send({ email: 'b@example.com', password: PASSWORD });
    expect(ok.status).toBe(200);
    const sbagliata = await request(app).post('/api/auth/accedi').send({ email: 'b@example.com', password: 'sbagliata123' });
    const inesistente = await request(app).post('/api/auth/accedi').send({ email: 'zzz@example.com', password: 'sbagliata123' });
    expect(sbagliata.status).toBe(401);
    expect(inesistente.status).toBe(401);
    expect(sbagliata.body).toEqual({ errore: 'Email o password errati' });
    expect(inesistente.body).toEqual(sbagliata.body);
  });

  it('/auth/io richiede sessione; esci cancella il cookie', async () => {
    expect((await request(app).get('/api/auth/io')).status).toBe(401);
    await creaUtente('c@example.com');
    const agente = await accedi(app, 'c@example.com');
    const io = await agente.get('/api/auth/io');
    expect(io.status).toBe(200);
    expect(io.body.email).toBe('c@example.com');
    const esci = await agente.post('/api/auth/esci');
    expect(esci.status).toBe(204);
    expect(String(esci.headers['set-cookie'])).toMatch(/sessione=;/);
    expect((await agente.get('/api/auth/io')).status).toBe(401);
  });

  it('un cookie con firma falsa non vale', async () => {
    const r = await request(app).get('/api/auth/io').set('Cookie', 'sessione=abc.def.ghi');
    expect(r.status).toBe(401);
  });

  it('origine non consentita su una scrittura: 403', async () => {
    const r = await request(app).post('/api/auth/esci').set('Origin', 'https://sito-malevolo.example');
    expect(r.status).toBe(403);
  });

  it('rotta inesistente: 404 in italiano', async () => {
    const r = await request(app).get('/api/non-esiste');
    expect(r.status).toBe(404);
    expect(r.body.errore).toBeTruthy();
  });
});

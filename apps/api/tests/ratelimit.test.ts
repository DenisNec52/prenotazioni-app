import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { FATTORE_RETE } from '../src/middleware/sicurezza.js';
import { avvia, chiudi } from './aiuti.js';

beforeAll(avvia);
afterAll(chiudi);

describe('rate limit', () => {
  it('accesso: dopo il limite per IP risponde 429', async () => {
    const app = createApp({ accesso: 3 }); // app nuova = contatori a zero
    const tentativo = () => request(app).post('/api/auth/accedi').send({ email: 'a@example.com', password: 'sbagliata123' });
    for (let i = 0; i < 3; i++) expect((await tentativo()).status).toBe(401);
    const r = await tentativo();
    expect(r.status).toBe(429);
    expect(r.body.errore).toMatch(/Troppi/);
  });

  it('anche la registrazione è limitata', async () => {
    const app = createApp({ accesso: 2 });
    const reg = (n: number) => request(app).post('/api/auth/registrati').send({ email: `x${n}@example.com`, password: 'una-password-lunga', nome: 'X' });
    expect((await reg(1)).status).toBe(201);
    expect((await reg(2)).status).toBe(201);
    expect((await reg(3)).status).toBe(429);
  });

  // In produzione la catena è Render (2 proxy) + Cloudflare; qui la si simula con X-Forwarded-For.
  // Ogni richiesta esce da un server di Vercel diverso, come in produzione.
  let server = 0;
  const daVercel = (app: ReturnType<typeof createApp>, cliente: string) =>
    request(app).get('/api/pubblico/attivita')
      .set('X-Forwarded-For', `${cliente},192.0.2.${++server % 250}, 172.70.248.180, 10.198.45.210`)
      .set('X-Vercel-Forwarded-For', cliente);

  it('dal sito (Vercel) ogni cliente ha il suo limite, anche se il server di Vercel è lo stesso', async () => {
    const app = createApp({ pubblico: 2 });
    expect((await daVercel(app, '203.0.113.7')).status).toBe(200);
    expect((await daVercel(app, '203.0.113.7')).status).toBe(200);
    expect((await daVercel(app, '203.0.113.7')).status).toBe(429);
    expect((await daVercel(app, '198.51.100.2')).status).toBe(200); // un'altra cliente non è bloccata
  });

  it('chi falsifica l\'intestazione di Vercel si ferma al tetto per indirizzo di rete', async () => {
    const app = createApp({ pubblico: 1 });
    const stati: number[] = [];
    for (let i = 0; i < FATTORE_RETE + 1; i++) {
      const r = await request(app).get('/api/pubblico/attivita')
        .set('X-Forwarded-For', `203.0.113.7, 104.23.122.84, 10.195.187.199`)
        .set('X-Vercel-Forwarded-For', `1.2.3.${i}`); // ogni volta un «cliente» diverso inventato
      stati.push(r.status);
    }
    expect(stati.at(-1)).toBe(429);
  });

  it('chiamata diretta: conta l\'indirizzo vero dato da Cloudflare, non quello interno di Render che cambia', async () => {
    const app = createApp({ pubblico: 1 });
    const diretta = (interno: string) => request(app).get('/api/pubblico/attivita').set('X-Forwarded-For', `203.0.113.7, 104.23.122.84, ${interno}`);
    expect((await diretta('10.195.187.199')).status).toBe(200);
    expect((await diretta('10.198.45.210')).status).toBe(429);
  });
});

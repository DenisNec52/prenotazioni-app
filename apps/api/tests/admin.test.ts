import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Chiusura, Impostazioni, Occupazione, Operatore, Prenotazione, Servizio, Utente } from '../src/db/modelli.js';
import { accedi, alle, avvia, chiudi, creaUtente, giornoTra, pulisci, request, scenario } from './aiuti.js';

const app = createApp();
beforeAll(avvia);
afterAll(chiudi);
beforeEach(pulisci);

async function titolare() {
  await creaUtente('titolare@example.com', 'titolare', 'Titolare');
  return accedi(app, 'titolare@example.com');
}

describe('permessi', () => {
  const rotte: [string, string][] = [
    ['get', '/api/admin/riepilogo'], ['get', '/api/admin/agenda?da=2026-01-01&a=2026-01-02'], ['get', '/api/admin/prenotazioni'],
    ['post', '/api/admin/prenotazioni'], ['get', '/api/admin/servizi'], ['post', '/api/admin/servizi'], ['get', '/api/admin/operatori'],
    ['get', '/api/admin/chiusure'], ['get', '/api/admin/impostazioni'], ['put', '/api/admin/impostazioni'], ['get', '/api/admin/clienti'],
    ['get', '/api/admin/esporta'], ['post', '/api/admin/ripristina'],
  ];
  it('senza sessione: 401 ovunque', async () => {
    for (const [m, p] of rotte) expect((await (request(app) as never as Record<string, (u: string) => Promise<{ status: number }>>)[m]!(p)).status, p).toBe(401);
  });
  it('un cliente non entra nell\'area titolare: 403 ovunque', async () => {
    await creaUtente('cliente@example.com');
    const c = await accedi(app, 'cliente@example.com');
    for (const [m, p] of rotte) expect((await (c as never as Record<string, (u: string) => Promise<{ status: number }>>)[m]!(p)).status, p).toBe(403);
  });
});

describe('servizi e operatori', () => {
  it('CRUD servizio con validazione e soft delete', async () => {
    const { anna } = await scenario();
    const t = await titolare();
    const corpo = { nome: 'Piega', descrizione: 'Lavaggio e piega', durataMinuti: 45, prezzoCent: 2200, operatori: [String(anna._id)], ordine: 5 };
    const c = await t.post('/api/admin/servizi').send(corpo);
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ nome: 'Piega', durataMinuti: 45, attivo: true, operatori: [String(anna._id)] });
    const m = await t.put(`/api/admin/servizi/${c.body.id}`).send({ ...corpo, prezzoCent: 2500, attivo: false });
    expect(m.body).toMatchObject({ prezzoCent: 2500, attivo: false });
    // Anche i non attivi si vedono in admin.
    const lista = await t.get('/api/admin/servizi');
    expect(lista.body.totale).toBe(2);
    expect(lista.body.elementi.map((s: { nome: string }) => s.nome)).toEqual(['Taglio', 'Piega']);
    // Soft delete: sparisce dalla lista ma il record resta.
    expect((await t.delete(`/api/admin/servizi/${c.body.id}`)).status).toBe(204);
    expect((await t.get('/api/admin/servizi')).body.totale).toBe(1);
    expect((await Servizio.findById(c.body.id))!.eliminatoIl).toBeInstanceOf(Date);
    expect((await t.put(`/api/admin/servizi/${c.body.id}`).send(corpo)).status).toBe(404);
    expect((await t.delete(`/api/admin/servizi/${c.body.id}`)).status).toBe(404);
  });

  it('servizio: dati non validi → 400', async () => {
    const { anna } = await scenario();
    const t = await titolare();
    const ok = { nome: 'X', durataMinuti: 30, prezzoCent: 1000, operatori: [String(anna._id)] };
    const prova = (extra: object) => t.post('/api/admin/servizi').send({ ...ok, ...extra });
    expect((await prova({ durataMinuti: 40 })).body.campi.durataMinuti).toMatch(/multipla di 15/);
    expect((await prova({ durataMinuti: 0 })).status).toBe(400);
    expect((await prova({ durataMinuti: 500 })).status).toBe(400);
    expect((await prova({ prezzoCent: -1 })).status).toBe(400);
    expect((await prova({ prezzoCent: 10.5 })).status).toBe(400);
    expect((await prova({ operatori: [] })).status).toBe(400);
    expect((await prova({ operatori: ['000000000000000000000000'] })).status).toBe(400);
    expect((await prova({ nome: '' })).status).toBe(400);
    expect((await t.put('/api/admin/servizi/abc').send(ok)).status).toBe(400);
  });

  it('operatori: CRUD, colore e orari validati; eliminare con prenotazioni future → 409', async () => {
    const { taglio, anna, bruno } = await scenario();
    const t = await titolare();
    const orari = Array.from({ length: 7 }, () => ({ fasce: [{ da: '10:00', a: '12:00' }] }));
    const c = await t.post('/api/admin/operatori').send({ nome: 'Carla', colore: '#00ff00', orari });
    expect(c.status).toBe(201);
    expect(c.body.orari).toHaveLength(7);
    expect((await t.post('/api/admin/operatori').send({ nome: 'X', colore: 'rosso' })).status).toBe(400);
    expect((await t.post('/api/admin/operatori').send({ nome: 'X', colore: '#000000', orari: orari.slice(0, 3) })).status).toBe(400);
    expect((await t.post('/api/admin/operatori').send({ nome: 'X', colore: '#000000', orari: orari.map(() => ({ fasce: [{ da: '12:00', a: '10:00' }] })) })).status).toBe(400);
    expect((await t.post('/api/admin/operatori').send({ nome: 'X', colore: '#000000', orari: orari.map(() => ({ fasce: [{ da: '09:00', a: '12:00' }, { da: '11:00', a: '13:00' }] })) })).status).toBe(400);

    const lista = await t.get('/api/admin/operatori?perPagina=2&pagina=1');
    expect(lista.body).toMatchObject({ totale: 3, perPagina: 2 });
    expect(lista.body.elementi).toHaveLength(2);

    // Prenotazione futura di Anna: non si può eliminare.
    await Prenotazione.create({
      ospite: { nome: 'Ospite', telefono: '1' }, servizio: taglio._id, operatore: anna._id, inizio: new Date(Date.now() + 5 * 86_400_000),
      fine: new Date(Date.now() + 5 * 86_400_000 + 1_800_000), copia: { nomeServizio: 'Taglio', prezzoCent: 2500, durataMinuti: 30, nomeOperatore: 'Anna' },
    });
    const no = await t.delete(`/api/admin/operatori/${anna._id}`);
    expect(no.status).toBe(409);
    expect(no.body.errore).toMatch(/prenotazioni future/);
    // Bruno non ne ha: soft delete e viene tolto dai servizi.
    expect((await t.delete(`/api/admin/operatori/${bruno._id}`)).status).toBe(204);
    expect((await Operatore.findById(bruno._id))!.eliminatoIl).toBeInstanceOf(Date);
    expect((await Servizio.findById(taglio._id))!.operatori.map(String)).toEqual([String(anna._id)]);
    expect((await t.get('/api/admin/operatori')).body.totale).toBe(2);
    // Aggiornamento di Carla
    const m = await t.put(`/api/admin/operatori/${c.body.id}`).send({ nome: 'Carla R.', colore: '#112233', orari: null, attivo: false });
    expect(m.body).toMatchObject({ nome: 'Carla R.', orari: null, attivo: false });
  });
});

describe('prenotazioni del titolare', () => {
  it('crea per un ospite ignorando l\'anticipo minimo, ma non i doppioni', async () => {
    const { taglio, anna } = await scenario();
    const t = await titolare();
    const oggi = giornoTra(0); // 09:00 di oggi può essere già passato: il titolare ignora l'anticipo
    const corpo = { servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(oggi, '09:00'), ospite: { nome: 'Luca Ospite', telefono: '333' } };
    const r = await t.post('/api/admin/prenotazioni').send(corpo);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ ospite: { nome: 'Luca Ospite', telefono: '333' }, cliente: null, stato: 'confermata' });
    expect((await t.post('/api/admin/prenotazioni').send(corpo)).status).toBe(409); // doppione
  });

  it('cliente oppure ospite, uno solo; il cliente deve esistere', async () => {
    const { taglio, anna } = await scenario();
    const cliente = await creaUtente('cliente@example.com');
    const t = await titolare();
    const base = { servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giornoTra(5), '09:00') };
    expect((await t.post('/api/admin/prenotazioni').send(base)).status).toBe(400);
    expect((await t.post('/api/admin/prenotazioni').send({ ...base, cliente: String(cliente._id), ospite: { nome: 'X', telefono: '' } })).status).toBe(400);
    expect((await t.post('/api/admin/prenotazioni').send({ ...base, cliente: '000000000000000000000000' })).status).toBe(400);
    const ok = await t.post('/api/admin/prenotazioni').send({ ...base, cliente: String(cliente._id) });
    expect(ok.status).toBe(201);
    expect(ok.body.cliente).toMatchObject({ id: String(cliente._id), email: 'cliente@example.com' });
  });

  it('cambio stato: annullata libera le occupazioni, annullata è definitiva, completata/assente restano', async () => {
    const { taglio, anna } = await scenario();
    const t = await titolare();
    const crea = (ora: string) => t.post('/api/admin/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giornoTra(5), ora), ospite: { nome: 'O', telefono: '' } });
    const p1 = (await crea('09:00')).body;
    const p2 = (await crea('10:00')).body;
    expect(await Occupazione.countDocuments({})).toBe(12);
    const a = await t.patch(`/api/admin/prenotazioni/${p1.id}`).send({ stato: 'annullata' });
    expect(a.body).toMatchObject({ stato: 'annullata' });
    expect((await Prenotazione.findById(p1.id))!.annullataDa).toBe('titolare');
    expect(await Occupazione.countDocuments({})).toBe(6);
    expect((await t.patch(`/api/admin/prenotazioni/${p1.id}`).send({ stato: 'confermata' })).status).toBe(409);
    expect((await t.patch(`/api/admin/prenotazioni/${p2.id}`).send({ stato: 'assente' })).body.stato).toBe('assente');
    expect(await Occupazione.countDocuments({})).toBe(6);
    expect((await t.patch(`/api/admin/prenotazioni/${p2.id}`).send({ stato: 'boh' })).status).toBe(400);
    expect((await t.patch('/api/admin/prenotazioni/000000000000000000000000').send({ stato: 'completata' })).status).toBe(404);
  });

  it('lista filtrata e paginata, ricerca q su cliente e ospite', async () => {
    const { taglio, anna, bruno } = await scenario();
    const mario = await creaUtente('mario.rossi@example.com', 'cliente', 'Mario Rossi');
    const t = await titolare();
    const data = giornoTra(5);
    const nuova = (ora: string, op: unknown, extra: object) => t.post('/api/admin/prenotazioni').send({ servizio: String(taglio._id), operatore: String(op), inizio: alle(data, ora), ...extra });
    await nuova('09:00', anna._id, { cliente: String(mario._id) });
    await nuova('10:00', anna._id, { ospite: { nome: 'Giulia Verdi', telefono: '1' } });
    await nuova('11:00', bruno._id, { ospite: { nome: 'Paolo Neri', telefono: '2' } });
    const tutte = await t.get('/api/admin/prenotazioni?perPagina=2');
    expect(tutte.body).toMatchObject({ totale: 3, pagina: 1, perPagina: 2 });
    expect(tutte.body.elementi).toHaveLength(2);
    expect((await t.get(`/api/admin/prenotazioni?operatore=${bruno._id}`)).body.totale).toBe(1);
    expect((await t.get('/api/admin/prenotazioni?q=rossi')).body.totale).toBe(1); // nome cliente
    expect((await t.get('/api/admin/prenotazioni?q=MARIO.ROSSI@')).body.totale).toBe(1); // email
    expect((await t.get('/api/admin/prenotazioni?q=verdi')).body.totale).toBe(1); // ospite
    expect((await t.get('/api/admin/prenotazioni?q=.*')).body.totale).toBe(0); // niente regex dall'esterno
    expect((await t.get(`/api/admin/prenotazioni?da=${data}&a=${data}`)).body.totale).toBe(3);
    expect((await t.get(`/api/admin/prenotazioni?da=${giornoTra(6)}`)).body.totale).toBe(0);
    expect((await t.get('/api/admin/prenotazioni?stato=annullata')).body.totale).toBe(0);
    expect((await t.get('/api/admin/prenotazioni?stato=boh')).status).toBe(400);
    expect((await t.get('/api/admin/prenotazioni?perPagina=500')).status).toBe(400);
  });

  it('agenda: prenotazioni e chiusure nell\'intervallo, massimo 31 giorni', async () => {
    const { taglio, anna } = await scenario();
    const t = await titolare();
    const data = giornoTra(5);
    await t.post('/api/admin/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, '09:00'), ospite: { nome: 'O', telefono: '' } });
    await Chiusura.create({ da: new Date(alle(data, '13:00')), a: new Date(alle(data, '14:00')), operatore: null, motivo: 'Pausa' });
    const r = await t.get(`/api/admin/agenda?da=${data}&a=${data}`);
    expect(r.status).toBe(200);
    expect(r.body.prenotazioni).toHaveLength(1);
    expect(r.body.chiusure).toEqual([{ id: expect.any(String), da: alle(data, '13:00'), a: alle(data, '14:00'), operatore: null, motivo: 'Pausa' }]);
    expect((await t.get(`/api/admin/agenda?da=${giornoTra(6)}&a=${giornoTra(7)}`)).body.prenotazioni).toEqual([]);
    expect((await t.get(`/api/admin/agenda?da=${giornoTra(0)}&a=${giornoTra(31)}`)).status).toBe(400); // 32 giorni
    expect((await t.get(`/api/admin/agenda?da=${giornoTra(0)}&a=${giornoTra(30)}`)).status).toBe(200); // 31 giorni
    expect((await t.get(`/api/admin/agenda?da=${giornoTra(3)}&a=${giornoTra(1)}`)).status).toBe(400);
    expect((await t.get('/api/admin/agenda?da=ieri&a=oggi')).status).toBe(400);
  });

  it('agenda: le annullate solo se richieste, e solo al titolare', async () => {
    const { taglio, anna } = await scenario();
    const t = await titolare();
    const data = giornoTra(5);
    const crea = (ora: string) => t.post('/api/admin/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, ora), ospite: { nome: 'O', telefono: '' } });
    const p = (await crea('09:00')).body;
    await crea('10:00');
    await t.patch(`/api/admin/prenotazioni/${p.id}`).send({ stato: 'annullata' });
    const url = `/api/admin/agenda?da=${data}&a=${data}`;
    const stati = async (u: string) => (await t.get(u)).body.prenotazioni.map((x: { stato: string }) => x.stato);
    expect(await stati(url)).toEqual(['confermata']);
    expect(await stati(`${url}&annullate=1`)).toEqual(['annullata', 'confermata']);
    expect((await t.get(`${url}&annullate=forse`)).status).toBe(400);
    await creaUtente('curioso@example.com');
    const c = await accedi(app, 'curioso@example.com');
    expect((await c.get(`${url}&annullate=1`)).status).toBe(403);
    expect((await request(app).get(`${url}&annullate=1`)).status).toBe(401);
  });

  it('riepilogo: conteggi, incasso e prossime (max 5)', async () => {
    const { taglio, anna } = await scenario();
    const t = await titolare();
    for (let i = 0; i < 7; i++) {
      await Prenotazione.create({
        ospite: { nome: `O${i}`, telefono: '' }, servizio: taglio._id, operatore: anna._id,
        inizio: new Date(Date.now() + (i + 1) * 3600_000 * 30), fine: new Date(Date.now() + (i + 1) * 3600_000 * 30 + 1800_000),
        copia: { nomeServizio: 'Taglio', prezzoCent: 2500, durataMinuti: 30, nomeOperatore: 'Anna' },
      });
    }
    const r = await t.get('/api/admin/riepilogo');
    expect(r.status).toBe(200);
    expect(r.body.prossime).toHaveLength(5);
    expect(r.body.prossime[0].inizio < r.body.prossime[4].inizio).toBe(true);
    expect(r.body.prossime[0].ospite).toBeTruthy();
    expect(typeof r.body.oggi).toBe('number');
    expect(r.body.incassoSettimanaCent).toBe(r.body.settimana * 2500);
  });
});

describe('chiusure', () => {
  it('creare sopra prenotazioni confermate: 409 col numero, salvo ?forza=1; la chiusura toglie la disponibilità', async () => {
    const { taglio, anna } = await scenario();
    const t = await titolare();
    const data = giornoTra(5);
    for (const ora of ['10:00', '10:30']) {
      await t.post('/api/admin/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, ora), ospite: { nome: 'O', telefono: '' } });
    }
    const corpo = { da: alle(data, '09:00'), a: alle(data, '12:00'), operatore: String(anna._id), motivo: 'Dentista' };
    const no = await t.post('/api/admin/chiusure').send(corpo);
    expect(no.status).toBe(409);
    expect(no.body.prenotazioni).toBe(2);
    expect(await Chiusura.countDocuments({})).toBe(0);
    // Chiusura di Bruno nello stesso periodo: nessuna prenotazione sua, passa.
    const bruno = await Operatore.findOne({ nome: 'Bruno' });
    expect((await t.post('/api/admin/chiusure').send({ ...corpo, operatore: String(bruno!._id) })).status).toBe(201);
    const forzata = await t.post('/api/admin/chiusure?forza=1').send(corpo);
    expect(forzata.status).toBe(201);
    expect(forzata.body).toMatchObject({ motivo: 'Dentista', operatore: String(anna._id) });
    // Nessun operatore libero fino alle 12.
    const d = await request(app).get(`/api/pubblico/disponibilita?servizio=${taglio._id}&data=${data}`);
    expect(d.body.orari[0].inizio).toBe(alle(data, '12:00'));
  });

  it('lista paginata con filtro per date, cancellazione vera, validazione', async () => {
    await scenario();
    const t = await titolare();
    const data = giornoTra(20);
    const c = await t.post('/api/admin/chiusure').send({ da: alle(data, '00:00'), a: alle(giornoTra(22), '00:00'), motivo: 'Ferie' });
    expect(c.body.operatore).toBeNull();
    await t.post('/api/admin/chiusure').send({ da: alle(giornoTra(40), '00:00'), a: alle(giornoTra(41), '00:00') });
    expect((await t.get('/api/admin/chiusure')).body.totale).toBe(2);
    const filtrata = await t.get(`/api/admin/chiusure?da=${giornoTra(19)}&a=${giornoTra(25)}`);
    expect(filtrata.body.totale).toBe(1);
    expect(filtrata.body.elementi[0].motivo).toBe('Ferie');
    expect((await t.delete(`/api/admin/chiusure/${c.body.id}`)).status).toBe(204);
    expect(await Chiusura.countDocuments({})).toBe(1); // cancellata davvero
    expect((await t.delete(`/api/admin/chiusure/${c.body.id}`)).status).toBe(404);
    expect((await t.post('/api/admin/chiusure').send({ da: alle(data, '10:00'), a: alle(data, '09:00') })).status).toBe(400);
    expect((await t.post('/api/admin/chiusure').send({ da: 'ieri', a: 'oggi' })).status).toBe(400);
    expect((await t.post('/api/admin/chiusure').send({ da: alle(data, '09:00'), a: alle(data, '10:00'), operatore: '000000000000000000000000' })).status).toBe(400);
  });
});

describe('impostazioni e clienti', () => {
  it('legge e aggiorna le impostazioni, con validazione', async () => {
    await scenario();
    const t = await titolare();
    const g = await t.get('/api/admin/impostazioni');
    expect(g.status).toBe(200);
    expect(g.body).toMatchObject({ nome: 'Salone Test', passoMinuti: 15, fusoOrario: 'Europe/Rome' });
    const nuove = { ...g.body, nome: 'Salone Nuovo', anticipoMinimoMinuti: 60 };
    const p = await t.put('/api/admin/impostazioni').send(nuove);
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ nome: 'Salone Nuovo', anticipoMinimoMinuti: 60 });
    expect((await Impostazioni.findById('attivita'))!.nome).toBe('Salone Nuovo');
    for (const extra of [{ fusoOrario: 'Marte/Olimpo' }, { passoMinuti: 7 }, { prenotabileFinoGiorni: 0 }, { orari: [] }, { nome: '' }]) {
      expect((await t.put('/api/admin/impostazioni').send({ ...g.body, ...extra })).status, JSON.stringify(extra)).toBe(400);
    }
  });

  it('sito: salva testi e tema, valida i campi, non tocca orari e passo, si vede nel pubblico', async () => {
    await scenario();
    const t = await titolare();
    const prima = (await t.get('/api/admin/impostazioni')).body;
    expect(prima.sito).toEqual({ slogan: '', chiSiamo: '', avviso: '', tema: 'terra', instagram: '', piePagina: '', demo: false });
    const sito = { slogan: 'Tagli con calma', chiSiamo: 'Siamo noi.', avviso: 'Chiusi il 24', tema: 'notte', instagram: 'https://www.instagram.com/salone', piePagina: 'Parcheggio', demo: true };
    const p = await t.put('/api/admin/sito').send(sito);
    expect(p.status).toBe(200);
    expect(p.body).toEqual(sito);
    const dopo = (await t.get('/api/admin/impostazioni')).body;
    expect(dopo.orari).toEqual(prima.orari);
    expect(dopo.passoMinuti).toBe(prima.passoMinuti);
    expect((await request(app).get('/api/pubblico/attivita')).body.sito).toEqual(sito);
    for (const extra of [{ tema: 'arcobaleno' }, { instagram: 'javascript:alert(1)' }, { instagram: 'https://evil.com/x' }, { instagram: 'http://instagram.com/x' }, { slogan: 'x'.repeat(121) }]) {
      expect((await t.put('/api/admin/sito').send({ ...sito, ...extra })).status, JSON.stringify(extra)).toBe(400);
    }
  });

  it('modelli pronti: sostituisce listino e prenotazioni, tiene gli account, serve la conferma', async () => {
    const { taglio, anna } = await scenario();
    const t = await titolare();
    await t.post('/api/admin/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giornoTra(5), '10:00'), ospite: { nome: 'O', telefono: '' } });
    expect((await t.post('/api/admin/modello').send({ tipo: 'barbiere' })).status).toBe(400); // senza conferma
    expect((await t.post('/api/admin/modello').set('X-Conferma', 'SOSTITUISCI').send({ tipo: 'pizzeria' })).status).toBe(400);
    const utentiPrima = await Utente.countDocuments({});
    expect((await t.post('/api/admin/modello').set('X-Conferma', 'SOSTITUISCI').send({ tipo: 'barbiere' })).status).toBe(200);
    expect(await Prenotazione.countDocuments({})).toBe(0);
    expect(await Occupazione.countDocuments({})).toBe(0);
    expect(await Servizio.exists({ nome: 'Taglio donna' })).toBeNull();
    expect(await Servizio.exists({ nome: 'Sfumatura' })).toBeTruthy();
    expect(await Utente.countDocuments({})).toBe(utentiPrima);
    expect((await t.get('/api/admin/impostazioni')).body.sito).toMatchObject({ tema: 'barbiere', demo: true });
    expect((await t.post('/api/admin/modello').set('X-Conferma', 'SOSTITUISCI').send({ tipo: 'salone' })).status).toBe(200);
    expect((await t.get('/api/admin/impostazioni')).body).toMatchObject({ nome: 'Salone Aurora', sito: { tema: 'terra', demo: false } });
    expect(await Operatore.countDocuments({})).toBe(2);
  });

  it('modelli pronti: solo il titolare', async () => {
    await scenario();
    await creaUtente('cliente@example.com');
    expect((await request(app).post('/api/admin/modello').set('X-Conferma', 'SOSTITUISCI').send({ tipo: 'barbiere' })).status).toBe(401);
    const c = await accedi(app, 'cliente@example.com');
    expect((await c.post('/api/admin/modello').set('X-Conferma', 'SOSTITUISCI').send({ tipo: 'barbiere' })).status).toBe(403);
  });

  it('sito: serve il titolare', async () => {
    expect((await request(app).put('/api/admin/sito').send({})).status).toBe(401);
  });

  it('senza impostazioni salvate parte con valori di default (la prima lettura le crea)', async () => {
    const t = await titolare();
    const g = await t.get('/api/admin/impostazioni');
    expect(g.body.orari).toHaveLength(7);
    expect(g.body.passoMinuti).toBe(15);
  });

  it('cambiare il passo: 409 se un servizio non è multiplo; altrimenti le occupazioni restano', async () => {
    const { taglio, anna } = await scenario();
    const t = await titolare();
    await t.post('/api/admin/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(giornoTra(5), '10:00'), ospite: { nome: 'O', telefono: '' } });
    expect(await Occupazione.countDocuments({})).toBe(6);
    const g = (await t.get('/api/admin/impostazioni')).body;
    await Servizio.create({ nome: 'Strano', durataMinuti: 25, prezzoCent: 1, operatori: [anna._id], eliminatoIl: null });
    expect((await t.put('/api/admin/impostazioni').send({ ...g, passoMinuti: 30 })).status).toBe(409);
    await Servizio.deleteOne({ nome: 'Strano' });
    expect((await t.put('/api/admin/impostazioni').send({ ...g, passoMinuti: 30 })).status).toBe(200);
    expect(await Occupazione.countDocuments({})).toBe(6); // celle da 5 minuti, qualunque sia il passo
  });

  it('clienti: pagina con conteggio prenotazioni e ultima visita; ricerca; niente ospiti né titolari', async () => {
    const { taglio, anna } = await scenario();
    const t = await titolare();
    const a = await creaUtente('anna.b@example.com', 'cliente', 'Anna Bianchi');
    await creaUtente('zeno@example.com', 'cliente', 'Zeno');
    await creaUtente('eliminato@example.com', 'cliente', 'Gone').then((u) => u.updateOne({ eliminatoIl: new Date() }));
    const mk = (inizio: Date, stato: string) => Prenotazione.create({
      cliente: a._id, servizio: taglio._id, operatore: anna._id, inizio, fine: new Date(inizio.getTime() + 1800_000), stato,
      copia: { nomeServizio: 'Taglio', prezzoCent: 2500, durataMinuti: 30, nomeOperatore: 'Anna' },
    });
    await mk(new Date('2025-03-01T09:00:00Z'), 'completata');
    await mk(new Date('2025-04-01T09:00:00Z'), 'completata');
    await mk(new Date('2025-05-01T09:00:00Z'), 'annullata'); // non conta
    await mk(new Date(Date.now() + 5 * 86_400_000), 'confermata'); // futura: conta ma non è "visita"
    const r = await t.get('/api/admin/clienti');
    expect(r.status).toBe(200);
    expect(r.body.totale).toBe(2);
    expect(r.body.elementi.map((c: { nome: string }) => c.nome)).toEqual(['Anna Bianchi', 'Zeno']);
    expect(r.body.elementi[0]).toEqual({ id: String(a._id), nome: 'Anna Bianchi', email: 'anna.b@example.com', telefono: null, prenotazioni: 3, ultimaVisita: '2025-04-01T09:00:00.000Z' });
    expect(r.body.elementi[1]).toMatchObject({ prenotazioni: 0, ultimaVisita: null });
    expect((await t.get('/api/admin/clienti?q=bianchi')).body.totale).toBe(1);
    expect((await t.get('/api/admin/clienti?perPagina=1&pagina=2')).body.elementi.map((c: { nome: string }) => c.nome)).toEqual(['Zeno']);
    expect((await t.get('/api/admin/clienti?perPagina=0')).status).toBe(400);
  });
});

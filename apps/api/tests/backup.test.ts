import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Occupazione, Prenotazione, Utente } from '../src/db/modelli.js';
import { creaBackup, ripristinaBackup } from '../src/lib/backup.js';
import { PASSWORD, accedi, alle, avvia, chiudi, creaUtente, giornoTra, pulisci, request, scenario } from './aiuti.js';

const app = createApp();
beforeAll(avvia);
afterAll(chiudi);
beforeEach(pulisci);

/** Un po' di tutto: clienti, ospiti, annullate, chiusure, servizio eliminato, operatore con orari propri. */
async function popola() {
  const { taglio, anna, bruno } = await scenario();
  await creaUtente('titolare@example.com', 'titolare', 'Titolare');
  const cliente = await creaUtente('cliente@example.com', 'cliente', 'Cliente');
  const t = await accedi(app, 'titolare@example.com');
  const c = await accedi(app, 'cliente@example.com');
  const data = giornoTra(5);
  const p1 = await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, '10:00'), note: 'Una nota' });
  const p2 = await t.post('/api/admin/prenotazioni').send({ servizio: String(taglio._id), operatore: String(bruno._id), inizio: alle(data, '11:00'), ospite: { nome: 'Ospite', telefono: '333' } });
  const p3 = await t.post('/api/admin/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, '12:00'), cliente: String(cliente._id) });
  await t.patch(`/api/admin/prenotazioni/${p3.body.id}`).send({ stato: 'annullata' });
  await t.patch(`/api/admin/prenotazioni/${p2.body.id}`).send({ stato: 'completata' });
  await t.post('/api/admin/chiusure').send({ da: alle(giornoTra(30), '00:00'), a: alle(giornoTra(31), '00:00'), motivo: 'Ferie' });
  await t.post('/api/admin/servizi').send({ nome: 'Da eliminare', durataMinuti: 30, prezzoCent: 100, operatori: [String(anna._id)] })
    .then((r) => t.delete(`/api/admin/servizi/${r.body.id}`));
  await t.post('/api/admin/operatori').send({ nome: 'Carla', colore: '#00ff00', orari: Array.from({ length: 7 }, () => ({ fasce: [{ da: '10:00', a: '12:00' }] })) });
  return { t, p1: p1.body.id as string, data, taglio, anna };
}

const senzaData = (b: Awaited<ReturnType<typeof creaBackup>>) => ({ ...b, creatoIl: undefined });

describe('export e backup', () => {
  it('GET /admin/esporta: JSON completo con versione, hash inclusi, scaricabile', async () => {
    const { t } = await popola();
    const r = await t.get('/api/admin/esporta');
    expect(r.status).toBe(200);
    expect(r.headers['content-disposition']).toMatch(/attachment; filename="backup-\d{4}-\d{2}-\d{2}\.json"/);
    expect(r.body.versione).toBe(1);
    expect(r.body.creatoIl).toBeTruthy();
    expect(r.body.utenti).toHaveLength(2);
    expect(r.body.utenti[0].passwordHash).toMatch(/^\$argon2id\$/); // serve al ripristino
    expect(r.body.operatori).toHaveLength(3);
    expect(r.body.servizi).toHaveLength(2); // anche l'eliminato (soft delete)
    expect(r.body.chiusure).toHaveLength(1);
    expect(r.body.prenotazioni).toHaveLength(3);
    expect(r.body.impostazioni._id).toBe('attivita');
    expect(r.body.occupazioni).toBeUndefined();
  });

  it('backup → cancello e sporco tutto → ripristino → dati identici (anche createdAt/updatedAt) e occupazioni ricostruite', async () => {
    const { t, data, taglio, anna } = await popola();
    const prima = await creaBackup();
    const occPrima = await Occupazione.find({}).sort({ operatore: 1, slot: 1 }).lean();
    const backupHttp = (await t.get('/api/admin/esporta')).body;

    // Combino un disastro: dati cancellati e modificati.
    await Prenotazione.deleteMany({});
    await Occupazione.deleteMany({});
    await Utente.deleteMany({ ruolo: 'cliente' });
    await Utente.updateOne({ ruolo: 'titolare' }, { nome: 'Modificato' });

    const r = await t.post('/api/admin/ripristina').set('X-Conferma', 'RIPRISTINA').send(backupHttp);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, utenti: 2, operatori: 3, servizi: 2, chiusure: 1, prenotazioni: 3 });

    const dopo = await creaBackup();
    expect(senzaData(dopo)).toEqual(senzaData(prima));
    const occDopo = await Occupazione.find({}).sort({ operatore: 1, slot: 1 }).lean();
    expect(occDopo.map((o) => [String(o.operatore), o.slot.toISOString(), String(o.prenotazione)]))
      .toEqual(occPrima.map((o) => [String(o.operatore), o.slot.toISOString(), String(o.prenotazione)]));

    // L'anti-doppione funziona ancora: lo slot delle 10:00 di Anna è occupato.
    const c = await accedi(app, 'cliente@example.com'); // anche le password (hash) sono tornate
    const doppio = await c.post('/api/mie/prenotazioni').send({ servizio: String(taglio._id), operatore: String(anna._id), inizio: alle(data, '10:00') });
    expect(doppio.status).toBe(409);
    expect((await request(app).post('/api/auth/accedi').send({ email: 'titolare@example.com', password: PASSWORD })).status).toBe(200);
  });

  it('il ripristino sostituisce tutto: i dati creati dopo il backup spariscono', async () => {
    const { t } = await popola();
    const backup = (await t.get('/api/admin/esporta')).body;
    await creaUtente('nuovo@example.com');
    expect(await Utente.countDocuments({})).toBe(3);
    await t.post('/api/admin/ripristina').set('X-Conferma', 'RIPRISTINA').send(backup).expect(200);
    expect(await Utente.countDocuments({})).toBe(2);
  });

  it('serve l\'header X-Conferma: RIPRISTINA e il backup non viene toccato', async () => {
    const { t } = await popola();
    const backup = (await t.get('/api/admin/esporta')).body;
    expect((await t.post('/api/admin/ripristina').send(backup)).status).toBe(400);
    expect((await t.post('/api/admin/ripristina').set('X-Conferma', 'ripristina').send(backup)).status).toBe(400);
    expect(await Prenotazione.countDocuments({})).toBe(3);
  });

  it('backup non valido: 400 e i dati restano com\'erano (transazione)', async () => {
    const { t } = await popola();
    const backup = (await t.get('/api/admin/esporta')).body;
    const invia = (corpo: unknown) => t.post('/api/admin/ripristina').set('X-Conferma', 'RIPRISTINA').send(corpo as object);
    expect((await invia({})).status).toBe(400);
    expect((await invia({ ...backup, versione: 2 })).status).toBe(400);
    expect((await invia({ ...backup, prenotazioni: [{ ...backup.prenotazioni[0], stato: 'boh' }] })).status).toBe(400);
    expect((await invia({ ...backup, utenti: backup.utenti.map((u: { ruolo: string }) => ({ ...u, ruolo: 'cliente' })) })).body.errore).toMatch(/titolare/);
    // Email doppia: la scrittura fallisce a metà, la transazione annulla tutto.
    const doppia = { ...backup, utenti: [backup.utenti[0], { ...backup.utenti[1], _id: 'a'.repeat(24), email: backup.utenti[0].email }] };
    expect((await invia(doppia)).status).toBe(400);
    expect(await Utente.countDocuments({})).toBe(2);
    expect(await Prenotazione.countDocuments({})).toBe(3);
    expect(await Occupazione.countDocuments({})).toBeGreaterThan(0);
  });

  it('accetta backup grandi (oltre 100 kb) solo su questa rotta, e solo da titolare autenticato', async () => {
    const { t } = await popola();
    const backup = (await t.get('/api/admin/esporta')).body;
    backup.impostazioni.descrizione = 'x'.repeat(300_000);
    expect((await t.post('/api/admin/ripristina').set('X-Conferma', 'RIPRISTINA').send(backup)).status).toBe(200);
    // Se il server rifiuta prima di leggere tutto il corpo, su Windows la connessione può chiudersi
    // mentre il test sta ancora inviando (ECONNRESET): anche quello è un rifiuto, non un successo.
    const stato = (r: PromiseLike<{ status: number }>, rifiuto: number) =>
      Promise.resolve(r).then((x) => x.status, (e: { code?: string }) => (e.code === 'ECONNRESET' || e.code === 'EPIPE' ? rifiuto : Promise.reject(e)))
    // Altrove il limite resta 100 kb.
    expect(await stato(t.put('/api/admin/impostazioni').send({ ...backup.impostazioni, descrizione: 'x'.repeat(200_000) }), 413)).toBe(413);
    // Il cliente non può ripristinare.
    const c = await accedi(app, 'cliente@example.com');
    expect(await stato(c.post('/api/admin/ripristina').set('X-Conferma', 'RIPRISTINA').send(backup), 403)).toBe(403);
  });

  it('un ripristino non fa tornare validi i cookie già revocati con «esci da tutti i dispositivi»', async () => {
    await scenario();
    await creaUtente('revoca@example.com', 'titolare');
    const mio = await accedi(app, 'revoca@example.com');
    // Il cookie copiato da un altro: chi lo ha rubato non lo cancella quando il server glielo chiede.
    const r = await request(app).post('/api/auth/accedi').send({ email: 'revoca@example.com', password: PASSWORD });
    const rubato = String(r.headers['set-cookie']).split(';')[0]!;
    const statoRubato = async () => (await request(app).get('/api/auth/io').set('Cookie', rubato)).status;
    expect(await statoRubato()).toBe(200);
    const backup = (await mio.get('/api/admin/esporta')).body;
    expect((await mio.post('/api/mie/esci-ovunque')).status).toBe(204);
    expect(await statoRubato()).toBe(401);
    const nuovo = await accedi(app, 'revoca@example.com');
    expect((await nuovo.post('/api/admin/ripristina').set('X-Conferma', 'RIPRISTINA').send(backup)).status).toBe(200);
    expect(await statoRubato()).toBe(401);
    expect((await nuovo.get('/api/auth/io')).status).toBe(200); // chi ripristina resta dentro
  });

  it('ripristino su database vuoto (nuova installazione)', async () => {
    const { t } = await popola();
    const backup = (await t.get('/api/admin/esporta')).body;
    await pulisci();
    const r = await ripristinaBackup(backup);
    expect(r.prenotazioni).toBe(3);
    expect((await request(app).post('/api/auth/accedi').send({ email: 'titolare@example.com', password: PASSWORD })).status).toBe(200);
  });
});

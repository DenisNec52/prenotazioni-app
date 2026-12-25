import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Impostazioni, Operatore, Servizio, Utente } from '../src/db/modelli.js';
import { primoAvvio } from '../src/lib/avvio.js';
import { verificaPassword } from '../src/lib/sessione.js';
import { avvia, chiudi, creaUtente, pulisci } from './aiuti.js';

describe('primo avvio', () => {
  beforeAll(avvia);
  afterAll(chiudi);
  beforeEach(pulisci);
  const opz = { titolareEmail: 'Capo@Salone.it', titolarePassword: 'password-lunga-123', titolareNome: 'Capo', datiDiProva: 'salone' as const };

  it('su un database vuoto crea titolare e dati di prova', async () => {
    expect(await primoAvvio(opz)).toEqual(['titolare creato', 'dati di prova creati']);
    const t = await Utente.findOne({ email: 'capo@salone.it' }).lean();
    expect(t?.ruolo).toBe('titolare');
    expect(await verificaPassword(t!.passwordHash, 'password-lunga-123')).toBe(true);
    expect(await Servizio.countDocuments()).toBe(5);
    expect(await Operatore.countDocuments()).toBe(2);
  });

  it('ai riavvii non tocca niente', async () => {
    await primoAvvio(opz);
    expect(await primoAvvio({ ...opz, titolarePassword: 'altra-password-999' })).toEqual([]);
    const t = await Utente.findOne({ email: 'capo@salone.it' }).lean();
    expect(await verificaPassword(t!.passwordHash, 'password-lunga-123')).toBe(true);
    expect(await Servizio.countDocuments()).toBe(5);
  });

  it('se esiste già un titolare non ne crea un altro; senza opzioni non fa nulla', async () => {
    await creaUtente('vecchio@salone.it', 'titolare');
    expect(await primoAvvio({ ...opz, datiDiProva: false })).toEqual([]);
    expect(await Utente.countDocuments({ ruolo: 'titolare' })).toBe(1);
    expect(await primoAvvio({ datiDiProva: false })).toEqual([]);
  });

  it('demo da barbiere: listino da barber shop, tema barbiere e sito marcato come dimostrativo', async () => {
    expect(await primoAvvio({ datiDiProva: 'barbiere' })).toEqual(['dati di prova creati']);
    const imp = (await Impostazioni.findById('attivita').lean())!;
    expect(imp.sito).toMatchObject({ tema: 'barbiere', demo: true });
    expect(await Servizio.exists({ nome: 'Sfumatura' })).toBeTruthy();
    expect(await Operatore.countDocuments({})).toBe(2);
  });
});

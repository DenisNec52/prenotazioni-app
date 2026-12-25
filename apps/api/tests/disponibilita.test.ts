import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { calcolaDisponibilita, celleOccupate, scegliOperatore, type InputDisponibilita, type OperatoreDisp } from '../src/lib/disponibilita.js';
import type { Orari } from '../src/db/modelli.js';

const ZONA = 'Europe/Rome';
const giorni = (fasce: { da: string; a: string }[]): Orari => Array.from({ length: 7 }, () => ({ fasce }));
const roma = (iso: string) => DateTime.fromISO(iso, { zone: ZONA }).toJSDate();
const orariDi = (r: { inizio: Date }[]) => r.map((s) => DateTime.fromJSDate(s.inizio, { zone: ZONA }).toFormat('HH:mm'));

const anna: OperatoreDisp = { id: 'a', nome: 'Anna', orari: null };
const bruno: OperatoreDisp = { id: 'b', nome: 'Bruno', orari: null };

// Lunedì 15 giugno 2026, "adesso" molto prima: nessun limite di anticipo a disturbare.
function base(extra: Partial<InputDisponibilita> = {}): InputDisponibilita {
  return {
    data: '2026-06-15', fuso: ZONA, passoMinuti: 30, durataMinuti: 30, anticipoMinimoMinuti: 0, prenotabileFinoGiorni: 60,
    adesso: roma('2026-06-01T08:00'), orariAttivita: giorni([{ da: '09:00', a: '11:00' }]),
    operatori: [anna], chiusure: [], occupati: [], ...extra,
  };
}

describe('disponibilità: fasce, durata e passo', () => {
  it('genera gli orari dentro la fascia', () => {
    expect(orariDi(calcolaDisponibilita(base()))).toEqual(['09:00', '09:30', '10:00', '10:30']);
  });
  it('la durata deve stare tutta dentro la fascia', () => {
    expect(orariDi(calcolaDisponibilita(base({ durataMinuti: 60 })))).toEqual(['09:00', '09:30', '10:00']);
  });
  it('rispetta il passo (15 minuti con servizio da 30)', () => {
    expect(orariDi(calcolaDisponibilita(base({ passoMinuti: 15 })))).toEqual(['09:00', '09:15', '09:30', '09:45', '10:00', '10:15', '10:30']);
  });
  it('più fasce (pausa pranzo) e giorno chiuso', () => {
    const orari = giorni([{ da: '09:00', a: '10:00' }, { da: '14:00', a: '15:00' }]);
    orari[0] = { fasce: [] }; // lunedì chiuso
    expect(calcolaDisponibilita(base({ orariAttivita: orari }))).toEqual([]);
    expect(orariDi(calcolaDisponibilita(base({ orariAttivita: orari, data: '2026-06-16' })))).toEqual(['09:00', '09:30', '14:00', '14:30']);
  });
  it('gli orari propri dell\'operatore sostituiscono quelli dell\'attività', () => {
    const op = { ...anna, orari: giorni([{ da: '15:00', a: '16:00' }]) };
    expect(orariDi(calcolaDisponibilita(base({ operatori: [op] })))).toEqual(['15:00', '15:30']);
  });
  it('unisce gli operatori liberi nello stesso orario', () => {
    const r = calcolaDisponibilita(base({ operatori: [anna, bruno] }));
    expect(r[0]?.operatori).toEqual(['a', 'b']);
  });
});

describe('disponibilità: chiusure e prenotazioni', () => {
  it('una chiusura dell\'attività toglie gli orari che la toccano', () => {
    const chiusure = [{ da: roma('2026-06-15T09:30'), a: roma('2026-06-15T10:00'), operatore: null }];
    expect(orariDi(calcolaDisponibilita(base({ chiusure })))).toEqual(['09:00', '10:00', '10:30']);
  });
  it('una chiusura di un solo operatore non tocca gli altri', () => {
    const chiusure = [{ da: roma('2026-06-15T09:00'), a: roma('2026-06-15T11:00'), operatore: 'a' }];
    const r = calcolaDisponibilita(base({ operatori: [anna, bruno], chiusure }));
    expect(r.every((s) => s.operatori.length === 1 && s.operatori[0] === 'b')).toBe(true);
    expect(r).toHaveLength(4);
  });
  it('una prenotazione lunga blocca tutti gli orari che si sovrappongono', () => {
    const occupati = [{ da: roma('2026-06-15T09:30'), a: roma('2026-06-15T10:30'), operatore: 'a' }];
    // 09:30 e 10:00 si sovrappongono alla prenotazione 09:30–10:30
    expect(orariDi(calcolaDisponibilita(base({ durataMinuti: 30, occupati })))).toEqual(['09:00', '10:30']);
  });
  it('la prenotazione di un operatore non blocca l\'altro', () => {
    const occupati = [{ da: roma('2026-06-15T09:00'), a: roma('2026-06-15T09:30'), operatore: 'a' }];
    const r = calcolaDisponibilita(base({ operatori: [anna, bruno], occupati }));
    expect(r[0]?.operatori).toEqual(['b']);
    expect(r[1]?.operatori).toEqual(['a', 'b']);
  });
});

describe('disponibilità: anticipo minimo e orizzonte', () => {
  it('toglie gli orari prima di adesso + anticipo', () => {
    const r = calcolaDisponibilita(base({ adesso: roma('2026-06-15T08:15'), anticipoMinimoMinuti: 90 })); // minimo 09:45
    expect(orariDi(r)).toEqual(['10:00', '10:30']);
  });
  it('un orario esattamente sul limite è prenotabile', () => {
    const r = calcolaDisponibilita(base({ adesso: roma('2026-06-15T08:00'), anticipoMinimoMinuti: 60 }));
    expect(orariDi(r)[0]).toBe('09:00');
  });
  it('oltre prenotabileFinoGiorni non c\'è nulla', () => {
    const adesso = roma('2026-06-15T08:00');
    expect(calcolaDisponibilita(base({ adesso, data: '2026-08-14', prenotabileFinoGiorni: 60 }))).not.toEqual([]); // giorno 60
    expect(calcolaDisponibilita(base({ adesso, data: '2026-08-15', prenotabileFinoGiorni: 60 }))).toEqual([]); // giorno 61
  });
  it('ignoraLimiti (titolare) salta anticipo e orizzonte', () => {
    expect(calcolaDisponibilita(base({ adesso: roma('2026-06-15T10:00'), anticipoMinimoMinuti: 600, ignoraLimiti: true }))).toHaveLength(4);
  });
});

describe('disponibilità: cambio d\'ora legale (Europe/Rome)', () => {
  // 29/03/2026 (domenica): alle 02:00 le lancette vanno a 03:00, il giorno dura 23 ore.
  it('29/03/2026: la fascia 01:00–04:00 vale solo 2 ore reali', () => {
    const r = calcolaDisponibilita(base({ data: '2026-03-29', adesso: roma('2026-03-01T08:00'), orariAttivita: giorni([{ da: '01:00', a: '04:00' }]) }));
    expect(r.map((s) => s.inizio.toISOString())).toEqual([
      '2026-03-29T00:00:00.000Z', '2026-03-29T00:30:00.000Z', '2026-03-29T01:00:00.000Z', '2026-03-29T01:30:00.000Z',
    ]);
  });
  it('29/03/2026: dopo il cambio, 09:00 locale è 07:00 UTC (il giorno prima era 08:00 UTC)', () => {
    const dopo = calcolaDisponibilita(base({ data: '2026-03-29', adesso: roma('2026-03-01T08:00') }));
    const prima = calcolaDisponibilita(base({ data: '2026-03-28', adesso: roma('2026-03-01T08:00') }));
    expect(dopo[0]!.inizio.toISOString()).toBe('2026-03-29T07:00:00.000Z');
    expect(prima[0]!.inizio.toISOString()).toBe('2026-03-28T08:00:00.000Z');
    expect(orariDi(dopo)).toEqual(['09:00', '09:30', '10:00', '10:30']);
  });
  // 25/10/2026 (domenica): alle 03:00 le lancette tornano alle 02:00, il giorno dura 25 ore.
  it('25/10/2026: la fascia 01:00–04:00 vale 4 ore reali', () => {
    const r = calcolaDisponibilita(base({ data: '2026-10-25', adesso: roma('2026-10-01T08:00'), orariAttivita: giorni([{ da: '01:00', a: '04:00' }]) }));
    expect(r).toHaveLength(8);
    expect(r[0]!.inizio.toISOString()).toBe('2026-10-24T23:00:00.000Z');
    expect(r[7]!.inizio.toISOString()).toBe('2026-10-25T02:30:00.000Z');
  });
  it('25/10/2026: una prenotazione nell\'ora ripetuta blocca solo il suo orario reale', () => {
    const occupati = [{ da: new Date('2026-10-25T00:00:00Z'), a: new Date('2026-10-25T00:30:00Z'), operatore: 'a' }]; // 02:00 CEST
    const r = calcolaDisponibilita(base({ data: '2026-10-25', adesso: roma('2026-10-01T08:00'), orariAttivita: giorni([{ da: '01:00', a: '04:00' }]), occupati }));
    expect(r).toHaveLength(7);
    expect(r.some((s) => s.inizio.toISOString() === '2026-10-25T00:00:00.000Z')).toBe(false);
    expect(r.some((s) => s.inizio.toISOString() === '2026-10-25T01:00:00.000Z')).toBe(true); // 02:00 CET, altro orario reale
  });
  it('25/10/2026: 09:00 locale è 08:00 UTC', () => {
    const r = calcolaDisponibilita(base({ data: '2026-10-25', adesso: roma('2026-10-01T08:00') }));
    expect(r[0]!.inizio.toISOString()).toBe('2026-10-25T08:00:00.000Z');
  });
});

describe('scelta operatore e celle', () => {
  it('sceglie chi ha meno prenotazioni quel giorno', () => {
    expect(scegliOperatore([anna, bruno], { a: 3, b: 1 }).id).toBe('b');
  });
  it('a parità, ordine alfabetico', () => {
    expect(scegliOperatore([bruno, anna], {}).id).toBe('a');
    expect(scegliOperatore([bruno, anna], { a: 2, b: 2 }).id).toBe('a');
  });
  it('le celle (ogni 5 minuti) coprono tutto il tempo dalla prenotazione', () => {
    const celle = celleOccupate(new Date('2026-06-15T07:00:00Z'), new Date('2026-06-15T07:15:00Z'));
    expect(celle.map((c) => c.toISOString())).toEqual(['2026-06-15T07:00:00.000Z', '2026-06-15T07:05:00.000Z', '2026-06-15T07:10:00.000Z']);
  });
  it('due prenotazioni sovrapposte condividono almeno una cella anche se non allineate', () => {
    const a = celleOccupate(new Date('2026-06-15T07:00:00Z'), new Date('2026-06-15T07:30:00Z')).map(Number);
    const b = celleOccupate(new Date('2026-06-15T07:20:00Z'), new Date('2026-06-15T07:50:00Z')).map(Number);
    expect(a.some((x) => b.includes(x))).toBe(true);
  });
});

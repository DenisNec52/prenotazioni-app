import mongoose, { type ClientSession } from 'mongoose';
import { Chiusura, Impostazioni, Occupazione, Operatore, Prenotazione, Servizio, Utente } from '../db/modelli.js';
import { hashPassword } from './sessione.js';

export type TipoDemo = 'salone' | 'barbiere';

/**
 * Dati di prova: impostazioni, 2 operatori e il listino.
 * «salone»: parrucchiere Salone Aurora. «barbiere»: barber shop inventato, da mostrare a un cliente come proposta.
 * Con `session` le scritture fanno parte di una transazione (Mongoose vuole `ordered: true` per create() in sessione).
 */
export async function creaDatiDiProva(tipo: TipoDemo = 'salone', session?: ClientSession) {
  const chiuso = { fasce: [] };
  if (tipo === 'barbiere') {
    const giornata = { fasce: [{ da: '09:00', a: '12:30' }, { da: '14:30', a: '19:30' }] };
    const sabato = { fasce: [{ da: '08:30', a: '18:00' }] };
    const orari = [chiuso, giornata, giornata, giornata, giornata, sabato, chiuso]; // un elemento per giorno, da lunedì a domenica: aperto da martedì a sabato
    await Impostazioni.findOneAndUpdate({ _id: 'attivita' }, {
      $set: {
        nome: 'Lama & Pettine', descrizione: 'Barber shop: tagli classici e moderni, sfumature e rasatura con panno caldo.',
        indirizzo: 'Via Esempio 1, Torino', telefono: '+39 011 000 0000', fusoOrario: 'Europe/Rome',
        passoMinuti: 15, anticipoMinimoMinuti: 60, prenotabileFinoGiorni: 30, annullabileFinoMinuti: 180, orari,
        sito: {
          slogan: 'Taglio, barba e niente fretta.',
          chiSiamo: 'Due poltrone, rasoio a mano libera e musica giusta. Prenoti il tuo orario e non aspetti in fila.',
          avviso: '', tema: 'barbiere', instagram: '', piePagina: 'Si accettano anche pagamenti con carta.', demo: true,
        },
      },
    }, { upsert: true, session });
    const [luca, andrea] = await Operatore.create([
      { nome: 'Luca', colore: '#c8312b' },
      { nome: 'Andrea', colore: '#2f6fb0' },
    ], { session, ordered: true });
    const entrambi = [luca!._id, andrea!._id];
    await Servizio.create([
      { nome: 'Taglio', descrizione: 'Taglio a forbice o macchinetta, lavaggio e styling.', durataMinuti: 30, prezzoCent: 1800, operatori: entrambi, ordine: 1 },
      { nome: 'Sfumatura', descrizione: 'Skin fade o sfumatura alta, rifinita a rasoio.', durataMinuti: 45, prezzoCent: 2200, operatori: entrambi, ordine: 2 },
      { nome: 'Barba', descrizione: 'Regolazione e contorno con panno caldo.', durataMinuti: 30, prezzoCent: 1200, operatori: entrambi, ordine: 3 },
      { nome: 'Taglio e barba', descrizione: 'Il servizio completo.', durataMinuti: 60, prezzoCent: 2800, operatori: entrambi, ordine: 4 },
      { nome: 'Rasatura tradizionale', descrizione: 'Rasoio a mano libera, panno caldo e lozione.', durataMinuti: 30, prezzoCent: 1500, operatori: [luca!._id], ordine: 5 },
      { nome: 'Taglio bambino', descrizione: 'Fino a 12 anni.', durataMinuti: 30, prezzoCent: 1300, operatori: [andrea!._id], ordine: 6 },
    ], { session, ordered: true });
    return;
  }
  const giornata = { fasce: [{ da: '09:00', a: '13:00' }, { da: '14:30', a: '19:00' }] };
  const orari = [chiuso, giornata, giornata, giornata, giornata, { fasce: [{ da: '09:00', a: '17:00' }] }, chiuso]; // un elemento per giorno, da lunedì a domenica: aperto da martedì a sabato

  await Impostazioni.findOneAndUpdate({ _id: 'attivita' }, {
    $set: {
      nome: 'Salone Aurora', descrizione: 'Taglio, colore e trattamenti nel cuore della città.',
      indirizzo: 'Via Roma 12, 00100 Roma', telefono: '+39 06 1234567', fusoOrario: 'Europe/Rome',
      passoMinuti: 15, anticipoMinimoMinuti: 120, prenotabileFinoGiorni: 60, annullabileFinoMinuti: 1440, orari,
      sito: {
        slogan: 'Capelli fatti con calma, da chi li conosce.',
        chiSiamo: 'Siamo Giulia e Marco. Dal 2009 tagliamo, coloriamo e consigliamo in una bottega piccola, senza fretta: un cliente alla volta per ognuno di noi.',
        avviso: '', tema: 'terra', instagram: '', piePagina: 'Parcheggio gratuito in Piazza Verdi, a due passi.', demo: false,
      },
    },
  }, { upsert: true, session });

  const [giulia, marco] = await Operatore.create([
    { nome: 'Giulia', colore: '#e11d48' },
    { nome: 'Marco', colore: '#2563eb' },
  ], { session, ordered: true });
  const entrambi = [giulia!._id, marco!._id];
  await Servizio.create([
    { nome: 'Taglio donna', descrizione: 'Shampoo, taglio e piega.', durataMinuti: 60, prezzoCent: 3500, operatori: entrambi, ordine: 1 },
    { nome: 'Taglio uomo', descrizione: 'Taglio e rifinitura.', durataMinuti: 30, prezzoCent: 1800, operatori: entrambi, ordine: 2 },
    { nome: 'Piega', descrizione: 'Lavaggio e piega.', durataMinuti: 45, prezzoCent: 2500, operatori: [giulia!._id], ordine: 3 },
    { nome: 'Colore', descrizione: 'Colorazione completa con trattamento.', durataMinuti: 90, prezzoCent: 6500, operatori: [giulia!._id], ordine: 4 },
    { nome: 'Barba', descrizione: 'Regolazione barba con panno caldo.', durataMinuti: 30, prezzoCent: 1500, operatori: [marco!._id], ordine: 5 },
  ], { session, ordered: true });
}

export interface OpzioniPrimoAvvio {
  titolareEmail?: string;
  titolarePassword?: string;
  titolareNome?: string;
  /** false = nessun dato di prova. */
  datiDiProva: false | TipoDemo;
}

/**
 * Prepara un database nuovo all'avvio del server, così su Render non servono comandi a mano:
 * crea il titolare solo se non ne esiste nessuno e i dati di prova solo se il listino è vuoto.
 * Non modifica mai dati già presenti.
 */
export async function primoAvvio(o: OpzioniPrimoAvvio): Promise<string[]> {
  const fatto: string[] = [];
  if (o.titolareEmail && o.titolarePassword && !(await Utente.exists({ ruolo: 'titolare', eliminatoIl: null }))) {
    const email = o.titolareEmail.trim().toLowerCase();
    if (!(await Utente.exists({ email, eliminatoIl: null }))) {
      await Utente.create({ email, nome: o.titolareNome || 'Titolare', passwordHash: await hashPassword(o.titolarePassword), ruolo: 'titolare' });
      fatto.push('titolare creato');
    }
  }
  if (o.datiDiProva && !(await Servizio.exists({}))) {
    await creaDatiDiProva(o.datiDiProva);
    fatto.push('dati di prova creati');
  }
  return fatto;
}

/**
 * Gestione → Sito → «Modelli pronti»: sostituisce impostazioni, operatori, servizi, chiusure e prenotazioni
 * con quelli del modello scelto, tutto insieme o niente. Gli account (titolare e clienti) restano.
 */
export async function applicaModello(tipo: TipoDemo) {
  await mongoose.connection.transaction(async (session) => {
    for (const m of [Occupazione, Prenotazione, Chiusura, Servizio, Operatore] as (typeof Servizio)[]) {
      await m.deleteMany({}, { session });
    }
    await creaDatiDiProva(tipo, session);
  });
}

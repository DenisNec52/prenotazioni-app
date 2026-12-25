import { Router, type RequestHandler } from 'express';
import { richiediAccesso, richiediRuolo } from '../../middleware/auth.js';
import { routerServizi, routerOperatori } from './catalogo.js';
import { routerChiusure } from './chiusure.js';
import { routerGestione } from './gestione.js';
import { routerLavoriAdmin } from '../lavori.js';
import { routerNotifiche } from './notifiche.js';
import { routerPrenotazioniAdmin } from './prenotazioni.js';

export function routerAdmin(limiteScritture: RequestHandler) {
  const r = Router();
  // Ogni rotta qui sotto richiede sessione e ruolo titolare.
  r.use(richiediAccesso, richiediRuolo('titolare'), limiteScritture);
  r.use('/servizi', routerServizi());
  r.use('/operatori', routerOperatori());
  r.use('/chiusure', routerChiusure());
  r.use('/lavori', routerLavoriAdmin()); // foto della galleria
  r.use('/notifiche', routerNotifiche()); // avvisi sul telefono
  r.use(routerPrenotazioniAdmin()); // riepilogo, agenda, prenotazioni
  r.use(routerGestione()); // impostazioni, clienti, esporta, ripristina
  return r;
}

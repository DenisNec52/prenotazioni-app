import type { ClientSession } from 'mongoose';
import { Impostazioni, type IImpostazioni, type ISito } from '../db/modelli.js';
import { ORARI_PREDEFINITI } from './orari.js';

/** Documento unico (_id 'attivita'), creato con valori di partenza alla prima lettura. */
export async function caricaImpostazioni(session?: ClientSession): Promise<IImpostazioni> {
  const doc = await Impostazioni.findOneAndUpdate(
    { _id: 'attivita' },
    { $setOnInsert: { orari: ORARI_PREDEFINITI } },
    { upsert: true, returnDocument: 'after', session, lean: true, setDefaultsOnInsert: true },
  );
  // I documenti salvati prima dei campi «sito» non li hanno: si completano con i valori di partenza.
  const i = doc as IImpostazioni;
  return { ...i, sito: { ...SITO_VUOTO, ...i.sito } };
}

export const SITO_VUOTO: ISito = { slogan: '', chiSiamo: '', avviso: '', tema: 'terra', instagram: '', piePagina: '', demo: false };

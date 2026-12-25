import { Schema, model, type Types } from 'mongoose';

export interface Fascia { da: string; a: string }
export interface Giorno { fasce: Fascia[] }
/** 7 giorni, indice 0 = lunedì … 6 = domenica. */
export type Orari = Giorno[];

const fasciaSchema = new Schema<Fascia>({ da: { type: String, required: true }, a: { type: String, required: true } }, { _id: false });
const giornoSchema = new Schema<Giorno>({ fasce: { type: [fasciaSchema], default: [] } }, { _id: false });

// ---------- Utente ----------
export interface IUtente {
  _id: Types.ObjectId;
  email: string;
  passwordHash: string;
  nome: string;
  telefono: string | null;
  ruolo: 'cliente' | 'titolare';
  /** Aumenta a ogni cambio password o «esci da tutti i dispositivi»: i cookie con la versione vecchia non valgono più. */
  versioneSessione: number;
  eliminatoIl: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
const utenteSchema = new Schema<IUtente>({
  email: { type: String, required: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  nome: { type: String, required: true, trim: true },
  telefono: { type: String, default: null },
  ruolo: { type: String, enum: ['cliente', 'titolare'], default: 'cliente', required: true },
  versioneSessione: { type: Number, default: 0 },
  eliminatoIl: { type: Date, default: null },
}, { timestamps: true });
// Unica solo tra gli account non eliminati: chi cancella l'account può riregistrarsi.
utenteSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { eliminatoIl: { $type: 'null' } } });
utenteSchema.index({ ruolo: 1, eliminatoIl: 1, nome: 1 });
export const Utente = model<IUtente>('Utente', utenteSchema);

// ---------- Impostazioni (documento unico) ----------
export interface IImpostazioni {
  _id: string;
  nome: string;
  descrizione: string;
  indirizzo: string;
  telefono: string;
  fusoOrario: string;
  passoMinuti: number;
  anticipoMinimoMinuti: number;
  prenotabileFinoGiorni: number;
  annullabileFinoMinuti: number;
  orari: Orari;
  sito: ISito;
  createdAt: Date;
  updatedAt: Date;
}
/** Testi e aspetto del sito pubblico, modificabili dal titolare in Gestione → Sito. */
export const TEMI = ['terra', 'salvia', 'notte', 'cipria', 'barbiere'] as const;
export interface ISito {
  slogan: string;
  chiSiamo: string;
  avviso: string;
  tema: (typeof TEMI)[number];
  instagram: string;
  piePagina: string;
  /** Sito di prova da mostrare a un cliente: avviso fisso e niente indicizzazione su Google. */
  demo: boolean;
}
const sitoSchema = new Schema<ISito>({
  slogan: { type: String, default: '' },
  chiSiamo: { type: String, default: '' },
  avviso: { type: String, default: '' },
  tema: { type: String, enum: TEMI, default: 'terra' },
  instagram: { type: String, default: '' },
  piePagina: { type: String, default: '' },
  demo: { type: Boolean, default: false },
}, { _id: false });
const impostazioniSchema = new Schema<IImpostazioni>({
  _id: { type: String },
  nome: { type: String, default: 'La mia attività' },
  descrizione: { type: String, default: '' },
  indirizzo: { type: String, default: '' },
  telefono: { type: String, default: '' },
  fusoOrario: { type: String, default: 'Europe/Rome' },
  passoMinuti: { type: Number, default: 15 },
  anticipoMinimoMinuti: { type: Number, default: 120 },
  prenotabileFinoGiorni: { type: Number, default: 60 },
  annullabileFinoMinuti: { type: Number, default: 1440 },
  orari: { type: [giornoSchema], default: [] },
  sito: { type: sitoSchema, default: () => ({}) },
}, { timestamps: true });
export const Impostazioni = model<IImpostazioni>('Impostazioni', impostazioniSchema);

// ---------- Operatore ----------
export interface IOperatore {
  _id: Types.ObjectId;
  nome: string;
  colore: string;
  orari: Orari | null;
  attivo: boolean;
  eliminatoIl: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
const operatoreSchema = new Schema<IOperatore>({
  nome: { type: String, required: true, trim: true },
  colore: { type: String, required: true },
  orari: { type: [giornoSchema], default: null }, // null = orari dell'attività
  attivo: { type: Boolean, default: true },
  eliminatoIl: { type: Date, default: null },
}, { timestamps: true });
operatoreSchema.index({ eliminatoIl: 1, nome: 1 });
export const Operatore = model<IOperatore>('Operatore', operatoreSchema);

// ---------- Servizio ----------
export interface IServizio {
  _id: Types.ObjectId;
  nome: string;
  descrizione: string;
  durataMinuti: number;
  prezzoCent: number;
  operatori: Types.ObjectId[];
  attivo: boolean;
  ordine: number;
  eliminatoIl: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
const servizioSchema = new Schema<IServizio>({
  nome: { type: String, required: true, trim: true },
  descrizione: { type: String, default: '' },
  durataMinuti: { type: Number, required: true },
  prezzoCent: { type: Number, required: true },
  operatori: { type: [Schema.Types.ObjectId], default: [] },
  attivo: { type: Boolean, default: true },
  ordine: { type: Number, default: 0 },
  eliminatoIl: { type: Date, default: null },
}, { timestamps: true });
servizioSchema.index({ eliminatoIl: 1, attivo: 1, ordine: 1 });
servizioSchema.index({ operatori: 1 });
export const Servizio = model<IServizio>('Servizio', servizioSchema);

// ---------- Chiusura ----------
export interface IChiusura {
  _id: Types.ObjectId;
  da: Date;
  a: Date;
  operatore: Types.ObjectId | null;
  motivo: string;
  createdAt: Date;
  updatedAt: Date;
}
const chiusuraSchema = new Schema<IChiusura>({
  da: { type: Date, required: true },
  a: { type: Date, required: true },
  operatore: { type: Schema.Types.ObjectId, default: null },
  motivo: { type: String, default: '' },
}, { timestamps: true });
chiusuraSchema.index({ a: 1, da: 1 });
export const Chiusura = model<IChiusura>('Chiusura', chiusuraSchema);

// ---------- Prenotazione ----------
export const STATI = ['confermata', 'annullata', 'completata', 'assente'] as const;
export type Stato = (typeof STATI)[number];
export interface IPrenotazione {
  _id: Types.ObjectId;
  cliente: Types.ObjectId | null;
  ospite: { nome: string; telefono: string } | null;
  servizio: Types.ObjectId;
  operatore: Types.ObjectId;
  inizio: Date;
  fine: Date;
  stato: Stato;
  note: string;
  // Fotografia al momento della prenotazione: prezzi e nomi non cambiano se il listino cambia.
  copia: { nomeServizio: string; prezzoCent: number; durataMinuti: number; nomeOperatore: string };
  /** Servizi aggiunti al principale nello stesso appuntamento (es. un trattamento in più). La copia ha già i totali. */
  extra: { servizio: Types.ObjectId; nomeServizio: string; prezzoCent: number; durataMinuti: number }[];
  annullataIl: Date | null;
  annullataDa: 'cliente' | 'titolare' | null;
  createdAt: Date;
  updatedAt: Date;
}
const ospiteSchema = new Schema({ nome: { type: String, required: true }, telefono: { type: String, default: '' } }, { _id: false });
const copiaSchema = new Schema({
  nomeServizio: { type: String, required: true },
  prezzoCent: { type: Number, required: true },
  durataMinuti: { type: Number, required: true },
  nomeOperatore: { type: String, required: true },
}, { _id: false });
// Servizio aggiuntivo in un appuntamento: id del servizio, nome, prezzo e durata al momento della prenotazione.
const extraSchema = new Schema({
  servizio: { type: Schema.Types.ObjectId, required: true },
  nomeServizio: { type: String, required: true },
  prezzoCent: { type: Number, required: true },
  durataMinuti: { type: Number, required: true },
}, { _id: false });
const prenotazioneSchema = new Schema<IPrenotazione>({
  cliente: { type: Schema.Types.ObjectId, default: null },
  ospite: { type: ospiteSchema, default: null },
  servizio: { type: Schema.Types.ObjectId, required: true },
  operatore: { type: Schema.Types.ObjectId, required: true },
  inizio: { type: Date, required: true },
  fine: { type: Date, required: true },
  stato: { type: String, enum: STATI, default: 'confermata', required: true },
  note: { type: String, default: '', maxlength: 500 },
  copia: { type: copiaSchema, required: true },
  extra: { type: [extraSchema], default: [] },
  annullataIl: { type: Date, default: null },
  annullataDa: { type: String, enum: ['cliente', 'titolare', null], default: null },
}, { timestamps: true });
prenotazioneSchema.index({ operatore: 1, inizio: 1 });
prenotazioneSchema.index({ cliente: 1, inizio: -1 });
prenotazioneSchema.index({ stato: 1, inizio: 1 });
prenotazioneSchema.index({ 'ospite.telefono': 1, inizio: 1 }, { partialFilterExpression: { ospite: { $type: 'object' } } }); // limite per numero WhatsApp
prenotazioneSchema.index({ servizio: 1, inizio: 1 });
export const Prenotazione = model<IPrenotazione>('Prenotazione', prenotazioneSchema);

// ---------- Occupazione (blocco anti-doppione) ----------
export interface IOccupazione {
  _id: Types.ObjectId;
  operatore: Types.ObjectId;
  slot: Date;
  prenotazione: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
const occupazioneSchema = new Schema<IOccupazione>({
  operatore: { type: Schema.Types.ObjectId, required: true },
  slot: { type: Date, required: true },
  prenotazione: { type: Schema.Types.ObjectId, required: true },
}, { timestamps: true });
// Il cuore della sicurezza contro i doppioni: due prenotazioni non possono occupare lo stesso slot.
occupazioneSchema.index({ operatore: 1, slot: 1 }, { unique: true });
occupazioneSchema.index({ prenotazione: 1 });
export const Occupazione = model<IOccupazione>('Occupazione', occupazioneSchema);

export const isObjectId = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v);

// ---------- WhatsApp ----------
/** Conversazione in corso con un numero: a che passo è e cosa ha scelto. Scade da sola (indice TTL). */
export const PASSI_WHATSAPP = ['servizio', 'operatore', 'giorno', 'orario', 'conferma'] as const;
export interface IConversazioneWhatsapp {
  _id: string; // numero in formato internazionale, solo cifre
  passo: (typeof PASSI_WHATSAPP)[number];
  servizio: string | null;
  operatore: string | null; // null = chi è libero
  scelte: string[]; // le opzioni mostrate nell'ultimo elenco numerato (id, date o istanti ISO)
  inizio: Date | null;
  scadeIl: Date;
  createdAt: Date;
  updatedAt: Date;
}
const conversazioneSchema = new Schema<IConversazioneWhatsapp>({
  _id: { type: String },
  passo: { type: String, enum: PASSI_WHATSAPP, required: true },
  servizio: { type: String, default: null },
  operatore: { type: String, default: null },
  scelte: { type: [String], default: [] },
  inizio: { type: Date, default: null },
  scadeIl: { type: Date, required: true },
}, { timestamps: true });
// Indice TTL: Mongo cancella da solo la conversazione dopo scadeIl (niente dati vecchi in giro).
conversazioneSchema.index({ scadeIl: 1 }, { expireAfterSeconds: 0 });
export const ConversazioneWhatsapp = model<IConversazioneWhatsapp>('ConversazioneWhatsapp', conversazioneSchema);

/** Id dei messaggi già gestiti: Meta può rimandare lo stesso messaggio, non va gestito due volte. */
const messaggioWhatsappSchema = new Schema({ _id: { type: String }, createdAt: { type: Date, default: Date.now } });
messaggioWhatsappSchema.index({ createdAt: 1 }, { expireAfterSeconds: 3 * 24 * 3600 });
export const MessaggioWhatsapp = model('MessaggioWhatsapp', messaggioWhatsappSchema);

/** Un telefono (o computer) dove la titolare ha attivato le notifiche. L'endpoint è l'indirizzo del servizio push del telefono. */
export interface IIscrizionePush {
  utente: Types.ObjectId;
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt: Date;
  updatedAt: Date;
}
const iscrizionePushSchema = new Schema<IIscrizionePush>({
  utente: { type: Schema.Types.ObjectId, ref: 'Utente', required: true },
  endpoint: { type: String, required: true },
  p256dh: { type: String, required: true },
  auth: { type: String, required: true },
}, { timestamps: true });
iscrizionePushSchema.index({ endpoint: 1 }, { unique: true });
iscrizionePushSchema.index({ utente: 1, updatedAt: -1 });
export const IscrizionePush = model<IIscrizionePush>('IscrizionePush', iscrizionePushSchema);

/** Chiavi VAPID generate al primo uso, se non sono nelle variabili d'ambiente. Un solo documento. */
export interface IChiaviPush { _id: string; pubblica: string; privata: string; createdAt: Date; updatedAt: Date }
const chiaviPushSchema = new Schema<IChiaviPush>({
  _id: { type: String, required: true },
  pubblica: { type: String, required: true },
  privata: { type: String, required: true },
}, { timestamps: true });
export const ChiaviPush = model<IChiaviPush>('ChiaviPush', chiaviPushSchema);

// ---------- Foto dei lavori (galleria del sito) ----------
/** Foto caricate dal titolare in Gestione → Sito. Poche e già rimpicciolite dal browser: stanno nel DB, niente disco. */
export const TIPI_FOTO = ['image/jpeg', 'image/webp', 'image/png'] as const;
export const MAX_FOTO = 12;
export const MAX_BYTE_FOTO = 500 * 1024;
/** Foto tolte che si tengono per poterle recuperare; le più vecchie oltre questo numero si cancellano davvero. */
export const MAX_FOTO_TOLTE = 12;
export interface IFotoLavoro {
  _id: Types.ObjectId;
  dati: Buffer;
  tipo: (typeof TIPI_FOTO)[number];
  alt: string;
  ordine: number;
  eliminatoIl: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
// Il contenuto lo controlla la rotta (tipoDaiByte), non lo schema.
const fotoLavoroSchema = new Schema<IFotoLavoro>({
  dati: { type: Buffer, required: true },
  tipo: { type: String, enum: TIPI_FOTO, required: true },
  alt: { type: String, default: '', maxlength: 200 },
  ordine: { type: Number, default: 0 },
  eliminatoIl: { type: Date, default: null },
}, { timestamps: true });
fotoLavoroSchema.index({ eliminatoIl: 1, ordine: 1 });
export const FotoLavoro = model<IFotoLavoro>('FotoLavoro', fotoLavoroSchema);

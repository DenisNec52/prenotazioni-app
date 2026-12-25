import { timingSafeEqual } from 'node:crypto';
import express, { Router, type RequestHandler } from 'express';
import { MessaggioWhatsapp } from '../db/modelli.js';
import { isDuplicato } from '../lib/http.js';
import { rispondi } from '../lib/whatsapp/conversazione.js';
import { firmaValida, messaggiDalWebhook, type InviaWhatsapp } from '../lib/whatsapp/meta.js';

export interface OpzioniWhatsapp {
  verifyToken: string;
  appSecret: string;
  invia: InviaWhatsapp;
}

// Confronta due stringhe in modo sicuro, evitando attacchi basati su timing.
const uguali = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Webhook della Cloud API di Meta. Montato solo se WhatsApp è acceso (vedi server.ts):
 * da spento queste rotte non esistono e rispondono 404.
 */
export function routerWhatsapp(o: OpzioniWhatsapp, limite: RequestHandler) {
  const r = Router();

  // Verifica una tantum quando si registra il webhook su Meta: si rimanda la «challenge» solo col nostro token.
  r.get('/webhook', limite, (req, res) => {
    const { 'hub.mode': modo, 'hub.verify_token': token, 'hub.challenge': sfida } = req.query;
    if (modo === 'subscribe' && typeof token === 'string' && uguali(token, o.verifyToken)
      && typeof sfida === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(sfida)) {
      return res.type('text/plain').send(sfida);
    }
    res.sendStatus(403);
  });

  // Corpo grezzo: la firma si controlla sui byte ricevuti. Il parser JSON globale salta questo percorso (app.ts).
  r.post('/webhook', limite, express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    const corpo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!firmaValida(corpo, req.get('x-hub-signature-256'), o.appSecret)) return res.sendStatus(401);
    let json: unknown;
    try {
      json = JSON.parse(corpo.toString('utf8'));
    } catch {
      return res.sendStatus(200); // firmato ma illeggibile: inutile farlo rimandare a Meta
    }
    for (const m of messaggiDalWebhook(json)) {
      try {
        await MessaggioWhatsapp.create({ _id: m.id });
      } catch (e) {
        if (isDuplicato(e)) continue; // già gestito: Meta l'ha rimandato
        throw e;
      }
      try {
        await o.invia(m.da, await rispondi(m.da, m.nome, m.testo));
      } catch (e) {
        // Nel log niente testo del messaggio né numero: sono dati del cliente.
        console.error('[whatsapp] messaggio non gestito:', (e as Error).message);
      }
    }
    res.sendStatus(200);
  });

  return r;
}

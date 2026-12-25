import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

/**
 * Controlla l'header X-Hub-Signature-256 («sha256=<hex>»): HMAC del corpo grezzo con l'App Secret di Meta.
 * Va calcolato sui byte ricevuti, non sul JSON rielaborato (cambierebbe la firma).
 */
export function firmaValida(corpo: Buffer, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith('sha256=') || !appSecret) return false;
  const attesa = createHmac('sha256', appSecret).update(corpo).digest();
  const ricevuta = Buffer.from(header.slice('sha256='.length), 'hex');
  return ricevuta.length === attesa.length && timingSafeEqual(ricevuta, attesa);
}

/** Invia un messaggio di testo a un numero (solo cifre, formato internazionale). */
export type InviaWhatsapp = (a: string, testo: string) => Promise<void>;

/** Invio reale con la Cloud API di Meta. Il token non finisce mai nei log. */
export function creaInvioMeta(o: { token: string; phoneNumberId: string; versione?: string }): InviaWhatsapp {
  const url = `https://graph.facebook.com/${o.versione ?? 'v26.0'}/${o.phoneNumberId}/messages`;
  return async (a, testo) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${o.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: a, type: 'text', text: { body: testo.slice(0, 4096) } }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`WhatsApp: invio non riuscito (HTTP ${r.status})`);
  };
}

/** Solo i campi che usiamo del webhook «messages»; il resto viene ignorato. */
const schemaWebhook = z.object({
  entry: z.array(z.object({
    changes: z.array(z.object({
      field: z.string(),
      value: z.object({
        contacts: z.array(z.object({ wa_id: z.string(), profile: z.object({ name: z.string() }).partial().optional() })).optional(),
        messages: z.array(z.object({
          id: z.string().min(1).max(200),
          from: z.string().regex(/^\d{6,15}$/),
          type: z.string(),
          text: z.object({ body: z.string().max(4096) }).optional(),
        })).optional(),
      }),
    })),
  })),
});

// Definisce un messaggio ricevuto da WhatsApp: contiene l'ID, il numero di telefono, il nome del mittente e il testo (se presente).
export interface MessaggioRicevuto { id: string; da: string; nome: string; testo: string | null }

/** Estrae i messaggi dal corpo di un webhook. Un corpo che non riconosciamo dà un elenco vuoto. */
export function messaggiDalWebhook(corpo: unknown): MessaggioRicevuto[] {
  const p = schemaWebhook.safeParse(corpo);
  if (!p.success) return [];
  const out: MessaggioRicevuto[] = [];
  for (const e of p.data.entry) {
    for (const c of e.changes) {
      if (c.field !== 'messages') continue;
      const nomi = new Map((c.value.contacts ?? []).map((k) => [k.wa_id, k.profile?.name ?? '']));
      for (const m of c.value.messages ?? []) {
        const nome = (nomi.get(m.from) ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
        out.push({ id: m.id, da: m.from, nome: nome || 'Cliente WhatsApp', testo: m.type === 'text' ? (m.text?.body ?? '') : null });
      }
    }
  }
  return out;
}

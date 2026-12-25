import { z } from 'zod';
import type { Orari } from '../db/modelli.js';

const ora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Ora non valida (HH:mm)');
const fascia = z.object({ da: ora, a: ora }).refine((f) => f.da < f.a, 'Una fascia deve finire dopo l\'inizio');
const giorno = z.object({ fasce: z.array(fascia).max(6) }).superRefine((g, ctx) => {
  // Fasce ordinate e non sovrapposte (le stringhe HH:mm si confrontano come testo).
  for (let i = 1; i < g.fasce.length; i++) {
    if (g.fasce[i]!.da < g.fasce[i - 1]!.a) {
      ctx.addIssue({ code: 'custom', message: 'Le fasce devono essere in ordine e non sovrapposte' });
      return;
    }
  }
});
export const orariSchema = z.array(giorno).length(7, 'Servono 7 giorni (lunedì…domenica)');

const feriale = { fasce: [{ da: '09:00', a: '13:00' }, { da: '14:00', a: '18:00' }] };
export const ORARI_PREDEFINITI: Orari = [feriale, feriale, feriale, feriale, feriale, { fasce: [] }, { fasce: [] }];

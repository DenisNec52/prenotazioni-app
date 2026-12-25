import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { isProd } from '../env.js';
import { HttpError } from '../lib/http.js';
import { erroreZod } from '../lib/validazione.js';

export function gestoreErrori(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) err = erroreZod(err);
  if (err instanceof HttpError) {
    return res.status(err.status).json({ errore: err.message, ...err.extra });
  }
  if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ errore: 'Dati non validi' });
  }
  // Errori di body-parser (JSON malformato, corpo troppo grande...).
  const status = (err as { status?: number })?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    const messaggio = status === 413 ? 'Richiesta troppo grande' : status === 400 ? 'JSON non valido' : 'Richiesta non valida';
    return res.status(status).json({ errore: messaggio });
  }
  // Nei log solo metodo, percorso e stack: mai body, cookie o header (password, token).
  console.error(`[errore] ${req.method} ${req.path}`, isProd ? (err as Error)?.stack ?? String(err) : err);
  res.status(500).json({ errore: 'Errore interno del server' });
}

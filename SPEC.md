# Prenotazioni — specifica (scritta dal direttore, da seguire alla lettera)

App per prenotare appuntamenti in UNA attività (parrucchiere, palestra, studio medico).
Il cliente sceglie servizio → operatore (facoltativo) → giorno → orario e conferma.
Il titolare gestisce agenda, servizi, operatori, orari, chiusure, clienti e backup.
UI e messaggi d'errore in **italiano**. Valuta: euro, importi in centesimi interi.

## Struttura (npm workspaces, come `../macelleria-vetrine`)
```
prenotazioni/
  package.json            workspaces apps/api, apps/web; script dev:api, dev:web, build, test, typecheck, prepare (attiva hook)
  .env.example            solo nomi, nessun valore vero
  .githooks/pre-commit    controlla-segreti + lint web
  .githooks/pre-push      typecheck + test + npm audit (solo avviso)
  scripts/                attiva-hook.mjs, controlla-segreti.mjs (copiati da macelleria-vetrine)
  apps/api                Express 5 + TypeScript + Mongoose 9 + zod 4 + argon2 + jsonwebtoken + helmet + express-rate-limit + luxon
  apps/web                React 19 + Vite + react-router + Tailwind 4, TypeScript, oxlint, vitest
```
Riferimento di stile e sicurezza: `../macelleria-vetrine/apps/api/src/{env.ts,app.ts,lib/session.ts,lib/password.ts,middleware/security.ts,middleware/error.ts,middleware/auth.ts,db/mongo.ts}` e `tests/global-setup.ts`. Riusa quei pattern (leggili, adattali, non copiarli alla cieca).

## Regole base (obbligatorie)
- Ogni input del server validato con **zod** (body, query, params). Mai fidarsi del client. Errori → `{ errore: string, campi?: Record<string,string> }`, status corretto (400/401/403/404/409/429).
- Segreti solo da env (`JWT_SECRET` ≥ 32 caratteri, `MONGODB_URI`, `ALLOWED_ORIGINS`), validati all'avvio in `env.ts`. Mai nei log. `.env.example` senza valori.
- Password con **argon2id**. Sessione JWT in cookie `httpOnly`, `secure` in produzione, `sameSite: 'lax'`, 7 giorni. Logout cancella il cookie.
- helmet, CORS con lista `ALLOWED_ORIGINS`, `express.json({ limit: '100kb' })`, `trust proxy` 1.
- Rate limit: accesso/registrazione 10 ogni 15 min per IP; creazione prenotazioni 20 l'ora per utente; scritture admin 300 ogni 15 min.
- Ogni rotta non pubblica richiede sessione; rotte `/api/admin/*` richiedono ruolo `titolare`.
- Liste **sempre paginate**: query `pagina` (≥1, default 1), `perPagina` (1–100, default 20). Risposta `{ elementi: T[], totale: number, pagina: number, perPagina: number }`.
- Indici su ogni campo filtrato/ordinato. Proiezioni: restituisci solo i campi che servono. Nessun N+1 (usa `$in` / populate mirato).
- Tutti i modelli con `timestamps: true` (createdAt/updatedAt). **Soft delete** (`eliminatoIl: Date|null`) per Utente, Servizio, Operatore. Le query normali escludono gli eliminati.
- Più scritture che devono riuscire insieme → **transazione** Mongo (sessione). I test usano `MongoMemoryReplSet` per poterle usare.
- Export dei dati (cliente: i suoi; titolare: tutto) e backup/ripristino **testati**.
- Fuso orario attività: `Europe/Rome` (da impostazioni). In DB le date sono UTC. Calcoli di orari con **luxon**.

## Modelli (Mongoose)
- **Utente** `{ email (unique, lowercase), passwordHash, nome, telefono?, ruolo: 'cliente'|'titolare', eliminatoIl }`. Indice unico su email (parziale: solo non eliminati).
- **Impostazioni** (documento unico, `_id: 'attivita'`) `{ nome, descrizione, indirizzo, telefono, fusoOrario: 'Europe/Rome', passoMinuti: 15, anticipoMinimoMinuti: 120, prenotabileFinoGiorni: 60, annullabileFinoMinuti: 1440, orari: Orari }`
  - `Orari` = array di 7 elementi (indice 0 = lunedì … 6 = domenica), ognuno `{ fasce: { da: 'HH:mm', a: 'HH:mm' }[] }` (vuoto = chiuso). Fasce ordinate, non sovrapposte, da < a.
- **Operatore** `{ nome, colore ('#rrggbb'), orari: Orari | null (null = orari dell'attività), attivo: boolean, eliminatoIl }`
- **Servizio** `{ nome, descrizione, durataMinuti (5–480, multiplo di passoMinuti), prezzoCent (≥0), operatori: ObjectId[] (≥1), attivo, ordine: number, eliminatoIl }`
- **Chiusura** `{ da: Date, a: Date, operatore: ObjectId|null (null = tutta l'attività), motivo }` — ferie, festivi, pause. Indice `{ a: 1, da: 1 }`.
- **Prenotazione** `{ cliente: ObjectId|null, ospite: { nome, telefono }|null (prenotazione inserita dal titolare per chi non ha account), servizio, operatore, inizio: Date, fine: Date, stato: 'confermata'|'annullata'|'completata'|'assente', note (≤500), copia: { nomeServizio, prezzoCent, durataMinuti, nomeOperatore }, annullataIl, annullataDa: 'cliente'|'titolare'|null }`. Indici: `{ operatore:1, inizio:1 }`, `{ cliente:1, inizio:-1 }`, `{ stato:1, inizio:1 }`.
- **Occupazione** (blocco anti-doppione) `{ operatore, slot: Date, prenotazione }` con **indice unico `{ operatore:1, slot:1 }`**. Una riga per ogni cella di 5 minuti coperta dalla prenotazione (griglia fissa, indipendente da `passoMinuti` e dagli orari di apertura). Creata nella stessa transazione della prenotazione; cancellata quando la prenotazione è annullata. Così due clienti non possono mai prendere lo stesso orario, anche in contemporanea (errore duplicato → 409 «Orario appena preso da un altro cliente, scegline un altro»).

## Disponibilità (cuore dell'app, `lib/disponibilita.ts`, funzione pura + test)
Per (servizio, data `YYYY-MM-DD`, operatore facoltativo):
1. Operatori candidati = quelli del servizio, attivi, non eliminati (filtrati se l'operatore è indicato).
2. Per ognuno: fasce del giorno (orari operatore o attività) nel fuso dell'attività → intervalli UTC.
3. Togli chiusure (attività e operatore) e prenotazioni `confermata` dell'operatore.
4. Orari di inizio possibili ogni `passoMinuti`, dove `[inizio, inizio+durata)` sta tutto in un intervallo libero.
5. Togli inizi prima di `adesso + anticipoMinimoMinuti` e giorni oltre `prenotabileFinoGiorni`.
6. Risultato: `{ inizio: ISO, operatori: id[] }[]` ordinato per orario. Se il cliente non sceglie l'operatore, alla prenotazione si assegna quello libero con **meno prenotazioni quel giorno** (pari → ordine alfabetico).
Attenzione ai cambi d'ora legale (test con 29/03/2026 e 25/10/2026).

## API (prefisso `/api`, JSON)
Salute: `GET /api/salute` → `{ ok: true }`.

Accesso
- `POST /auth/registrati` `{ email, password (8–128), nome (1–80), telefono? }` → 201 `Utente pubblico` + cookie. Email già usata → 409.
- `POST /auth/accedi` `{ email, password }` → `Utente pubblico` + cookie. Errore generico 401 «Email o password errati».
- `POST /auth/esci` → 204. `GET /auth/io` → `Utente pubblico` o 401.
- `Utente pubblico` = `{ id, email, nome, telefono, ruolo }`.

Pubblico
- `GET /pubblico/attivita` → `{ nome, descrizione, indirizzo, telefono, orari, passoMinuti, annullabileFinoMinuti, prenotabileFinoGiorni }`
- `GET /pubblico/servizi` → `{ id, nome, descrizione, durataMinuti, prezzoCent, operatori: { id, nome, colore }[] }[]` (solo attivi, per `ordine`)
- `GET /pubblico/disponibilita?servizio=ID&data=YYYY-MM-DD&operatore=ID?` → `{ data, orari: { inizio, operatori: string[] }[] }`
- `GET /pubblico/giorni?servizio=ID&mese=YYYY-MM&operatore=ID?` → `{ giorni: { data, liberi: number }[] }` (per colorare il calendario)

Cliente (sessione)
- `GET /mie/prenotazioni?quando=future|passate&pagina&perPagina` → pagina di `Prenotazione vista`
- `POST /mie/prenotazioni` `{ servizio, operatore?, inizio (ISO), note? }` → 201 `Prenotazione vista`. Ricontrolla la disponibilità sul server.
- `POST /mie/prenotazioni/:id/annulla` → `Prenotazione vista`. Solo se sua, `confermata`, e mancano più di `annullabileFinoMinuti` (altrimenti 409 con messaggio «Troppo tardi per annullare online: chiama l'attività»).
- `GET /mie/esporta` → JSON con profilo e tutte le sue prenotazioni (download).
- `DELETE /mie/account` `{ password }` → 204. Soft delete + annulla le prenotazioni future (transazione) + cookie cancellato.
- `Prenotazione vista` = `{ id, inizio, fine, stato, note, servizio: { id, nome }, operatore: { id, nome, colore }, prezzoCent, durataMinuti, annullabile: boolean, cliente?: { id, nome, email, telefono } | null, ospite?: {nome, telefono} | null }` (cliente/ospite solo nelle risposte admin).

Titolare (`/admin`, ruolo titolare)
- `GET /admin/riepilogo` → `{ oggi: number, settimana: number, incassoSettimanaCent: number, prossime: Prenotazione vista[] (max 5) }`
- `GET /admin/agenda?da=YYYY-MM-DD&a=YYYY-MM-DD&operatore?&annullate=1?` (max 31 giorni; le annullate solo con `annullate=1`) → `{ prenotazioni: Prenotazione vista[], chiusure: Chiusura[] }`
- `GET /admin/prenotazioni?stato&operatore&da&a&q&pagina&perPagina` → pagina (q cerca nome/email cliente o ospite)
- `POST /admin/prenotazioni` `{ servizio, operatore, inizio, note?, cliente?: id, ospite?: {nome, telefono} }` (uno fra cliente e ospite). Ignora l'anticipo minimo, non i doppioni.
- `PATCH /admin/prenotazioni/:id` `{ stato }` (annullata libera le Occupazioni, in transazione)
- Servizi: `GET /admin/servizi` (anche non attivi), `POST`, `PUT /:id`, `DELETE /:id` (soft)
- Operatori: `GET/POST/PUT/DELETE` come i servizi. Eliminare un operatore con prenotazioni future confermate → 409.
- Chiusure: `GET /admin/chiusure?da&a`, `POST`, `DELETE /:id` (cancellazione vera). Creare una chiusura sopra prenotazioni confermate → 409 con il loro numero, a meno di `?forza=1`.
- `GET /admin/impostazioni`, `PUT /admin/impostazioni`
- `GET /admin/clienti?q&pagina&perPagina` → pagina di `{ id, nome, email, telefono, prenotazioni: number, ultimaVisita: string|null }` (conteggio con un'unica aggregazione)
- `GET /admin/esporta` → backup JSON completo `{ versione: 1, creatoIl, impostazioni, utenti (senza passwordHash? NO: con hash, serve al ripristino), operatori, servizi, chiusure, prenotazioni }`
- `POST /admin/ripristina` (body = backup, limite 10 MB solo su questa rotta, validato con zod) → sostituisce tutto in una transazione, poi ricostruisce le Occupazioni. Richiede `{ conferma: 'RIPRISTINA' }` nell'header `X-Conferma`.

Script API: `npm run crea-titolare -- email nome` (password chiesta da stdin o da env `PASSWORD_TITOLARE`), `npm run seed` (dati di prova: parrucchiere «Salone Aurora», 2 operatori, 5 servizi, orari mar–sab), `npm run backup -- file.json` e `npm run ripristina -- file.json` (stesso formato di /admin/esporta).

## Test API (vitest + supertest + MongoMemoryReplSet)
Minimo: disponibilità (fasce, chiusure, durata, passo, anticipo, ora legale), prenotazione + doppione in parallelo (Promise.all di 5 richieste uguali → 1 sola 201), annullamento (limite tempo, libera l'orario), permessi (cliente non entra in /admin, cliente non vede prenotazioni altrui), validazione (input sbagliati → 400), paginazione, soft delete, export, backup → ripristino → dati identici, rate limit accesso.

## Sito (apps/web)
- Chiamate a `/api/...` relative, `credentials: 'include'`. In dev Vite fa proxy `/api` → `http://localhost:4000`. In produzione (`vercel.json`) rewrite verso l'API + header di sicurezza (CSP stretta come macelleria).
- Rotte **caricate in lazy** (`React.lazy`). Mobile first. Stile pulito, chiaro, accessibile (label, focus, contrasto). Niente librerie UI pesanti: Tailwind.
- Pagine: Home (attività, servizi con durata e prezzo, «Prenota») · Prenota (passi: servizio → operatore «Chiunque» o nome → calendario del mese con giorni liberi → orari → riepilogo e conferma; se non loggato chiede accesso/registrazione e poi torna al passo) · Accedi · Registrati · Le mie prenotazioni (future/passate, annulla con conferma) · Profilo (esporta i miei dati, elimina account con password).
- Area titolare `/gestione`: Riepilogo · Agenda (giorno/settimana, colonne per operatore, blocchi colorati, clic → dettaglio con cambio stato; nuova prenotazione per ospite) · Prenotazioni (lista filtrabile paginata) · Servizi · Operatori · Orari e chiusure · Clienti · Impostazioni e backup (scarica backup, ripristina con doppia conferma).
- Formati italiani: date `mar 9 dic`, ore `14:30`, prezzi `€ 25,00` (`Intl`).
- Test (vitest) delle funzioni di formato e del client API.

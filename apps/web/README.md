# Prenotazioni — sito (apps/web)

React 19 + Vite + react-router + Tailwind 4. Comandi dalla root `prenotazioni`:
`npm run dev:web`, `npm run typecheck -w apps/web`, `npm run lint -w apps/web`, `npm test -w apps/web`, `npm run build -w apps/web`.

## Da cambiare prima del deploy

In `vercel.json` la rewrite `/api/:path*` punta a `https://prenotazioni-api.onrender.com`:
**va sostituita con l'URL reale dell'API**. Il sito chiama sempre `/api/...` (stessa origine),
così il cookie di sessione `sameSite=lax` funziona. In sviluppo Vite fa proxy verso `http://localhost:4000`.

Sull'API, `ALLOWED_ORIGINS` deve contenere l'URL del sito.

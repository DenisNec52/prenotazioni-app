# Prenotazioni

Web app per prenotare appuntamenti da un parrucchiere, un barbiere o uno studio: il cliente sceglie servizio, operatore, giorno e orario; il titolare gestisce tutto da un pannello.

*Full-stack appointment booking app: React 19, TypeScript, Express 5, MongoDB.*

**[Prova la demo](https://prenotazioni-salone.vercel.app)** · attività e dati inventati. Il server gratuito si addormenta: la prima apertura può richiedere circa mezzo minuto.

![Home della demo](docs/img/home.png)

## Cosa fa

**Cliente**
- Prenotazione guidata in 5 passi, con solo gli orari davvero liberi
- Più servizi nello stesso appuntamento, con durata e prezzo sommati
- Le proprie prenotazioni, annullamento, eliminazione dell'account

**Titolare**
- Agenda, clienti, servizi, operatori, orari e chiusure
- Notifiche push per le prenotazioni
- Aspetto del sito, foto dei lavori, backup e ripristino

![Scelta del servizio](docs/img/prenota.png)

## Il problema più interessante: niente doppie prenotazioni

Due clienti possono confermare lo stesso orario nello stesso istante. Controllare prima di salvare non basta, quindi ci sono due difese:

1. **Transazione MongoDB**: gli orari vengono ricontrollati dentro la transazione che salva l'appuntamento.
2. **Indice unico** su operatore e cella da 5 minuti: se due richieste arrivano insieme, il database ne accetta una sola.

Codice in [`apps/api/src/lib/prenotazioni.ts`](apps/api/src/lib/prenotazioni.ts), test in [`doppioni.test.ts`](apps/api/tests/doppioni.test.ts).

## Tecnologie

| Parte | Stack |
|---|---|
| Sito | React 19, TypeScript, Vite, Tailwind 4 |
| API | Node.js, Express 5, TypeScript, Zod |
| Dati | MongoDB con Mongoose |
| Test | Vitest, MongoDB in memoria |
| Online | Vercel (sito), Render (API) |

## Avvio in locale

Servono Node.js 22 o superiore e un MongoDB con replica set (per esempio Atlas), necessario per le transazioni.

```bash
npm install
cp .env.example .env     # compila MONGODB_URI e JWT_SECRET (almeno 32 caratteri casuali)
npm run seed             # dati di prova
npm run crea-titolare -- email@esempio.it "Nome"
npm run dev:api          # in un terminale
npm run dev:web          # in un altro: http://localhost:5173
```

## Test

```bash
npm test                 # 181 test: 141 API, 40 sito
npm run typecheck
npm run lint -w apps/web
```

I test dell'API usano un database in memoria. Gli hook Git cercano segreti prima di ogni commit e lanciano typecheck, test e `npm audit` prima di ogni push.

## Sicurezza

- Password con argon2id, sessione in cookie `httpOnly`
- Input validati con Zod e controllo dell'origine sulle scritture
- Limiti di richieste su accesso, prenotazioni e pannello
- Eliminazione dell'account con rimozione dei dati personali

## Come è stato sviluppato

Progetto personale realizzato con agenti AI: ho definito requisiti e criteri di accettazione, diviso il lavoro tra i modelli e verificato i risultati con revisioni e test automatici. La specifica è in [SPEC.md](SPEC.md).

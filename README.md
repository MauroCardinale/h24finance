# h24finance

La tua web app per restare aggiornato su finanza, deal, startup/VC e macro, usando **solo fonti credibili**.
Ogni frase del brief ha la sua fonte cliccabile: se l'IA cita un articolo che non esiste, quella frase viene scartata.

**Fase 1 (questa versione)**

- Raccolta automatica ogni 30 minuti da 39 fonti (`sources.yaml`), con fallback Google News per i siti senza feed
- Deduplica: gli articoli sulla stessa notizia diventano una sola "storia" con N fonti
- Classificazione in 8 categorie + tag (aziende, paesi, settori, temi) e ranking
- Brief mattutino automatico (default 07:00 ora italiana, configurabile), con recap nel weekend
- Brief on-demand: finestra 2/6/12/24h, filtri per categoria, richieste libere ("brief su BCE", "cosa è successo nelle ultime 6 ore?")
- Archivio ricercabile dei brief, lingua inglese/italiano, installabile sul telefono (PWA)

In arrivo: approfondimento con chat, dati di mercato e agenda (Fase 2); watchlist, notifiche push/email/Telegram e 👍/👎 (Fase 3).

---

## Come funziona, in parole semplici

```
Fonti (sources.yaml) ──► Raccolta ogni 30 min ──► Storie (dedup + classificazione + ranking)
                                                          │
                                                          ▼
     Telefono / browser ◄── Brief (Gemini, solo dagli articoli) ◄── Database Supabase
```

| Pezzo | Cosa fa | Costo |
| --- | --- | --- |
| **GitHub** | Custodisce il codice | Gratis |
| **Vercel** | Pubblica il sito e le funzioni che parlano con l'IA | Gratis (piano Hobby, uso personale) |
| **Supabase** | Database, login via email, "sveglie" automatiche (cron) | Gratis (500 MB) |
| **Gemini API** | Classifica le notizie, scrive i brief, calcola la somiglianza tra articoli | Gratis (piano gratuito di Google AI Studio) |

Perché le sveglie stanno in Supabase e non in Vercel? Il piano gratuito di Vercel permette un solo cron al giorno, mentre a noi ne serve uno ogni 30 minuti.

---

## Messa online, passo per passo (circa 30 minuti, una volta sola)

Ti servono quattro account gratuiti. Usa la stessa email ovunque; su Vercel e Supabase puoi entrare con "Continue with GitHub".

### 1. Supabase: crea il database

1. Vai su [supabase.com](https://supabase.com) → **Start your project** → entra con GitHub.
2. **New project**: nome `h24finance`, scegli una password per il database (salvala), regione **Central EU (Frankfurt)**. Piano **Free**.
3. Aspetta 1-2 minuti che il progetto sia pronto.
4. Menu a sinistra → **SQL Editor** → **New query**. Apri il file [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) qui su GitHub, copia tutto, incollalo e premi **Run**. Deve comparire "Success". Poi fai lo stesso con [`supabase/migrations/0003_grants.sql`](supabase/migrations/0003_grants.sql) (dà al server dell'app il permesso di usare le tabelle).
5. Menu → **Project Settings** → **API** (o **API Keys**). Copia in un posto sicuro:
   - **Project URL** (solo `https://xxxx.supabase.co`, senza `/rest/v1/`) → sarà `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public** key → sarà `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role** key (clicca "Reveal") → sarà `SUPABASE_SERVICE_ROLE_KEY`. ⚠️ Questa è segreta: non condividerla mai.

### 2. Gemini: prendi la chiave API gratuita

1. Vai su [aistudio.google.com/apikey](https://aistudio.google.com/apikey) ed entra con il tuo account Google.
2. **Create API key** → copia la chiave (inizia con `AIza…`) → sarà `GEMINI_API_KEY`.

Nota: l'abbonamento Gemini Pro/Student vale per l'app Gemini, non per l'API. Non serve: il piano gratuito dell'API basta per h24finance.

### 3. Una password per le sveglie

Genera una password lunga e casuale (almeno 32 caratteri, solo lettere e numeri), per esempio con il generatore di password del tuo telefono o del browser. Sarà `CRON_SECRET`. Serve perché solo Supabase possa far partire la raccolta notizie.

### 4. Vercel: metti online il sito

1. Vai su [vercel.com](https://vercel.com) → **Sign up** → **Continue with GitHub** → piano **Hobby**.
2. **Add New… → Project** → importa il repository `h24finance`.
3. Prima di premere Deploy, apri **Environment Variables** e aggiungi:

   | Nome | Valore |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | dal passo 1 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | dal passo 1 |
   | `SUPABASE_SERVICE_ROLE_KEY` | dal passo 1 |
   | `GEMINI_API_KEY` | dal passo 2 |
   | `CRON_SECRET` | dal passo 3 |
   | `ALLOWED_EMAILS` | la tua email (quella con cui farai login) |

   ⚠️ Tipo della variabile: le due che iniziano con `NEXT_PUBLIC_` vanno create come **Config** (non Secret), perché sono pubbliche per natura. Le altre quattro come **Secret**.

4. **Deploy**. Dopo 1-2 minuti avrai un indirizzo tipo `https://h24finance-xxxx.vercel.app`. Copialo.

### 5. Supabase: collega il login al sito

1. Supabase → **Authentication** → **URL Configuration**.
2. **Site URL**: incolla l'indirizzo Vercel (es. `https://h24finance-xxxx.vercel.app`).
3. **Redirect URLs** → **Add URL**: `https://h24finance-xxxx.vercel.app/auth/callback` → Save.

### 5b. Crea il tuo utente con password

Il login via email di Supabase gratuito manda solo poche email all'ora, quindi conviene usare una password:

1. Supabase → **Authentication** → **Users** → **Add user** → **Create new user**.
2. Inserisci la tua email (la stessa di `ALLOWED_EMAILS`) e una password, spunta **Auto Confirm User** → **Create user**.
   Se la tua email è già nella lista (da un tentativo con il link), eliminala prima (tre puntini → **Delete user**) e poi ricreala così.
3. Nella pagina di login dell'app scegli **Password** ed entra.

### 6. Sveglie automatiche

**Già attiva, senza fare nulla:** Vercel (piano gratuito) chiama l'app una volta al giorno, vedi [`vercel.json`](vercel.json):
raccolta notizie verso le 06:00-07:00 ora italiana, brief mattutino verso le 07:00-08:00 (Vercel sul piano gratuito può partire in qualsiasi momento dell'ora indicata; d'estate un'ora più tardi).
Inoltre, quando premi **Generate brief**, se l'ultima raccolta ha più di 30 minuti l'app raccoglie prima le notizie nuove.

**Facoltativo, per raccogliere ogni 30 minuti** (così non si perde nessuna notizia della notte) e avere il brief puntuale all'orario scelto: attiva anche le sveglie di Supabase.


1. Supabase → **SQL Editor** → **New query**. Incolla queste due righe, sostituendo i valori, e premi **Run**:

   ```sql
   select vault.create_secret('https://h24finance-xxxx.vercel.app', 'app_url');
   select vault.create_secret('LA-TUA-CRON_SECRET', 'cron_secret');
   ```

2. Nuova query: copia tutto il file [`supabase/migrations/0002_cron.sql`](supabase/migrations/0002_cron.sql), incolla e **Run**.

Da ora la raccolta parte ogni 30 minuti e il brief mattutino viene creato alle 07:05 circa (ora italiana).

### 7. Primo avvio

1. Apri l'indirizzo Vercel, inserisci la tua email e apri il link che ricevi (controlla lo spam la prima volta).
2. Vai su **Sources** → **Check all feeds**: vedrai quali feed funzionano (**ok**), quali usano Google News (**fallback**) e quali sono morti (**dead**).
3. Premi **Collect news now** per la prima raccolta (1-3 minuti).
4. Torna su **Brief**, scegli "24h" e premi **Generate brief**.

### 8. Installala sul telefono

- **iPhone (Safari)**: apri il sito → tasto Condividi → **Aggiungi alla schermata Home**.
- **Android (Chrome)**: apri il sito → menu ⋮ → **Installa app**.

---

## Uso quotidiano

- **Brief mattutino**: lo trovi aperto sulla home. Lun-ven copre le ultime 24h (il lunedì 72h); sabato e domenica è un recap più leggero.
- **On-demand**: scegli la finestra e le categorie, oppure scrivi una richiesta libera:
  `brief su BCE` · `brief on European fintech` · `cosa è successo nelle ultime 6 ore?`
  Una richiesta identica nei 30 minuti successivi riusa il brief già fatto (risparmia chiamate all'IA).
- **Impostazioni**: orario del brief, fuso orario, lingua.
- **Badge**: *Single source* = notizia riportata da una sola fonte, da prendere con cautela. *Opinion* = editoriale o commento, non un fatto.

## Modificare le fonti

Le fonti sono in [`sources.yaml`](sources.yaml). Puoi modificarlo direttamente su GitHub (icona della matita): al salvataggio Vercel ripubblica l'app da solo in 1-2 minuti, e la raccolta successiva usa la nuova lista.

Ogni fonte ha `feed_url` (il feed ufficiale) e `fallback` (una ricerca Google News, usata se il feed manca o non funziona). Le fonti con `paywall: true` non vengono mai lette per intero: usiamo solo titolo, abstract e link.

## Regole di affidabilità, come sono implementate

- **Niente fatti inventati**: l'IA riceve solo gli articoli raccolti, numerati. Ogni elemento del brief deve citare quei numeri, e il codice ([`src/lib/brief/validate.ts`](src/lib/brief/validate.ts)) scarta tutto ciò che cita articoli inesistenti o di un'altra notizia.
- **Fonti e orari dal database**: link, nome della fonte e orario non li scrive l'IA, li aggiunge il codice.
- **Paywall rispettati**: per le testate a pagamento non scarichiamo mai la pagina dell'articolo.
- **Fatti vs opinioni**: gli editoriali vengono riconosciuti (dal titolo, dall'indirizzo e dall'IA) ed etichettati "Opinion"; il prompt chiede di distinguere stime e previsioni dai fatti.
- **Riassunti, non copie**: il prompt vieta di copiare più di 8 parole consecutive.
- **Dati di mercato**: in Fase 2 arriveranno da un'API dati, mai dall'IA.

## Costi e limiti del piano gratuito

Tutto gira nei piani gratuiti. Le cose da sapere:

- **Gemini free tier** ha limiti di richieste al minuto e al giorno. L'app raggruppa le chiamate (20 storie per richiesta di classificazione, 100 testi per richiesta di embedding) e riprova da sola in caso di limite. Nella pagina **Sources** vedi quante chiamate ha fatto nelle ultime 24h. Nel piano gratuito Google può usare i testi inviati per migliorare i suoi modelli: qui sono solo notizie pubbliche.
- **Supabase Free** mette in pausa i progetti inattivi per circa una settimana; la raccolta ogni 30 minuti lo tiene attivo.
- **Vercel Hobby** è per uso personale e non commerciale.
- Per passare a Claude in futuro basta una nuova implementazione di [`src/lib/llm/index.ts`](src/lib/llm/index.ts): il resto dell'app non cambia.

## Per sviluppatori

```bash
npm install
cp .env.example .env.local   # e inserisci i valori
npm run dev                  # http://localhost:3000
npm test                     # test della pipeline (nessuna rete, nessun DB)
npm run check-feeds          # controlla tutti i feed di sources.yaml dal tuo computer
npm run typecheck && npm run lint
```

Struttura:

```
sources.yaml                    whitelist delle fonti
supabase/migrations/            schema del database e cron
src/lib/pipeline/               raccolta: feed, normalizzazione, full text, clustering, classificazione, ranking
src/lib/brief/                  selezione storie, prompt, validazione citazioni, generazione
src/lib/llm/                    interfaccia unica verso l'IA (oggi Gemini)
src/app/api/cron/               endpoint chiamati da Supabase (ingest, morning-brief)
src/app/                        pagine: brief, archivio, fonti, impostazioni, login
tests/                          test Vitest
```

Endpoint cron (richiedono `Authorization: Bearer $CRON_SECRET`):

- `POST /api/cron/ingest`: raccolta, deduplica, classificazione, ranking
- `POST /api/cron/morning-brief`: crea il brief mattutino se è passato l'orario e non esiste ancora

Parametri da regolare (variabili d'ambiente opzionali): `CLUSTER_THRESHOLD` (default 0.86: più alto = meno articoli uniti nella stessa storia), `MAX_FULLTEXT_PER_RUN`, modelli `LLM_FAST_MODEL` / `LLM_SMART_MODEL` / `EMBEDDING_MODEL`.

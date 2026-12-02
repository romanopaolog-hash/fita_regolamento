# FITA Regolamento

Portale per consultare regolamenti, materiali e news di Taekwondo. Next.js 16 (App Router), React 19, TypeScript e Tailwind 4. Il sito gira su Render (Francoforte); contenuti, segnalazioni, notifiche e file sono su Supabase (Francoforte). Gli account usano Supabase Auth: password cifrate da Supabase, profili e ruoli nella tabella profiles.

## Avvio locale

```bash
npm ci
npm run dev
```

Il sito risponde su http://localhost:3000. Servono le variabili d'ambiente in un file `.env.local`, mai da salvare nel repository.

## Variabili d'ambiente

| Variabile | A cosa serve |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Database e archivio file. La chiave service_role (secret) è solo lato server |
| `SUPABASE_PUBLISHABLE_KEY` | Chiave pubblica di Supabase, usata dal server per le sessioni di accesso |
| `SITE_URL` | Indirizzo pubblico del sito, usato nelle notifiche push |
| `PRIVACY_CONTROLLER_NAME`, `PRIVACY_CONTACT_EMAIL` | Titolare e contatto mostrati in `/privacy` e `/termini` (letti in fase di build) |

## Database

Lo schema è in `supabase/schema.sql`, `supabase/auth.sql`, `supabase/sources.sql` (documenti ufficiali) e `supabase/chat.sql` (assistente AI): si eseguono una volta, in quest'ordine, nell'SQL Editor di Supabase. Tutte le tabelle hanno RLS attivo senza policy, quindi solo le API del server, con la chiave service_role, possono leggere e scrivere.

## Primo amministratore

La registrazione non verifica l'email, quindi nessuno può nominarsi admin da solo. Dopo essersi registrati, nell'SQL Editor:

```sql
update profiles set role = 'admin', approval_status = 'approved' where email = 'indirizzo@esempio.it';
```

Per una password dimenticata, un admin genera una password temporanea da Profilo → Gestione utenti.

## Storico e ripristino dei contenuti

Ogni salvataggio di articoli o news conserva la versione precedente nella tabella `content_history` per 90 giorni. Per ripristinare una versione, nell'SQL Editor:

```sql
-- versioni disponibili
select id, version, saved_at, saved_by from content_history where key = 'articles' order by saved_at desc;

-- ripristino (sostituire 123 con l'id scelto)
update content_documents d set data = h.data, version = d.version + 1, updated_at = now(), updated_by = 'ripristino'
from content_history h where h.id = 123 and d.key = h.key;
```

## Documenti ufficiali

La pagina `/fonti` raccoglie i regolamenti originali in PDF (WT, FITA, ETU). Un admin crea il documento e importa il PDF dal computer o da un link ufficiale; il PDF diventa una bozza, con il testo di ogni pagina salvato in `source_pages`. Quando l'admin la approva diventa la versione in vigore e la precedente passa allo storico. L'importazione da link accetta solo https e gli host in `SOURCE_URL_HOSTS` (predefiniti: `worldtaekwondo.org`, `taekwondoitalia.it`, `taekwondocampano.it`) e scarica il file una sola volta, su richiesta dell'admin.

Il pulsante **Cerca nuovi documenti** (solo admin, in `/fonti`) legge su richiesta le pagine dei regolamenti di World Taekwondo (Rules and Regulations: Kyorugi, Poomsae, Para Taekwondo, Referee; lettura autorizzata dalla WT), della FITA (regolamenti delle competizioni nazionali e Carte Federali) e l'elenco dei PDF recenti del Comitato regionale Campania. Propone i documenti non ancora in archivio (WT e FITA già spuntati, quelli regionali da scegliere a mano perché comprendono elenchi di atleti) e li importa come bozze uno alla volta, saltando i doppioni per link o per contenuto. Codice: `lib/source-discovery.ts`, `app/api/sources/discover`.

## Assistente AI

La pagina `/assistente` risponde alle domande usando **solo** i documenti ufficiali in vigore: cerca i passaggi più vicini alla domanda (bge-m3 e pgvector), chiede la risposta al modello con l'obbligo di citare i passaggi e scarta le citazioni inventate. Senza citazioni valide risponde che non ha trovato la risposta. Le risposte usano Mistral Small 3.1 su Cloudflare Workers AI; se Cloudflare non risponde o la quota gratuita del giorno è finita si passa a Groq (gpt-oss-120b) e poi alla sola ricerca per parole. La dettatura usa Whisper, con la stessa riserva, e l'audio non viene salvato.

Variabili: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN` (permessi Workers AI), `GROQ_API_KEY` (account con Zero Data Retention attivo). Facoltative: `AI_CHAT_MODEL`, `CHAT_DAILY_LIMIT` e `TRANSCRIPTION_DAILY_LIMIT` (predefiniti 30). Gli admin vedono consumi, quota rimasta e stato dell'indice in `/assistente/gestione`.

## Deploy

`render.yaml` descrive il servizio Render (piano gratuito, Francoforte, controllo di stato su `/api/health`). Il piano gratuito spegne il sito dopo 15 minuti senza visite: un servizio esterno che chiama `/api/health` ogni 10 minuti lo tiene attivo e mantiene attivo anche il progetto Supabase.

## Testi legali

L'informativa (`app/privacy/page.tsx`) e i termini (`app/termini/page.tsx`) condividono la versione in `lib/legal.ts`. Quando li modifichi, aggiorna `LEGAL_VERSION`: in registrazione l'utente accetta quella versione, salvata nei metadati dell'account.

## Controlli

Su ogni pull request GitHub Actions verifica che `package-lock.json` sia allineato, che il codice compili (`tsc`) e che le dipendenze non abbiano vulnerabilità gravi.

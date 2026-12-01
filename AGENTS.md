<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Pubblicazione del sito e ripristino

Il sito gira su Render (servizio `fita-regolamento`, Francoforte) e pubblica automaticamente il branch `main`. Dati, file e account sono su Supabase (Francoforte).

Prima di ogni modifica destinata alla produzione, annota il commit attualmente pubblicato su Render (pagina Events del servizio). Crea su GitHub un branch `checkpoint/AAAA-MM-GG-COMMIT` che punti esattamente a quel commit. Se esiste già, verifica che punti allo stesso commit. Conserva questi branch.

Lavora su un branch dedicato e unisci in `main` con una pull request. Dopo la pubblicazione, verifica che `https://fita-regolamento.onrender.com/api/health` risponda `{"ok":true}`. Nel resoconto includi il punto di ripristino.

Per ripristinare il codice in produzione usa **Rollback** sul deploy precedente nella pagina Events di Render. Il branch checkpoint permette di ricostruire il codice precedente. Articoli, news e altri contenuti hanno lo storico delle versioni in `content_history` (vedi README); file e account in Supabase richiedono un backup specifico prima di operazioni sui dati.

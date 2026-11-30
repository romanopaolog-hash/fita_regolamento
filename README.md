# FITA Regolamento

Portale per consultare regolamenti, materiali e news di Taekwondo. Next.js 16 (App Router), React 19, TypeScript e Tailwind 4. Gli account sono gestiti con Clerk, i contenuti sono salvati in Vercel Blob privato.

## Avvio locale

```bash
npm ci
npm run dev
```

Il sito risponde su http://localhost:3000.

## Variabili d'ambiente

| Variabile | A cosa serve |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Accesso e gestione degli account (Clerk) |
| `BLOB_READ_WRITE_TOKEN` | Archivio Vercel Blob (impostato da Vercel quando lo store è collegato al progetto) |
| `FITA_ADMIN_EMAIL` | Email verificata che può promuoversi amministratore al primo accesso |
| `CRON_SECRET` | Segreto che autorizza il backup giornaliero (`/api/cron/backup`) |
| `PRIVACY_CONTROLLER_NAME`, `PRIVACY_CONTACT_EMAIL` | Titolare e contatto mostrati in `/privacy` e `/termini` |

## Backup dei contenuti

Ogni giorno alle 03:00 UTC Vercel Cron chiama `/api/cron/backup` (vedi `vercel.json`). La route copia `articles.json` e `news.json` in `fita-regolamento/backups/AAAA-MM-GG/` nello stesso store Blob e conserva gli ultimi 30 giorni.

Per ripristinare un giorno, dal pannello Vercel Blob (o con la CLI `vercel blob`) copia il file di backup sopra l'originale:

- `fita-regolamento/backups/AAAA-MM-GG/articles.json` → `fita-regolamento/articles.json`
- `fita-regolamento/backups/AAAA-MM-GG/news.json` → `fita-regolamento/news.json`

Gli utenti vedono i dati ripristinati al successivo caricamento della pagina.

## Testi legali

L'informativa (`app/privacy/page.tsx`) e i termini (`app/termini/page.tsx`) condividono la versione in `lib/legal.ts`. Quando li modifichi, aggiorna `LEGAL_VERSION`: in registrazione l'utente accetta quella versione, salvata nei metadati dell'account.

## Controlli

Su ogni pull request GitHub Actions verifica che `package-lock.json` sia allineato, che il codice compili (`tsc`) e che le dipendenze non abbiano vulnerabilità gravi.

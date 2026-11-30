// Copia tutti i dati da Vercel Blob a Supabase. Non modifica né cancella nulla su Vercel.
//
// Uso (dalla cartella del progetto):
//   npm install --no-save @vercel/blob
//   set BLOB_READ_WRITE_TOKEN=...      (token dello store Vercel Blob)
//   set SUPABASE_URL=...               (URL del progetto Supabase)
//   set SUPABASE_SERVICE_ROLE_KEY=...  (chiave service_role, mai da condividere)
//   node scripts/migrate-blob-to-supabase.mjs --dry-run   (solo elenco, nessuna scrittura)
//   node scripts/migrate-blob-to-supabase.mjs             (copia e verifica)
//
// Si può rilanciare: i file già presenti su Supabase vengono saltati,
// i documenti JSON e le righe vengono sovrascritti con i valori di Vercel.

import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { get, list } from '@vercel/blob';
import { createClient } from '@supabase/supabase-js';

const DRY_RUN = process.argv.includes('--dry-run');
const PREFIX = 'fita-regolamento/';
const BUCKET = 'portal';

for (const name of ['BLOB_READ_WRITE_TOKEN', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
  if (!process.env[name]) throw new Error(`Variabile mancante: ${name}`);
}
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');
const check = ({ error }) => { if (error) throw error; };

async function readBlob(pathname) {
  const blob = await get(pathname, { access: 'private', useCache: false });
  if (!blob || blob.statusCode !== 200) throw new Error(`Lettura non riuscita: ${pathname}`);
  return { buffer: Buffer.from(await new Response(blob.stream).arrayBuffer()), contentType: blob.blob.contentType };
}

async function listAll() {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix: PREFIX, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

const report = { startedAt: new Date().toISOString(), dryRun: DRY_RUN, documents: {}, reports: 0, devices: 0, vapid: false, files: [], skipped: [], errors: [] };

const blobs = await listAll();
console.log(`Trovati ${blobs.length} oggetti in Vercel Blob.`);

for (const blob of blobs) {
  const path = blob.pathname;
  const rest = path.slice(PREFIX.length);
  try {
    if (rest.startsWith('backups/')) { report.skipped.push(path); continue; }

    if (rest === 'articles.json' || rest === 'news.json') {
      const key = rest.replace('.json', '');
      const { buffer } = await readBlob(path);
      const data = JSON.parse(buffer.toString('utf8'));
      report.documents[key] = { sha256: sha256(buffer), items: (data.sections ?? data.news ?? []).length };
      if (!DRY_RUN) check(await db.from('content_documents').upsert({ key, data, version: 1, updated_by: 'migrazione' }));
      continue;
    }

    if (rest.startsWith('article-reports/')) {
      const r = JSON.parse((await readBlob(path)).buffer.toString('utf8'));
      report.reports += 1;
      if (!DRY_RUN) check(await db.from('article_reports').upsert({
        id: r.id, article_id: r.articleId, article_title: r.articleTitle, section_title: r.sectionTitle ?? '',
        author_user_id: r.authorUserId ?? '', author_name: r.authorName, kind: r.kind, message: r.message,
        created_at: new Date(r.createdAt).toISOString(),
      }));
      continue;
    }

    if (rest.startsWith('push/devices/')) {
      const d = JSON.parse((await readBlob(path)).buffer.toString('utf8'));
      report.devices += 1;
      if (!DRY_RUN) check(await db.from('push_devices').upsert({
        endpoint: d.endpoint, user_id: d.userId, p256dh: d.subscriptionKeys?.p256dh ?? null, auth: d.subscriptionKeys?.auth ?? null,
      }));
      continue;
    }

    if (rest === 'push/vapid.json') {
      const value = JSON.parse((await readBlob(path)).buffer.toString('utf8'));
      report.vapid = true;
      if (!DRY_RUN) check(await db.from('app_secrets').upsert({ key: 'vapid', value }));
      continue;
    }

    if (rest.startsWith('media/') || rest.startsWith('documents/')) {
      const { buffer, contentType } = await readBlob(path);
      const entry = { path, bytes: buffer.length, sha256: sha256(buffer), status: 'da copiare' };
      if (!DRY_RUN) {
        // Stesso percorso del Blob: i link già salvati negli articoli restano validi.
        const { error } = await db.storage.from(BUCKET).upload(path, buffer, { contentType, upsert: false });
        if (error && !/exists|Duplicate/i.test(error.message)) throw error;
        const { data: copy, error: readError } = await db.storage.from(BUCKET).download(path);
        if (readError) throw readError;
        const copied = Buffer.from(await copy.arrayBuffer());
        entry.status = sha256(copied) === entry.sha256 ? 'verificato' : 'IMPRONTA DIVERSA';
        if (entry.status !== 'verificato') report.errors.push(`${path}: impronta diversa dopo la copia`);
      }
      report.files.push(entry);
      continue;
    }

    report.skipped.push(path);
  } catch (error) {
    report.errors.push(`${path}: ${error.message ?? error}`);
    console.error(`Errore su ${path}:`, error.message ?? error);
  }
}

report.finishedAt = new Date().toISOString();
const out = `migrazione-report-${Date.now()}.json`;
writeFileSync(out, JSON.stringify(report, null, 2));
console.log(`Documenti: ${Object.keys(report.documents).join(', ') || 'nessuno'} | segnalazioni: ${report.reports} | dispositivi push: ${report.devices} | chiavi VAPID: ${report.vapid ? 'sì' : 'no'}`);
console.log(`File: ${report.files.length} (${report.files.filter(f => f.status === 'verificato').length} verificati) | saltati: ${report.skipped.length} | errori: ${report.errors.length}`);
console.log(`Resoconto completo in ${out}`);
if (report.errors.length) process.exitCode = 1;

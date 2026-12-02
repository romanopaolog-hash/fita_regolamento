import 'server-only';
import { STORAGE_BUCKET, supabaseAdmin } from './supabase-admin';
import { SourceError } from './sources';
import { importCandidate, type Candidate } from './source-discovery';

// Coda di importazione dei documenti scelti con "Cerca nuovi documenti".
// L'admin sceglie e chiude pure la pagina: il server scarica e legge i PDF uno alla volta,
// quando può, e li mette in archivio come bozze. La coda è salvata in un file JSON nello
// storage, così riprende anche dopo un riavvio del server (al primo accesso all'archivio).

const QUEUE_PATH = 'fita-regolamento/import-queue.json';
/** Elementi finiti che restano visibili nel riepilogo. */
const KEEP_FINISHED = 100;
/** Un elemento "in lavorazione" da più di così è rimasto orfano (server riavviato): si riprova. */
const STALE_MS = 10 * 60_000;

export type QueueStatus = 'waiting' | 'working' | 'imported' | 'skipped' | 'error';
export type QueueItem = {
  id: string;
  candidate: Candidate;
  userId: string;
  status: QueueStatus;
  message: string;
  addedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};
type Queue = { items: QueueItem[] };

async function readQueue(): Promise<Queue> {
  const { data, error } = await supabaseAdmin().storage.from(STORAGE_BUCKET).download(QUEUE_PATH);
  if (error || !data) return { items: [] };
  try {
    const parsed = JSON.parse(await data.text()) as Queue;
    return Array.isArray(parsed.items) ? parsed : { items: [] };
  } catch { return { items: [] }; }
}

async function writeQueue(queue: Queue) {
  const finished = queue.items.filter(item => item.status !== 'waiting' && item.status !== 'working');
  const keep = new Set(finished.slice(-KEEP_FINISHED).map(item => item.id));
  const items = queue.items.filter(item => item.status === 'waiting' || item.status === 'working' || keep.has(item.id));
  const { error } = await supabaseAdmin().storage.from(STORAGE_BUCKET)
    .upload(QUEUE_PATH, new Blob([JSON.stringify({ items })], { type: 'application/json' }), { upsert: true, contentType: 'application/json' });
  if (error) throw error;
}

// Una sola lavorazione alla volta per istanza del server; le scritture della coda sono in fila.
let running = false;
let lock: Promise<unknown> = Promise.resolve();
function withLock<T>(task: () => Promise<T>): Promise<T> {
  const next = lock.then(task, task);
  lock = next.catch(() => {});
  return next;
}

/** Aggiunge i documenti scelti (già verificati) e avvia la lavorazione. Restituisce quanti sono stati aggiunti. */
export async function enqueue(candidates: Candidate[], userId: string) {
  const added = await withLock(async () => {
    const queue = await readQueue();
    const pending = new Set(queue.items.filter(item => item.status === 'waiting' || item.status === 'working').map(item => item.candidate.url));
    const fresh = candidates.filter(candidate => !pending.has(candidate.url));
    const now = new Date().toISOString();
    queue.items.push(...fresh.map(candidate => ({
      id: crypto.randomUUID(), candidate, userId, status: 'waiting' as const, message: '', addedAt: now, startedAt: null, finishedAt: null,
    })));
    await writeQueue(queue);
    return fresh.length;
  });
  kick();
  return added;
}

/** Stato della coda; se c'è lavoro in sospeso e nessuno lo sta facendo, riparte. */
export async function queueStatus() {
  const queue = await readQueue();
  if (queue.items.some(item => item.status === 'waiting' || isStale(item))) kick();
  return queue.items.map(({ userId: _user, ...item }) => item);
}

/** Toglie dal riepilogo gli elementi finiti, oppure annulla quelli ancora in attesa. */
export async function clearQueue(what: 'finished' | 'waiting') {
  await withLock(async () => {
    const queue = await readQueue();
    queue.items = queue.items.filter(item => what === 'finished'
      ? item.status === 'waiting' || item.status === 'working'
      : item.status !== 'waiting');
    await writeQueue(queue);
  });
}

const isStale = (item: QueueItem) =>
  item.status === 'working' && (!item.startedAt || Date.now() - Date.parse(item.startedAt) > STALE_MS);

function kick() {
  if (running) return;
  running = true;
  void work().finally(() => { running = false; });
}

async function work() {
  for (;;) {
    const next = await withLock(async () => {
      const queue = await readQueue();
      const item = queue.items.find(entry => entry.status === 'waiting' || isStale(entry));
      if (!item) return null;
      item.status = 'working';
      item.startedAt = new Date().toISOString();
      await writeQueue(queue);
      return item;
    });
    if (!next) return;

    let status: QueueStatus;
    let message: string;
    try {
      const outcome = await importCandidate(next.candidate, next.userId);
      if (outcome.result === 'imported') {
        status = 'imported';
        message = `Bozza in “${outcome.sourceTitle}” · ${outcome.pageCount} ${outcome.pageCount === 1 ? 'pagina' : 'pagine'}${outcome.emptyPages ? `, ${outcome.emptyPages} senza testo` : ''}`;
      } else {
        status = 'skipped';
        message = outcome.reason;
      }
    } catch (error) {
      status = error instanceof SourceError && error.status === 409 ? 'skipped' : 'error';
      message = error instanceof SourceError ? error.message : 'Importazione non riuscita.';
      if (!(error instanceof SourceError)) console.error('[import-queue] import failed', error);
    }

    await withLock(async () => {
      const queue = await readQueue();
      const item = queue.items.find(entry => entry.id === next.id);
      if (!item) return;
      item.status = status;
      item.message = message;
      item.finishedAt = new Date().toISOString();
      await writeQueue(queue);
    });
  }
}

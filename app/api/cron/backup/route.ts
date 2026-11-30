import { timingSafeEqual } from 'node:crypto';
import { BlobNotFoundError, copy, del, list } from '@vercel/blob';
import { ARTICLES_PATH } from '../../../../lib/article-archive';

// Daily snapshot of the shared archives, triggered by Vercel Cron (see vercel.json).
// Copies are kept for BACKUP_DAYS days under BACKUP_PREFIX/<YYYY-MM-DD>/.
export const maxDuration = 60;

const NEWS_PATH = 'fita-regolamento/news.json';
const BACKUP_PREFIX = 'fita-regolamento/backups/';
const BACKUP_DAYS = 30;
const SOURCES = [ARTICLES_PATH, NEWS_PATH];
const noStore = { 'Cache-Control': 'no-store, max-age=0' };

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get('authorization');
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(header);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

async function pruneOldBackups() {
  const urlsByDay = new Map<string, string[]>();
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: BACKUP_PREFIX, cursor, limit: 1000 });
    for (const blob of page.blobs) {
      const day = blob.pathname.slice(BACKUP_PREFIX.length).split('/')[0];
      urlsByDay.set(day, [...(urlsByDay.get(day) ?? []), blob.url]);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  const expired = [...urlsByDay.keys()].sort().reverse().slice(BACKUP_DAYS);
  const urls = expired.flatMap(day => urlsByDay.get(day) ?? []);
  if (urls.length) await del(urls);
  return expired.length;
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: 'Non autorizzato.' }, { status: 401, headers: noStore });
  }

  const day = new Date().toISOString().slice(0, 10);
  const copied: string[] = [];
  try {
    for (const source of SOURCES) {
      const fileName = source.split('/').pop();
      try {
        await copy(source, `${BACKUP_PREFIX}${day}/${fileName}`, {
          access: 'private',
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: 'application/json',
        });
        copied.push(fileName ?? source);
      } catch (error) {
        // An archive that does not exist yet (e.g. no news published) is not an error.
        if (!(error instanceof BlobNotFoundError)) throw error;
      }
    }
    const prunedDays = await pruneOldBackups();
    return Response.json({ day, copied, prunedDays }, { headers: noStore });
  } catch (error) {
    console.error('[backup] snapshot failed', error);
    return Response.json({ error: 'Backup non riuscito.', day, copied }, { status: 503, headers: noStore });
  }
}

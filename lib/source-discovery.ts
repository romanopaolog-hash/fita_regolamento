import 'server-only';
import { createHash, createHmac } from 'node:crypto';
import { supabaseAdmin } from './supabase-admin';
import { SourceError, fetchSourcePdf, importVersion, type SourceBody, type SourceDiscipline } from './sources';

// Ricerca dei documenti pubblicati sui siti ufficiali, avviata da un admin con un pulsante.
// Una lettura per pagina, solo su richiesta, mai in automatico. I documenti trovati entrano
// nell'archivio come bozze: utenti e assistente AI li vedono solo dopo revisione e pubblicazione.
// WT: lettura autorizzata dalla World Taekwondo. FITA: archivio pubblico dei regolamenti.
// Comitato campano: solo proposte, l'admin sceglie (ci sono anche elenchi di atleti da non importare).

export const DISCOVERY_USER_AGENT = 'Portale arbitri FITA (importazione su richiesta di un admin)';

export type Site = 'wt' | 'fita' | 'campania';
export const SITE_LABEL: Record<Site, string> = { wt: 'World Taekwondo', fita: 'FITA', campania: 'Comitato regionale Campania' };

export type Candidate = {
  site: Site;
  url: string;
  /** Titolo come appare sul sito. */
  title: string;
  /** Titolo della scheda in archivio: senza data, così le nuove edizioni si agganciano alla stessa scheda. */
  sourceTitle: string;
  versionLabel: string;
  effectiveDate: string | null;
  publishedAt: string | null;
  body: SourceBody;
  discipline: SourceDiscipline;
  category: string;
  /** Proposto già spuntato (WT e FITA) o da scegliere a mano (Comitato campano). */
  preselected: boolean;
};
export type ScanResult = {
  candidates: Array<Candidate & { token: string; status: 'new' | 'imported' | 'rejected' }>;
  errors: Array<{ site: Site; category: string; message: string }>;
};

const WT_BASE = 'https://www.worldtaekwondo.org';
const WT_CATEGORIES: Array<{ code: string; label: string; discipline: SourceDiscipline }> = [
  { code: 'KY', label: 'Kyorugi', discipline: 'kyorugi' },
  { code: 'PO', label: 'Poomsae', discipline: 'poomsae' },
  { code: 'PT', label: 'Para Taekwondo', discipline: 'para' },
  { code: 'RF', label: 'Referee', discipline: 'generale' },
];
const FITA_BASE = 'https://www.taekwondoitalia.it';
const FITA_PAGES: Array<{ path: string; label: string; discipline: SourceDiscipline }> = [
  { path: '/competizioni/regolamenti-competizioni-nazionali/combattimento.html', label: 'Combattimento', discipline: 'kyorugi' },
  { path: '/competizioni/regolamenti-competizioni-nazionali/poomsae-e-freestyle.html', label: 'Poomsae e Freestyle', discipline: 'poomsae' },
  { path: '/competizioni/regolamenti-competizioni-nazionali/parataekwondo.html', label: 'Parataekwondo', discipline: 'para' },
  { path: '/fita/carte-federali.html', label: 'Carte Federali', discipline: 'generale' },
];
const CAMPANIA_MEDIA = 'https://www.taekwondocampano.it/wp-json/wp/v2/media?mime_type=application/pdf&per_page=40&orderby=date&order=desc';

// ---- Lettura delle pagine ---------------------------------------------------

async function fetchText(url: string) {
  const response = await fetch(url, {
    headers: { 'User-Agent': DISCOVERY_USER_AGENT, Accept: 'text/html,application/json' },
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  if (!response?.ok) throw new Error(response ? `il sito ha risposto ${response.status}` : 'il sito non risponde');
  return response.text();
}

const decode = (value: string) => value
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&#8217;|&rsquo;/g, '’').replace(/&#8211;|&ndash;/g, '–')
  .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_m, code: string) => String.fromCharCode(Number(code)))
  .replace(/\s+/g, ' ').trim();

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, gennaio: 1, feb: 2, february: 2, febbraio: 2, mar: 3, march: 3, marzo: 3, apr: 4, april: 4, aprile: 4,
  may: 5, maggio: 5, jun: 6, june: 6, giugno: 6, jul: 7, july: 7, luglio: 7, aug: 8, august: 8, agosto: 8,
  sep: 9, sept: 9, september: 9, settembre: 9, oct: 10, october: 10, ottobre: 10, nov: 11, november: 11, novembre: 11,
  dec: 12, december: 12, dicembre: 12,
};
const iso = (year: number, month: number, day: number) =>
  month >= 1 && month <= 12 && day >= 1 && day <= 31 ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null;

/** Data in un titolo: "Nov 1, 2026", "November 1, 2026", "12 May, 2024", "1 novembre 2026". */
function findDate(text: string): string | null {
  const english = text.match(/\b([A-Za-z]{3,9})\.?,?\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (english && MONTHS[english[1].toLowerCase()]) return iso(Number(english[3]), MONTHS[english[1].toLowerCase()], Number(english[2]));
  const dayFirst = text.match(/\b(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})\b/);
  if (dayFirst && MONTHS[dayFirst[2].toLowerCase()]) return iso(Number(dayFirst[3]), MONTHS[dayFirst[2].toLowerCase()], Number(dayFirst[1]));
  return null;
}

const formatItalian = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });

/** Titolo della scheda: senza "(data)", "In force as of …" e simili. */
function baseTitle(title: string) {
  return title
    .replace(/\s*\((?:[^()]*\d{4}[^()]*)\)\s*$/, '')
    .replace(/\s*[-–]?\s*\(?\s*in force (?:as )?of\b.*$/i, '')
    .replace(/\s*[-–]?\s*\b(?:approvato|aggiornato|in vigore)\b.*\d{4}.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim() || title.trim();
}

/** Già spuntati solo i regolamenti: moduli, Covid, taekwondo virtuale e guide alle divise restano da scegliere a mano. */
const isRule = (title: string) => !/\bmodul|covid|virtual|vtkd|uniform guide/i.test(title);

function labelFor(title: string, date: string | null, publishedAt: string | null) {
  if (date) return `Versione del ${formatItalian(date)}`.slice(0, 120);
  if (publishedAt) return `Pubblicato il ${formatItalian(publishedAt)}`.slice(0, 120);
  return `Importato il ${formatItalian(new Date().toISOString().slice(0, 10))}`;
}

async function scanWt(errors: ScanResult['errors']): Promise<Candidate[]> {
  const found: Candidate[] = [];
  for (const category of WT_CATEGORIES) {
    try {
      const html = await fetchText(`${WT_BASE}/inside/documents/rar/page?levelCode=RR&categoryCd=${category.code}&pageIndex=1&pageRowSize=5&listRowSize=50&q=&subCategoryCd=&subTitleList=CURRENT&f=1`);
      for (const block of html.split('<div class="list">').slice(1)) {
        const subject = block.match(/class="subj[^"]*"[^>]*>([\s\S]*?)<\/div>/);
        // Link del PDF: visualizzatore (/file/viewer?…) o file diretto (/upload/files/….pdf), a seconda della categoria.
        const link = block.match(/class="[^"]*btnDownload[^"]*"[^>]*href="(\/(?:file\/viewer\?|upload\/files\/)[^"]+)"/);
        if (!subject || !link) continue;
        const title = decode(subject[1]);
        // I riepiloghi "Changes made to …" non sono regolamenti: si saltano.
        if (!title || /^changes made/i.test(title)) continue;
        const date = findDate(title);
        found.push({
          site: 'wt', url: `${WT_BASE}${decode(link[1])}`, title, sourceTitle: baseTitle(title).slice(0, 200),
          versionLabel: labelFor(title, date, null), effectiveDate: date, publishedAt: null,
          body: 'WT', discipline: category.discipline, category: category.label, preselected: isRule(title),
        });
      }
    } catch (error) {
      errors.push({ site: 'wt', category: category.label, message: error instanceof Error ? error.message : 'lettura non riuscita' });
    }
  }
  return found;
}

async function scanFita(errors: ScanResult['errors']): Promise<Candidate[]> {
  const found: Candidate[] = [];
  for (const page of FITA_PAGES) {
    try {
      const html = await fetchText(`${FITA_BASE}${page.path}`);
      const seen = new Set<string>();
      for (const block of html.split('class="docman_document"').slice(1)) {
        const link = block.match(/href="(\/[^"]+\/\d+-[^"]+\/file\.html)"[^>]*data-title="([^"]*)"/);
        if (!link || seen.has(link[1])) continue;
        seen.add(link[1]);
        const published = block.match(/datetime="(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
        const title = decode(link[2]);
        const date = findDate(title);
        found.push({
          site: 'fita', url: `${FITA_BASE}${link[1]}`, title, sourceTitle: baseTitle(title).slice(0, 200),
          versionLabel: labelFor(title, date, published), effectiveDate: date, publishedAt: published,
          body: 'FITA', discipline: page.discipline, category: page.label, preselected: isRule(title),
        });
      }
    } catch (error) {
      errors.push({ site: 'fita', category: page.label, message: error instanceof Error ? error.message : 'lettura non riuscita' });
    }
  }
  return found;
}

async function scanCampania(errors: ScanResult['errors']): Promise<Candidate[]> {
  try {
    const items = JSON.parse(await fetchText(CAMPANIA_MEDIA)) as Array<{ date?: string; title?: { rendered?: string }; source_url?: string }>;
    return items.flatMap(item => {
      if (typeof item.source_url !== 'string' || !item.source_url.startsWith('https://www.taekwondocampano.it/')) return [];
      const title = decode(item.title?.rendered ?? '') || 'Documento';
      const published = item.date?.slice(0, 10) ?? null;
      return [{
        site: 'campania' as const, url: item.source_url, title, sourceTitle: `Comitato Campania – ${title}`.slice(0, 200),
        versionLabel: labelFor(title, null, published), effectiveDate: null, publishedAt: published,
        body: 'altro' as const, discipline: 'generale' as const, category: 'Documenti recenti', preselected: false,
      }];
    });
  } catch (error) {
    errors.push({ site: 'campania', category: 'Documenti recenti', message: error instanceof Error ? error.message : 'lettura non riuscita' });
    return [];
  }
}

// ---- Firma: l'importazione accetta solo documenti proposti dalla ricerca ---------

function sign(candidate: Candidate) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error('Configurazione mancante.');
  return createHmac('sha256', createHash('sha256').update(`discovery:${secret}`).digest())
    .update(JSON.stringify(candidate)).digest('base64url');
}

export function verifyCandidate(value: unknown, token: unknown): Candidate | null {
  if (!value || typeof value !== 'object' || typeof token !== 'string') return null;
  const c = value as Candidate;
  const candidate: Candidate = {
    site: c.site, url: c.url, title: c.title, sourceTitle: c.sourceTitle, versionLabel: c.versionLabel,
    effectiveDate: c.effectiveDate, publishedAt: c.publishedAt, body: c.body, discipline: c.discipline,
    category: c.category, preselected: c.preselected,
  };
  const expected = sign(candidate);
  return expected.length === token.length && expected === token ? candidate : null;
}

/** Legge i tre siti e indica, per ogni documento, se è nuovo o già passato dall'archivio. */
export async function scanSites(): Promise<ScanResult> {
  const errors: ScanResult['errors'] = [];
  const [wt, fita, campania] = await Promise.all([scanWt(errors), scanFita(errors), scanCampania(errors)]);
  const all = [...wt, ...fita, ...campania];
  const unique = [...new Map(all.map(candidate => [candidate.url, candidate])).values()];

  const statusByUrl = new Map<string, 'imported' | 'rejected'>();
  const urls = unique.map(candidate => candidate.url);
  for (let start = 0; start < urls.length; start += 100) {
    const { data, error } = await supabaseAdmin().from('source_versions')
      .select('original_url, status').in('original_url', urls.slice(start, start + 100));
    if (error) throw error;
    for (const row of data as Array<{ original_url: string; status: string }>) {
      if (statusByUrl.get(row.original_url) !== 'imported') statusByUrl.set(row.original_url, row.status === 'rejected' ? 'rejected' : 'imported');
    }
  }
  return {
    candidates: unique.map(candidate => ({ ...candidate, token: sign(candidate), status: statusByUrl.get(candidate.url) ?? 'new' })),
    errors,
  };
}

export type ImportOutcome =
  | { result: 'imported'; sourceId: string; sourceTitle: string; versionLabel: string; pageCount: number; emptyPages: number; newSource: boolean }
  | { result: 'skipped'; reason: string };

/** Scarica un documento proposto e lo aggiunge all'archivio come bozza. */
export async function importCandidate(candidate: Candidate, userId: string): Promise<ImportOutcome> {
  const db = supabaseAdmin();
  const { data: sameUrl } = await db.from('source_versions').select('id').eq('original_url', candidate.url).limit(1);
  if (sameUrl?.length) return { result: 'skipped', reason: 'già importato in precedenza' };

  const { bytes } = await fetchSourcePdf(candidate.url);
  // Lo stesso file può essere pubblicato da più enti (la FITA ripubblica i regolamenti WT): si importa una volta sola.
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const { data: sameFile } = await db.from('source_versions')
    .select('version_label, official_sources (title)').eq('file_sha256', sha256).neq('status', 'rejected').limit(1);
  if (sameFile?.length) {
    const existing = sameFile[0] as unknown as { version_label: string; official_sources: { title: string } | null };
    return { result: 'skipped', reason: `stesso file già presente in “${existing.official_sources?.title ?? 'archivio'}”` };
  }

  // Nuova edizione di un documento già in archivio: stessa scheda (stesso ente e titolo).
  const { data: existingSources } = await db.from('official_sources').select('id, title').eq('body', candidate.body);
  const match = (existingSources as Array<{ id: string; title: string }> | null)
    ?.find(source => source.title.trim().toLowerCase() === candidate.sourceTitle.trim().toLowerCase());
  let sourceId = match?.id;
  const newSource = !sourceId;
  if (!sourceId) {
    const { data, error } = await db.from('official_sources').insert({
      title: candidate.sourceTitle, body: candidate.body, discipline: candidate.discipline,
      official_url: candidate.site === 'wt' ? `${WT_BASE}/inside/documents/rar/list` : candidate.site === 'fita' ? FITA_BASE : 'https://www.taekwondocampano.it/',
      created_by: userId,
    }).select('id').single();
    if (error) throw error;
    sourceId = data.id as string;
  }

  try {
    const fileName = `${candidate.title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 120) || 'documento'}.pdf`;
    const imported = await importVersion({
      sourceId, bytes, fileName, originalUrl: candidate.url, versionLabel: candidate.versionLabel,
      effectiveDate: candidate.effectiveDate,
      notes: `Trovato con “Cerca nuovi documenti” su ${SITE_LABEL[candidate.site]} (${candidate.category}): “${candidate.title}”.`.slice(0, 1000),
      userId,
    });
    return {
      result: 'imported', sourceId, sourceTitle: candidate.sourceTitle, versionLabel: candidate.versionLabel,
      pageCount: imported.pageCount, emptyPages: imported.emptyPages, newSource,
    };
  } catch (error) {
    // Una scheda appena creata e rimasta vuota non serve.
    if (newSource) await db.from('official_sources').delete().eq('id', sourceId);
    if (error instanceof SourceError && error.status === 409) return { result: 'skipped', reason: error.message };
    throw error;
  }
}

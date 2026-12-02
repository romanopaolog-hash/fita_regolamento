import 'server-only';
import { createHash } from 'node:crypto';
import { extractText, getDocumentProxy } from 'unpdf';
import { STORAGE_BUCKET, supabaseAdmin } from './supabase-admin';
import { removeFiles } from './storage';

// Fonti ufficiali: documenti (WT, FITA, ETU) e loro versioni in PDF, con bozza e approvazione.

export const SOURCE_BODIES = ['WT', 'FITA', 'ETU', 'altro'] as const;
export const SOURCE_DISCIPLINES = ['kyorugi', 'poomsae', 'freestyle', 'para', 'generale'] as const;
export type SourceBody = typeof SOURCE_BODIES[number];
export type SourceDiscipline = typeof SOURCE_DISCIPLINES[number];
export type VersionStatus = 'draft' | 'current' | 'superseded' | 'rejected';

export const SOURCE_UPLOAD_PREFIX = 'fita-regolamento/sources-upload/';
const SOURCE_FILE_PREFIX = 'fita-regolamento/sources/';
export const MAX_SOURCE_SIZE = 50 * 1024 * 1024; // limite per file di Supabase Storage (piano gratuito)
// Pagina considerata "senza testo" (probabile scansione): non utilizzabile per ricerca e citazioni.
const EMPTY_PAGE_CHARS = 20;

export type SourceVersion = {
  id: string;
  status: VersionStatus;
  versionLabel: string;
  effectiveDate: string | null;
  notes: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  emptyPages: number;
  originalUrl: string | null;
  importedAt: string;
  reviewedAt: string | null;
};

export type OfficialSource = {
  id: string;
  title: string;
  body: SourceBody;
  discipline: SourceDiscipline;
  officialUrl: string | null;
  createdAt: string;
  versions: SourceVersion[];
};

export class SourceError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

type VersionRow = {
  id: string; source_id: string; status: VersionStatus; version_label: string; effective_date: string | null;
  notes: string; file_name: string; file_size: number; page_count: number; empty_pages: number;
  original_url: string | null; imported_at: string; reviewed_at: string | null;
};
type SourceRow = {
  id: string; title: string; body: SourceBody; discipline: SourceDiscipline; official_url: string | null;
  created_at: string; source_versions: VersionRow[];
};

const toVersion = (row: VersionRow): SourceVersion => ({
  id: row.id,
  status: row.status,
  versionLabel: row.version_label,
  effectiveDate: row.effective_date,
  notes: row.notes,
  fileName: row.file_name,
  fileSize: row.file_size,
  pageCount: row.page_count,
  emptyPages: row.empty_pages,
  originalUrl: row.original_url,
  importedAt: row.imported_at,
  reviewedAt: row.reviewed_at,
});

/** Elenco dei documenti. Chi non è admin vede solo versioni in vigore e storiche. */
export async function listSources(includeReview: boolean): Promise<OfficialSource[]> {
  const { data, error } = await supabaseAdmin()
    .from('official_sources')
    .select('id, title, body, discipline, official_url, created_at, source_versions (id, source_id, status, version_label, effective_date, notes, file_name, file_size, page_count, empty_pages, original_url, imported_at, reviewed_at)')
    .order('body').order('title');
  if (error) throw error;
  const visible = (status: VersionStatus) => includeReview || status === 'current' || status === 'superseded';
  return (data as SourceRow[]).map(row => ({
    id: row.id,
    title: row.title,
    body: row.body,
    discipline: row.discipline,
    officialUrl: row.official_url,
    createdAt: row.created_at,
    versions: row.source_versions
      .filter(version => visible(version.status))
      .sort((a, b) => b.imported_at.localeCompare(a.imported_at))
      .map(toVersion),
  }));
}

export function cleanUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' ? url.toString().slice(0, 500) : null;
  } catch { return null; }
}

export async function createSource(input: { title: string; body: SourceBody; discipline: SourceDiscipline; officialUrl: string | null }, userId: string) {
  const { data, error } = await supabaseAdmin().from('official_sources').insert({
    title: input.title, body: input.body, discipline: input.discipline, official_url: input.officialUrl, created_by: userId,
  }).select('id').single();
  if (error) throw error;
  return data.id as string;
}

/** Elimina un documento solo se non è mai stato in vigore: lo storico pubblicato non si cancella. */
export async function deleteSource(sourceId: string) {
  const db = supabaseAdmin();
  const { data, error } = await db.from('source_versions').select('status, file_path').eq('source_id', sourceId);
  if (error) throw error;
  if (data.some(row => row.status === 'current' || row.status === 'superseded')) {
    throw new SourceError('Il documento ha versioni pubblicate e non può essere eliminato.', 409);
  }
  const { error: deleteError } = await db.from('official_sources').delete().eq('id', sourceId);
  if (deleteError) throw deleteError;
  await removeFiles(data.map(row => row.file_path).filter((path): path is string => Boolean(path))).catch(() => {});
}

// ---- Importazione ---------------------------------------------------------

/** Host da cui l'admin può importare un PDF tramite link (configurabile con SOURCE_URL_HOSTS). */
function allowedHosts() {
  const configured = process.env.SOURCE_URL_HOSTS?.split(',').map(host => host.trim().toLowerCase()).filter(Boolean);
  return configured?.length ? configured : ['worldtaekwondo.org', 'taekwondoitalia.it', 'taekwondocampano.it'];
}

function hostAllowed(hostname: string) {
  const host = hostname.toLowerCase();
  return allowedHosts().some(allowed => host === allowed || host.endsWith(`.${allowed}`));
}

/**
 * Scarica un PDF su richiesta esplicita di un admin (una sola richiesta, nessuna scansione del sito).
 * Solo https e host consentiti, ricontrollati a ogni reindirizzamento; tempo e dimensione limitati.
 */
export async function fetchSourcePdf(rawUrl: string): Promise<{ bytes: Uint8Array; fileName: string; finalUrl: string }> {
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new SourceError('Link non valido.'); }
  // Il sito della WT è lento (circa 150 KB/s): 2 minuti bastano per un regolamento di qualche MB.
  const deadline = AbortSignal.timeout(120_000);

  for (let hop = 0; hop < 4; hop++) {
    if (url.protocol !== 'https:' || !hostAllowed(url.hostname)) {
      throw new SourceError(`Si possono importare link solo da: ${allowedHosts().join(', ')}. In alternativa carica il PDF dal computer.`);
    }
    const response = await fetch(url, {
      redirect: 'manual',
      signal: deadline,
      headers: { Accept: 'application/pdf', 'User-Agent': 'Portale arbitri FITA (importazione su richiesta di un admin)' },
    }).catch(() => { throw new SourceError('Il sito di origine non risponde. Scarica il PDF e caricalo dal computer.', 502); });

    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get('location');
      if (!next) break;
      url = new URL(next, url);
      continue;
    }
    if (!response.ok || !response.body) {
      throw new SourceError(`Il sito di origine ha risposto ${response.status}. Scarica il PDF e caricalo dal computer.`, 502);
    }
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > MAX_SOURCE_SIZE) throw new SourceError('Il PDF supera i 50 MB.', 413);

    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        throw new SourceError('Il sito di origine è troppo lento: download interrotto dopo 2 minuti. Riprova più tardi o carica il PDF dal computer.', 504);
      });
      if (done) break;
      size += value.byteLength;
      if (size > MAX_SOURCE_SIZE) { await reader.cancel(); throw new SourceError('Il PDF supera i 50 MB.', 413); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const fileName = decodeURIComponent(url.pathname.split('/').pop() || 'documento.pdf').slice(0, 200) || 'documento.pdf';
    return { bytes, fileName, finalUrl: url.toString() };
  }
  throw new SourceError('Troppi reindirizzamenti dal sito di origine.', 502);
}

/** Legge un PDF caricato dal browser nell'area temporanea. */
export async function readUploadedPdf(path: string): Promise<Uint8Array> {
  if (!path.startsWith(SOURCE_UPLOAD_PREFIX) || !/^[\w/-]+\.pdf$/.test(path)) throw new SourceError('Caricamento non valido.');
  const { data, error } = await supabaseAdmin().storage.from(STORAGE_BUCKET).download(path);
  if (error || !data) throw new SourceError('File caricato non trovato. Riprova il caricamento.', 404);
  if (data.size > MAX_SOURCE_SIZE) throw new SourceError('Il PDF supera i 50 MB.', 413);
  return new Uint8Array(await data.arrayBuffer());
}

const isPdf = (bytes: Uint8Array) =>
  bytes.length > 5 && String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-';

/** Testo di ogni pagina del PDF. */
async function extractPages(bytes: Uint8Array) {
  try {
    // pdf.js può consumare il buffer: gli si passa una copia.
    const pdf = await getDocumentProxy(bytes.slice());
    const { totalPages, text } = await extractText(pdf, { mergePages: false });
    await pdf.loadingTask.destroy(); // libera la memoria (il piano gratuito di Render ha 512 MB)
    return { totalPages, pages: text.map(page => page.replace(/\u0000/g, '').trim()) };
  } catch {
    throw new SourceError('Il PDF non si apre: potrebbe essere danneggiato o protetto da password.');
  }
}

/** Crea una bozza da un PDF: verifica, impronta, testo delle pagine e archiviazione. */
export async function importVersion(input: {
  sourceId: string;
  bytes: Uint8Array;
  fileName: string;
  originalUrl: string | null;
  versionLabel: string;
  effectiveDate: string | null;
  notes: string;
  userId: string;
}) {
  const db = supabaseAdmin();
  if (!isPdf(input.bytes)) throw new SourceError('Il file non è un PDF.');

  const { data: source, error: sourceError } = await db.from('official_sources').select('id').eq('id', input.sourceId).maybeSingle();
  if (sourceError) throw sourceError;
  if (!source) throw new SourceError('Documento non trovato.', 404);

  const sha256 = createHash('sha256').update(input.bytes).digest('hex');
  const { data: duplicate } = await db.from('source_versions').select('version_label')
    .eq('source_id', input.sourceId).eq('file_sha256', sha256).neq('status', 'rejected').maybeSingle();
  if (duplicate) throw new SourceError(`Questo PDF è già stato importato come "${duplicate.version_label}".`, 409);

  const { totalPages, pages } = await extractPages(input.bytes);
  const emptyPages = pages.filter(page => page.length < EMPTY_PAGE_CHARS).length;

  const versionId = crypto.randomUUID();
  const filePath = `${SOURCE_FILE_PREFIX}${input.sourceId}/${versionId}.pdf`;
  const { error: uploadError } = await db.storage.from(STORAGE_BUCKET)
    .upload(filePath, input.bytes, { contentType: 'application/pdf', upsert: false });
  if (uploadError) throw uploadError;

  const fileName = input.fileName.toLowerCase().endsWith('.pdf') ? input.fileName : `${input.fileName}.pdf`;
  const { error: insertError } = await db.from('source_versions').insert({
    id: versionId,
    source_id: input.sourceId,
    version_label: input.versionLabel,
    effective_date: input.effectiveDate,
    notes: input.notes,
    file_path: filePath,
    file_name: fileName.slice(0, 200),
    file_sha256: sha256,
    file_size: input.bytes.byteLength,
    page_count: totalPages,
    empty_pages: emptyPages,
    original_url: input.originalUrl,
    imported_by: input.userId,
  });
  if (insertError) {
    await removeFiles([filePath]).catch(() => {});
    if (insertError.code === '23505') throw new SourceError('Questo PDF è già stato importato.', 409);
    throw insertError;
  }

  // Le pagine si salvano a blocchi per non superare la dimensione massima di una richiesta.
  const rows = pages.map((text, index) => ({ version_id: versionId, page_number: index + 1, text }));
  for (let start = 0; start < rows.length; start += 100) {
    const { error } = await db.from('source_pages').insert(rows.slice(start, start + 100));
    if (error) {
      await db.from('source_versions').delete().eq('id', versionId);
      await removeFiles([filePath]).catch(() => {});
      throw error;
    }
  }
  return { versionId, pageCount: totalPages, emptyPages };
}

// ---- Revisione -------------------------------------------------------------

export async function approveVersion(versionId: string, userId: string) {
  const { data, error } = await supabaseAdmin().rpc('approve_source_version', { p_version: versionId, p_user: userId });
  if (error) throw error;
  if (data !== true) throw new SourceError('La versione non è più una bozza.', 409);
}

/** Scarta una bozza: il file si elimina, la riga resta come traccia della revisione. */
export async function rejectVersion(versionId: string, userId: string) {
  const db = supabaseAdmin();
  const { data: draft, error: readError } = await db.from('source_versions')
    .select('file_path').eq('id', versionId).eq('status', 'draft').maybeSingle();
  if (readError) throw readError;
  if (!draft) throw new SourceError('La versione non è più una bozza.', 409);

  const { data, error } = await db.from('source_versions')
    .update({ status: 'rejected', reviewed_by: userId, reviewed_at: new Date().toISOString(), file_path: null })
    .eq('id', versionId).eq('status', 'draft')
    .select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new SourceError('La versione non è più una bozza.', 409);
  await db.from('source_pages').delete().eq('version_id', versionId);
  if (draft.file_path) await removeFiles([draft.file_path as string]).catch(() => {});
}

/** Percorso del file di una versione, con il controllo di chi può vederla. */
export async function versionFile(versionId: string, includeReview: boolean, published?: Set<string>) {
  const { data, error } = await supabaseAdmin().from('source_versions')
    .select('status, file_path, file_name, source_id').eq('id', versionId).maybeSingle();
  if (error) throw error;
  if (!data?.file_path) return null;
  if (!includeReview && data.status !== 'current' && data.status !== 'superseded') return null;
  if (!includeReview && published && !published.has(data.source_id as string)) return null;
  return { path: data.file_path as string, fileName: data.file_name as string };
}

/** Anteprima per la revisione: pagine senza testo e inizio del testo estratto. */
export async function versionPreview(versionId: string) {
  const { data, error } = await supabaseAdmin().from('source_pages')
    .select('page_number, text').eq('version_id', versionId).order('page_number').limit(500);
  if (error) throw error;
  const rows = data as Array<{ page_number: number; text: string }>;
  return {
    emptyPageNumbers: rows.filter(row => row.text.length < EMPTY_PAGE_CHARS).map(row => row.page_number).slice(0, 50),
    sample: rows.filter(row => row.text.length >= EMPTY_PAGE_CHARS).slice(0, 3)
      .map(row => ({ page: row.page_number, text: row.text.slice(0, 600) })),
  };
}

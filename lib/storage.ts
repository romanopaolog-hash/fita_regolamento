import 'server-only';
import { STORAGE_BUCKET, supabaseAdmin } from './supabase-admin';

export type ContentKey = 'articles' | 'news';

// L'"etag" esposto alle API è la versione della riga, così il client non cambia.
const toEtag = (version: number) => `v${version}`;
const fromEtag = (etag: string | null | undefined) =>
  typeof etag === 'string' && /^v\d+$/.test(etag) ? Number(etag.slice(1)) : null;

export async function readContent<T>(key: ContentKey): Promise<{ data: T | null; etag: string | null }> {
  const { data, error } = await supabaseAdmin()
    .from('content_documents')
    .select('data, version')
    .eq('key', key)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { data: null, etag: null };
  return { data: data.data as T, etag: toEtag(data.version) };
}

/** Salva solo se `etag` corrisponde alla versione corrente. Restituisce il nuovo etag, o null se c'è un conflitto. */
export async function saveContent(key: ContentKey, value: unknown, etag: string | null, userId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin().rpc('save_content', {
    p_key: key,
    p_data: value,
    p_expected_version: fromEtag(etag),
    p_user: userId,
  });
  if (error) throw error;
  return typeof data === 'number' ? toEtag(data) : null;
}

export async function uploadFile(path: string, body: Blob | ArrayBuffer, contentType: string) {
  const { error } = await supabaseAdmin().storage.from(STORAGE_BUCKET).upload(path, body, { contentType, upsert: false });
  if (error) throw error;
}

/** URL firmato per caricare un file direttamente dal browser, senza passare dal server. */
export async function createUploadUrl(path: string) {
  const { data, error } = await supabaseAdmin().storage.from(STORAGE_BUCKET).createSignedUploadUrl(path);
  if (error) throw error;
  return data.signedUrl;
}

/** URL firmato e temporaneo per leggere un file privato. Con `downloadName` il browser lo scarica. */
export async function signedFileUrl(path: string, downloadName?: string, expiresIn = 3600) {
  const { data, error } = await supabaseAdmin().storage.from(STORAGE_BUCKET)
    .createSignedUrl(path, expiresIn, downloadName ? { download: downloadName } : undefined);
  if (error) return null;
  return data.signedUrl;
}

export async function removeFiles(paths: string[]) {
  if (!paths.length) return;
  const { error } = await supabaseAdmin().storage.from(STORAGE_BUCKET).remove(paths);
  if (error) throw error;
}

export const ARTICLE_MEDIA_PREFIX = 'fita-regolamento/media/';
// Limite per file del piano gratuito di Supabase Storage.
export const ARTICLE_MEDIA_MAX_BYTES = 50 * 1024 * 1024;

export const ARTICLE_MEDIA_TYPES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  mp4: 'video/mp4',
  m4v: 'video/x-m4v',
  mov: 'video/quicktime',
  webm: 'video/webm',
} as const;

export async function uploadArticleMedia(file: File, videoOnly = false) {
  type Extension = keyof typeof ARTICLE_MEDIA_TYPES;
  const extension = file.name.split('.').pop()?.toLowerCase() as Extension;
  const contentType = (Object.values(ARTICLE_MEDIA_TYPES).find(type => type === file.type)
    ?? (Object.hasOwn(ARTICLE_MEDIA_TYPES, extension) ? ARTICLE_MEDIA_TYPES[extension] : undefined));
  if (!contentType || (videoOnly && !contentType.startsWith('video/'))) {
    throw new Error(videoOnly
      ? 'Scegli un video MP4, MOV o WebM.'
      : 'Scegli una foto JPG, PNG, WebP, GIF o AVIF, oppure un video MP4, MOV o WebM.');
  }
  if (!file.size || file.size > ARTICLE_MEDIA_MAX_BYTES) {
    throw new Error('Scegli un file non vuoto fino a 50 MB.');
  }

  const suffix = Object.entries(ARTICLE_MEDIA_TYPES).find(([, type]) => type === contentType)?.[0];
  const pathname = `${ARTICLE_MEDIA_PREFIX}${crypto.randomUUID()}.${suffix}`;

  // 1. Il server autorizza il caricamento e restituisce un URL firmato.
  const ticket = await fetch('/api/articles/media', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pathname, contentType, size: file.size }),
  });
  const result = await ticket.json().catch(() => null) as { uploadUrl?: string; error?: string } | null;
  if (!ticket.ok || !result?.uploadUrl) throw new Error(result?.error || 'Impossibile autorizzare il caricamento.');

  // 2. Il browser carica il file direttamente su Supabase Storage.
  const upload = await fetch(result.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType, 'x-upsert': 'false' },
    body: file,
  });
  if (!upload.ok) throw new Error('Caricamento del file non riuscito.');

  return {
    url: `/api/articles/media?pathname=${encodeURIComponent(pathname)}`,
    type: contentType.startsWith('video/') ? 'video' as const : 'image' as const,
  };
}

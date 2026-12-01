import { ARTICLE_MEDIA_MAX_BYTES, ARTICLE_MEDIA_PREFIX, ARTICLE_MEDIA_TYPES } from '../../../../lib/article-media';
import { auth, accountsClient } from '../../../../lib/auth-server';
import { isAccountApproved } from '../../../../lib/account-approval';
import { createUploadUrl, signedFileUrl, uploadFile } from '../../../../lib/storage';

const MAX_MEDIA_SIZE = 4 * 1024 * 1024;
const noStore = { 'Cache-Control': 'no-store, max-age=0' };
const allowedTypes: readonly string[] = Object.values(ARTICLE_MEDIA_TYPES);
const pathnamePattern = new RegExp(`^${ARTICLE_MEDIA_PREFIX}[a-f0-9-]{36}\\.[a-z0-9]+$`);

function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (!origin || !host) return false;

  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

async function getApprovedUser() {
  const { userId } = await auth();
  if (!userId) return { response: Response.json({ error: 'Accesso richiesto.' }, { status: 401, headers: noStore }) };

  const accounts = await accountsClient();
  const user = await accounts.users.getUser(userId);
  if (!isAccountApproved(user)) {
    return { response: Response.json({ error: 'Il tuo account è in attesa di approvazione.' }, { status: 403, headers: noStore }) };
  }
  return { accounts, user };
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: 'Richiesta non valida.' }, { status: 403, headers: noStore });
  }

  try {
    const access = await getApprovedUser();
    if ('response' in access) return access.response;
    if (access.user.publicMetadata.role !== 'admin') {
      return Response.json({ error: 'Permessi admin richiesti.' }, { status: 403, headers: noStore });
    }

    // File grandi: il browser chiede un URL firmato e carica direttamente su Supabase.
    if (request.headers.get('content-type')?.startsWith('application/json')) {
      const body = await request.json() as { pathname?: unknown; contentType?: unknown; size?: unknown };
      if (typeof body.pathname !== 'string' || !pathnamePattern.test(body.pathname)
        || typeof body.contentType !== 'string' || !allowedTypes.includes(body.contentType)
        || typeof body.size !== 'number' || body.size <= 0 || body.size > ARTICLE_MEDIA_MAX_BYTES) {
        return Response.json({ error: 'File non valido.' }, { status: 400, headers: noStore });
      }
      const uploadUrl = await createUploadUrl(body.pathname);
      return Response.json({ uploadUrl, pathname: body.pathname }, { headers: noStore });
    }

    const contentLength = Number(request.headers.get('content-length') || 0);
    if (contentLength > MAX_MEDIA_SIZE + 64 * 1024) {
      return Response.json({ error: 'Il file supera il limite di 4 MB.' }, { status: 413, headers: noStore });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    // Stesso elenco dei caricamenti dal browser: SVG e altri formati con script sono rifiutati.
    if (!(file instanceof File) || !allowedTypes.includes(file.type)) {
      return Response.json({ error: 'Seleziona un’immagine o un video.' }, { status: 400, headers: noStore });
    }
    if (file.size > MAX_MEDIA_SIZE) {
      return Response.json({ error: 'Il file supera il limite di 4 MB.' }, { status: 413, headers: noStore });
    }

    const extension = Object.entries(ARTICLE_MEDIA_TYPES).find(([, type]) => type === file.type)?.[0] ?? 'bin';
    const pathname = `${ARTICLE_MEDIA_PREFIX}${crypto.randomUUID()}.${extension}`;
    await uploadFile(pathname, file, file.type);

    const url = `/api/articles/media?pathname=${encodeURIComponent(pathname)}`;
    return Response.json({ url, pathname }, { headers: noStore });
  } catch (error) {
    console.error('[article-media] upload failed', error);
    return Response.json({ error: 'Impossibile caricare il file.' }, { status: 503, headers: noStore });
  }
}

export async function GET(request: Request) {
  try {
    const access = await getApprovedUser();
    if ('response' in access) return access.response;

    const pathname = new URL(request.url).searchParams.get('pathname');
    if (!pathname || !pathname.startsWith(ARTICLE_MEDIA_PREFIX) || pathname.includes('..') || pathname.includes('\\')) {
      return Response.json({ error: 'File non valido.' }, { status: 400, headers: noStore });
    }

    // URL firmato di un'ora: immagini e video arrivano da Supabase, con supporto allo scorrimento dei video.
    const signed = await signedFileUrl(pathname);
    if (!signed) return new Response('File non trovato.', { status: 404, headers: noStore });
    return Response.redirect(signed, 302);
  } catch (error) {
    console.error('[article-media] read failed', error);
    return new Response('Impossibile leggere il file.', { status: 503, headers: noStore });
  }
}

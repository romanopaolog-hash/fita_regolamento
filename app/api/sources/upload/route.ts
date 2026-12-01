import { requireAccess } from '../../../../lib/access';
import { fail, noStore, sameOrigin } from '../../../../lib/auth-routes';
import { createUploadUrl } from '../../../../lib/storage';
import { MAX_SOURCE_SIZE, SOURCE_UPLOAD_PREFIX } from '../../../../lib/sources';

// Autorizza il caricamento diretto di un PDF dal browser in un'area temporanea.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    const { size } = await request.json() as { size?: unknown };
    if (typeof size !== 'number' || size <= 0) return fail('File non valido.', 400);
    if (size > MAX_SOURCE_SIZE) return fail('Il PDF supera i 50 MB.', 413);
    const pathname = `${SOURCE_UPLOAD_PREFIX}${crypto.randomUUID()}.pdf`;
    const uploadUrl = await createUploadUrl(pathname);
    return Response.json({ uploadUrl, pathname }, { headers: noStore });
  } catch (error) {
    console.error('[sources] upload url failed', error);
    return fail('Impossibile autorizzare il caricamento.', 503);
  }
}

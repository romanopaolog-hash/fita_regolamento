import { requireAccess } from '../../../../lib/access';
import { fail, noStore, sameOrigin } from '../../../../lib/auth-routes';
import { SourceError } from '../../../../lib/sources';
import { setPublication } from '../../../../lib/section-publish';

const isId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
const isKey = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{1,80}$/.test(value);

// Pubblica o toglie un documento ufficiale dalla scheda Documenti di una sezione (solo admin).
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    const body = await request.json() as Record<string, unknown>;
    if (!isId(body.sourceId) || !isKey(body.sectionId) || !isKey(body.tabId) || typeof body.publish !== 'boolean') {
      return fail('Richiesta non valida.', 400);
    }
    const result = await setPublication({
      sourceId: body.sourceId, sectionId: body.sectionId, tabId: body.tabId, publish: body.publish, userId: access.userId,
    });
    return Response.json(result, { headers: noStore });
  } catch (error) {
    if (error instanceof SourceError) return fail(error.message, error.status);
    console.error('[sources/publish] failed', error);
    return fail('Pubblicazione non riuscita.', 503);
  }
}

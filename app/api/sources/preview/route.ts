import { requireAccess } from '../../../../lib/access';
import { fail, noStore } from '../../../../lib/auth-routes';
import { versionPreview } from '../../../../lib/sources';

// Per la revisione delle bozze: pagine senza testo e inizio del testo estratto.
export async function GET(request: Request) {
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    const versionId = new URL(request.url).searchParams.get('version') || '';
    if (!/^[0-9a-f-]{36}$/.test(versionId)) return fail('Versione non valida.', 400);
    return Response.json(await versionPreview(versionId), { headers: noStore });
  } catch (error) {
    console.error('[sources] preview failed', error);
    return fail('Impossibile leggere l\'anteprima.', 503);
  }
}

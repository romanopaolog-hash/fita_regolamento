import { requireAccess } from '../../../../lib/access';
import { fail, noStore, sameOrigin } from '../../../../lib/auth-routes';
import { aiStats } from '../../../../lib/ai-stats';
import { indexStatus, indexVersion } from '../../../../lib/chat';
import { articleIndexStatus } from '../../../../lib/article-index';
import { getAiSettings, saveAiSettings } from '../../../../lib/ai-settings';

// Pannello admin dell'assistente AI: fornitori, modelli, consumi, quote rimaste e stato dell'indice.
export async function GET() {
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    const [stats, index, articles, settings] = await Promise.all([aiStats(), indexStatus(), articleIndexStatus(), getAiSettings()]);
    return Response.json({ ...stats, index, articles, settings }, { headers: noStore });
  } catch (error) {
    console.error('[admin/ai] stats failed', error);
    return fail('Impossibile leggere le statistiche dell\'AI.', 503);
  }
}

// Ricostruisce l'indice di una versione in vigore (o di tutte).
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    const { versionId } = await request.json() as { versionId?: unknown };
    const targets = typeof versionId === 'string' && /^[0-9a-f-]{36}$/.test(versionId)
      ? [versionId]
      : (await indexStatus()).map(item => item.versionId);
    let chunks = 0;
    for (const id of targets) chunks += (await indexVersion(id)).chunks;
    return Response.json({ versions: targets.length, chunks }, { headers: noStore });
  } catch (error) {
    console.error('[admin/ai] reindex failed', error);
    return fail('Indicizzazione non riuscita: l\'AI potrebbe aver raggiunto il limite di oggi. Riprova domani.', 503);
  }
}

// Impostazioni dell'assistente (solo admin): per ora, se usare anche i documenti ufficiali.
export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    const body = await request.json() as { documentsEnabled?: unknown };
    if (typeof body.documentsEnabled !== 'boolean') return fail('Impostazione non valida.', 400);
    return Response.json({ settings: await saveAiSettings({ documentsEnabled: body.documentsEnabled }) }, { headers: noStore });
  } catch (error) {
    console.error('[admin/ai] settings failed', error);
    return fail('Impossibile salvare l\'impostazione.', 503);
  }
}

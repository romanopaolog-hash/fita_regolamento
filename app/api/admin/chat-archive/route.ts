import { requireAccess } from '../../../../lib/access';
import { fail, noStore, sameOrigin } from '../../../../lib/auth-routes';
import { deleteArchiveEntry, listArchive } from '../../../../lib/chat';

const OUTCOMES = new Set(['risposta', 'non_trovato', 'ricerca']);

// Archivio anonimo di domande e risposte, solo per gli admin.
export async function GET(request: Request) {
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    const params = new URL(request.url).searchParams;
    const outcome = params.get('outcome') || '';
    const result = await listArchive({
      outcome: OUTCOMES.has(outcome) ? outcome : undefined,
      query: (params.get('q') || '').trim().slice(0, 100) || undefined,
      offset: Math.max(0, Number(params.get('offset')) || 0),
    });
    return Response.json(result, { headers: noStore });
  } catch (error) {
    console.error('[admin/chat-archive] list failed', error);
    return fail('Impossibile leggere l\'archivio delle domande.', 503);
  }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    const { id } = await request.json() as { id?: unknown };
    if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return fail('Voce non valida.', 400);
    await deleteArchiveEntry(id);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (error) {
    console.error('[admin/chat-archive] delete failed', error);
    return fail('Impossibile eliminare la voce.', 503);
  }
}

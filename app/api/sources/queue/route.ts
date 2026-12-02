import { requireAccess } from '../../../../lib/access';
import { fail, noStore, sameOrigin } from '../../../../lib/auth-routes';
import { verifyCandidate, type Candidate } from '../../../../lib/source-discovery';
import { clearQueue, enqueue, queueStatus } from '../../../../lib/import-queue';

// Coda di importazione (solo admin): stato, aggiunta dei documenti scelti, pulizia del riepilogo.
export async function GET() {
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    return Response.json({ items: await queueStatus() }, { headers: noStore });
  } catch (error) {
    console.error('[sources/queue] status failed', error);
    return fail('Impossibile leggere la coda di importazione.', 503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; } catch { return fail('Richiesta non valida.', 400); }

  try {
    if (body.action === 'add') {
      if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 200) return fail('Nessun documento scelto.', 400);
      const candidates: Candidate[] = [];
      for (const entry of body.items as Array<{ candidate?: unknown; token?: unknown }>) {
        const candidate = verifyCandidate(entry?.candidate, entry?.token);
        if (!candidate) return fail('Documento non valido: rifai la ricerca.', 400);
        candidates.push(candidate);
      }
      const added = await enqueue(candidates, access.userId);
      return Response.json({ added, items: await queueStatus() }, { headers: noStore });
    }
    if (body.action === 'clear' && (body.what === 'finished' || body.what === 'waiting')) {
      await clearQueue(body.what);
      return Response.json({ items: await queueStatus() }, { headers: noStore });
    }
    return fail('Azione non valida.', 400);
  } catch (error) {
    console.error('[sources/queue] update failed', error);
    return fail('Operazione sulla coda non riuscita.', 503);
  }
}

import { requireAccess } from '../../../../lib/access';
import { fail, noStore, sameOrigin } from '../../../../lib/auth-routes';
import { SourceError } from '../../../../lib/sources';
import { importCandidate, scanSites, verifyCandidate } from '../../../../lib/source-discovery';

// "Cerca nuovi documenti" (solo admin):
// - action "scan": legge WT, FITA e Comitato campano e propone i documenti;
// - action "import": scarica un documento proposto e lo mette in archivio come bozza.
// Il browser importa un documento per richiesta, così ogni chiamata resta breve.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; } catch { return fail('Richiesta non valida.', 400); }

  if (body.action === 'scan') {
    try {
      return Response.json(await scanSites(), { headers: noStore });
    } catch (error) {
      console.error('[sources/discover] scan failed', error);
      return fail('Ricerca non riuscita. Riprova tra qualche minuto.', 503);
    }
  }

  if (body.action === 'import') {
    const candidate = verifyCandidate(body.candidate, body.token);
    if (!candidate) return fail('Documento non valido: rifai la ricerca.', 400);
    try {
      return Response.json(await importCandidate(candidate, access.userId), { headers: noStore });
    } catch (error) {
      if (error instanceof SourceError) return Response.json({ result: 'skipped', reason: error.message }, { headers: noStore });
      console.error('[sources/discover] import failed', error);
      return fail('Importazione non riuscita.', 503);
    }
  }

  return fail('Azione non valida.', 400);
}

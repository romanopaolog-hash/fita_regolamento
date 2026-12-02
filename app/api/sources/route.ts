import { requireAccess } from '../../../lib/access';
import { cleanText, fail, noStore, sameOrigin } from '../../../lib/auth-routes';
import {
  SOURCE_BODIES, SOURCE_DISCIPLINES, SourceError, cleanUrl, createSource, deleteSource, listSources,
  type SourceBody, type SourceDiscipline,
} from '../../../lib/sources';
import { readArticles } from '../../../lib/article-archive';
import { publishedSourceIds } from '../../../lib/visible-articles';
import { unpublishEverywhere } from '../../../lib/section-publish';

// Documenti ufficiali. Gli admin vedono l'archivio completo (bozze e scarti compresi);
// gli utenti solo i documenti pubblicati in una sezione visibile.
export async function GET() {
  const access = await requireAccess();
  if (access instanceof Response) return access;
  try {
    let sources = await listSources(access.isAdmin);
    if (!access.isAdmin) {
      const published = publishedSourceIds((await readArticles()).sections);
      sources = sources.filter(source => published.has(source.id));
    }
    return Response.json({ sources, isAdmin: access.isAdmin }, { headers: noStore });
  } catch (error) {
    console.error('[sources] list failed', error);
    return fail('Impossibile leggere i documenti ufficiali.', 503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    const body = await request.json() as Record<string, unknown>;
    const title = cleanText(body.title, 200);
    if (!title) return fail('Inserisci il titolo del documento.', 400);
    if (!SOURCE_BODIES.includes(body.body as SourceBody)) return fail('Ente non valido.', 400);
    if (!SOURCE_DISCIPLINES.includes(body.discipline as SourceDiscipline)) return fail('Disciplina non valida.', 400);
    if (body.officialUrl && !cleanUrl(body.officialUrl)) return fail('Il link alla pagina ufficiale deve iniziare con https://.', 400);
    const id = await createSource({
      title, body: body.body as SourceBody, discipline: body.discipline as SourceDiscipline, officialUrl: cleanUrl(body.officialUrl),
    }, access.userId);
    return Response.json({ id }, { status: 201, headers: noStore });
  } catch (error) {
    console.error('[sources] create failed', error);
    return fail('Impossibile creare il documento.', 503);
  }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    const { id } = await request.json() as { id?: unknown };
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return fail('Documento non valido.', 400);
    // Prima sparisce dalle sezioni, poi si cancellano file, testo e indice dell'AI.
    await unpublishEverywhere(id, access.userId);
    await deleteSource(id);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (error) {
    if (error instanceof SourceError) return fail(error.message, error.status);
    console.error('[sources] delete failed', error);
    return fail('Impossibile eliminare il documento.', 503);
  }
}

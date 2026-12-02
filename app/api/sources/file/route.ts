import { requireAccess } from '../../../../lib/access';
import { noStore } from '../../../../lib/auth-routes';
import { signedFileUrl } from '../../../../lib/storage';
import { versionFile } from '../../../../lib/sources';
import { readArticles } from '../../../../lib/article-archive';
import { publishedSourceIds } from '../../../../lib/visible-articles';

// Apre (o scarica, con download=1) il PDF di una versione tramite un URL firmato di 5 minuti.
export async function GET(request: Request) {
  const access = await requireAccess();
  if (access instanceof Response) return access;
  try {
    const params = new URL(request.url).searchParams;
    const versionId = params.get('version') || '';
    if (!/^[0-9a-f-]{36}$/.test(versionId)) return new Response('Versione non valida.', { status: 400, headers: noStore });
    // Gli utenti aprono solo i documenti pubblicati in una sezione; gli admin anche quelli in archivio.
    const published = access.isAdmin ? undefined : publishedSourceIds((await readArticles()).sections);
    const file = await versionFile(versionId, access.isAdmin, published);
    if (!file) return new Response('Documento non trovato.', { status: 404, headers: noStore });
    const name = file.fileName.replace(/[\r\n"/\\]/g, '_');
    const signed = await signedFileUrl(file.path, params.get('download') === '1' ? name : undefined, 300);
    if (!signed) return new Response('Documento non trovato.', { status: 404, headers: noStore });
    return Response.redirect(signed, 302);
  } catch (error) {
    console.error('[sources] file failed', error);
    return new Response('Impossibile aprire il documento.', { status: 503, headers: noStore });
  }
}

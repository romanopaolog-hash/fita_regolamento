import { requireAccess } from '../../../../lib/access';
import { cleanText, fail, noStore, sameOrigin } from '../../../../lib/auth-routes';
import { removeFiles } from '../../../../lib/storage';
import { indexVersion } from '../../../../lib/chat';
import {
  SourceError, approveVersion, cleanUrl, fetchSourcePdf, importVersion, readUploadedPdf, rejectVersion,
} from '../../../../lib/sources';

const isId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

// Importa un PDF come bozza: dal computer (già caricato nell'area temporanea) o da un link ufficiale.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  let stagingPath: string | null = null;
  try {
    const body = await request.json() as Record<string, unknown>;
    if (!isId(body.sourceId)) return fail('Documento non valido.', 400);
    const versionLabel = cleanText(body.versionLabel, 120);
    if (!versionLabel) return fail('Indica la versione, per esempio "Edizione giugno 2026".', 400);
    if (body.effectiveDate && !isDate(body.effectiveDate)) return fail('Data di entrata in vigore non valida.', 400);
    const notes = cleanText(body.notes, 1000);

    let file: { bytes: Uint8Array; fileName: string; originalUrl: string | null };
    if (body.mode === 'upload') {
      if (typeof body.pathname !== 'string') return fail('Caricamento non valido.', 400);
      stagingPath = body.pathname;
      const bytes = await readUploadedPdf(stagingPath);
      file = { bytes, fileName: cleanText(body.fileName, 200) || 'documento.pdf', originalUrl: cleanUrl(body.originalUrl) };
    } else if (body.mode === 'link') {
      const url = cleanUrl(body.url);
      if (!url) return fail('Il link deve iniziare con https://.', 400);
      const fetched = await fetchSourcePdf(url);
      file = { bytes: fetched.bytes, fileName: fetched.fileName, originalUrl: fetched.finalUrl };
    } else {
      return fail('Modalità di importazione non valida.', 400);
    }

    const result = await importVersion({
      sourceId: body.sourceId,
      ...file,
      versionLabel,
      effectiveDate: isDate(body.effectiveDate) ? body.effectiveDate : null,
      notes,
      userId: access.userId,
    });
    return Response.json(result, { status: 201, headers: noStore });
  } catch (error) {
    if (error instanceof SourceError) return fail(error.message, error.status);
    console.error('[sources] import failed', error);
    return fail('Importazione non riuscita. Riprova.', 503);
  } finally {
    // Il file temporaneo non serve più, comunque sia andata.
    if (stagingPath?.startsWith('fita-regolamento/sources-upload/')) await removeFiles([stagingPath]).catch(() => {});
  }
}

// Revisione di una bozza: approvare (diventa in vigore) o scartare.
export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess({ admin: true });
  if (access instanceof Response) return access;
  try {
    const body = await request.json() as { versionId?: unknown; action?: unknown };
    if (!isId(body.versionId)) return fail('Versione non valida.', 400);
    if (body.action === 'reject') {
      await rejectVersion(body.versionId, access.userId);
      return Response.json({ ok: true }, { headers: noStore });
    }
    if (body.action !== 'approve') return fail('Azione non valida.', 400);
    await approveVersion(body.versionId, access.userId);
    // La versione in vigore entra subito nell'indice dell'assistente AI. Se l'AI non è disponibile,
    // l'approvazione resta valida e l'indice si ricostruisce dal pannello AI.
    try {
      const { chunks } = await indexVersion(body.versionId);
      return Response.json({ ok: true, indexed: chunks }, { headers: noStore });
    } catch (error) {
      console.error('[sources] indexing failed', error);
      return Response.json({ ok: true, indexed: null }, { headers: noStore });
    }
  } catch (error) {
    if (error instanceof SourceError) return fail(error.message, error.status);
    console.error('[sources] review failed', error);
    return fail('Operazione non riuscita. Riprova.', 503);
  }
}

import { requireAccess } from '../../../lib/access';
import { fail, noStore, sameOrigin } from '../../../lib/auth-routes';
import { answerQuestion, consumeDailyQuota, recordLimitReached } from '../../../lib/chat';
import { getAiSettings } from '../../../lib/ai-settings';

const MAX_QUESTION = 500;

// Impostazioni che la chat deve conoscere: se l'admin permette di usare anche i documenti ufficiali.
export async function GET() {
  const access = await requireAccess();
  if (access instanceof Response) return access;
  try {
    const { documentsEnabled } = await getAiSettings();
    return Response.json({ documentsEnabled }, { headers: noStore });
  } catch {
    return Response.json({ documentsEnabled: true }, { headers: noStore });
  }
}

// Domanda all'assistente: risponde con gli articoli del portale e, se permesso, con i documenti ufficiali pubblicati.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess();
  if (access instanceof Response) return access;
  try {
    const body = await request.json() as { question?: unknown; includeDocuments?: unknown };
    const question = typeof body.question === 'string' ? body.question.replace(/\s+/g, ' ').trim() : '';
    if (question.length < 3) return fail('Scrivi una domanda.', 400);
    if (question.length > MAX_QUESTION) return fail(`La domanda può avere al massimo ${MAX_QUESTION} caratteri.`, 400);

    const quota = await consumeDailyQuota(access.userId, 'question');
    if (!quota.allowed) {
      await recordLimitReached();
      return fail(`Hai raggiunto il limite di ${quota.limit} domande per oggi. Riprova domani.`, 429);
    }
    // Documenti solo se l'admin li permette e l'utente li ha accesi nella sua chat (di default sono spenti).
    const { documentsEnabled } = await getAiSettings();
    const answer = await answerQuestion(question, documentsEnabled && body.includeDocuments === true);
    return Response.json({ ...answer, remaining: Math.max(0, quota.limit - quota.used) }, { headers: noStore });
  } catch (error) {
    console.error('[chat] failed', error);
    return fail('L\'assistente non è disponibile in questo momento. Riprova tra poco.', 503);
  }
}

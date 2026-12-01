import { requireAccess } from '../../../lib/access';
import { fail, noStore, sameOrigin } from '../../../lib/auth-routes';
import { answerQuestion, consumeDailyQuota, recordLimitReached } from '../../../lib/chat';

const MAX_QUESTION = 500;

// Domanda all'assistente: risponde solo con i documenti ufficiali in vigore, citando documento e pagina.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess();
  if (access instanceof Response) return access;
  try {
    const body = await request.json() as { question?: unknown };
    const question = typeof body.question === 'string' ? body.question.replace(/\s+/g, ' ').trim() : '';
    if (question.length < 3) return fail('Scrivi una domanda.', 400);
    if (question.length > MAX_QUESTION) return fail(`La domanda può avere al massimo ${MAX_QUESTION} caratteri.`, 400);

    const quota = await consumeDailyQuota(access.userId, 'question');
    if (!quota.allowed) {
      await recordLimitReached();
      return fail(`Hai raggiunto il limite di ${quota.limit} domande per oggi. Riprova domani.`, 429);
    }
    const answer = await answerQuestion(question);
    return Response.json({ ...answer, remaining: Math.max(0, quota.limit - quota.used) }, { headers: noStore });
  } catch (error) {
    console.error('[chat] failed', error);
    return fail('L\'assistente non è disponibile in questo momento. Riprova tra poco.', 503);
  }
}

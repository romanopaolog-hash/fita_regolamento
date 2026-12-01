import { requireAccess } from '../../../../lib/access';
import { fail, noStore, sameOrigin } from '../../../../lib/auth-routes';
import { AiError, transcribe } from '../../../../lib/ai';
import { consumeDailyQuota } from '../../../../lib/chat';

/** Circa 60 secondi di voce compressa. */
const MAX_AUDIO_BYTES = 1_500_000;

// Dettatura: l'audio viene trascritto e subito scartato, non viene mai salvato.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  const access = await requireAccess();
  if (access instanceof Response) return access;
  try {
    const declared = Number(request.headers.get('content-length') || 0);
    if (declared > MAX_AUDIO_BYTES + 64 * 1024) return fail('Registrazione troppo lunga: massimo un minuto.', 413);
    const form = await request.formData();
    const audio = form.get('audio');
    if (!(audio instanceof File) || audio.size === 0) return fail('Registrazione vuota.', 400);
    if (audio.size > MAX_AUDIO_BYTES) return fail('Registrazione troppo lunga: massimo un minuto.', 413);
    if (!/^audio\/(webm|ogg|mp4|mpeg|aac|x-m4a|wav)/.test(audio.type)) return fail('Formato audio non supportato.', 400);

    const quota = await consumeDailyQuota(access.userId, 'transcription');
    if (!quota.allowed) return fail(`Hai raggiunto il limite di ${quota.limit} dettature per oggi. Puoi scrivere la domanda.`, 429);

    const result = await transcribe(new Uint8Array(await audio.arrayBuffer()), audio.type);
    if (!result.text) return fail('Non ho sentito nessuna parola. Riprova parlando vicino al microfono.', 422);
    return Response.json({ text: result.text.slice(0, 500) }, { headers: noStore });
  } catch (error) {
    if (error instanceof AiError && error.exhausted) return fail('La dettatura non è disponibile ora. Puoi scrivere la domanda.', 503);
    console.error('[chat] transcription failed', error);
    return fail('Trascrizione non riuscita. Riprova o scrivi la domanda.', 503);
  }
}

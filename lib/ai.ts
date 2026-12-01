import 'server-only';
import { supabaseAdmin } from './supabase-admin';

// Fornitori AI: Cloudflare Workers AI (principale) e Groq (riserva, solo testo e trascrizione).
// Nessun contenuto viene salvato: nel registro ai_usage finiscono solo modello, esito e consumi.

// Il modello delle risposte si può cambiare da Render (AI_CHAT_MODEL) senza modificare il codice.
export const AI_MODELS = {
  cloudflareChat: process.env.AI_CHAT_MODEL || '@cf/mistralai/mistral-small-3.1-24b-instruct',
  cloudflareEmbedding: '@cf/baai/bge-m3',
  cloudflareTranscription: '@cf/openai/whisper-large-v3-turbo',
  groqChat: 'openai/gpt-oss-120b',
  groqTranscription: 'whisper-large-v3-turbo',
} as const;

/** Quota gratuita giornaliera di Workers AI (si azzera alle 00:00 UTC). */
export const CLOUDFLARE_DAILY_NEURONS = 10_000;

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };
export type Provider = 'cloudflare' | 'groq';

/** Errore di un fornitore. `exhausted` indica quota esaurita o limite raggiunto: si passa al successivo. */
export class AiError extends Error {
  constructor(message: string, public provider: Provider, public exhausted: boolean) { super(message); }
}

type UsageRow = {
  provider: Provider; model: string; kind: 'chat' | 'embedding' | 'transcription'; outcome: string;
  prompt_tokens?: number; completion_tokens?: number; audio_seconds?: number; neurons?: number; latency_ms: number;
  rate_remaining_requests?: number | null; rate_remaining_tokens?: number | null;
};

async function logUsage(row: UsageRow) {
  const { error } = await supabaseAdmin().from('ai_usage').insert(row);
  if (error) console.error('[ai] usage log failed', error.message);
}

const cloudflareConfigured = () => Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_AI_TOKEN);
const groqConfigured = () => Boolean(process.env.GROQ_API_KEY);

export function aiConfiguration() {
  return { cloudflare: cloudflareConfigured(), groq: groqConfigured(), models: AI_MODELS };
}

// ---- Cloudflare ------------------------------------------------------------

type CloudflareResult = {
  success?: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result?: Record<string, unknown> & { usage?: { prompt_tokens?: number; completion_tokens?: number; neurons?: number } };
};

async function cloudflareRun(model: string, body: unknown, kind: UsageRow['kind']) {
  if (!cloudflareConfigured()) throw new AiError('Cloudflare non configurato.', 'cloudflare', true);
  const started = Date.now();
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_AI_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    },
  ).catch(error => { throw new AiError(`Cloudflare non raggiungibile: ${error instanceof Error ? error.message : error}`, 'cloudflare', true); });
  const json = await response.json().catch(() => ({})) as CloudflareResult;
  const latency_ms = Date.now() - started;
  if (!response.ok || json.success === false || !json.result) {
    const message = json.errors?.map(e => `${e.code ?? ''} ${e.message ?? ''}`.trim()).join('; ') || `HTTP ${response.status}`;
    // 429 = limite o quota gratuita esaurita; 5xx = servizio in difficoltà. In entrambi i casi si passa alla riserva.
    const exhausted = response.status === 429 || response.status >= 500 || /quota|limit|allocation|neurons/i.test(message);
    await logUsage({ provider: 'cloudflare', model, kind, outcome: exhausted ? 'esaurito' : 'errore', latency_ms });
    throw new AiError(`Cloudflare: ${message}`, 'cloudflare', exhausted);
  }
  const usage = json.result.usage ?? {};
  return { result: json.result, usage, latency_ms };
}

/** Vettori di significato (bge-m3, multilingue): uno per testo. */
export async function embed(texts: string[]): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += 50) {
    const batch = texts.slice(start, start + 50);
    const { result, usage, latency_ms } = await cloudflareRun(AI_MODELS.cloudflareEmbedding, { text: batch }, 'embedding');
    const data = result.data as number[][] | undefined;
    if (!Array.isArray(data) || data.length !== batch.length) throw new AiError('Risposta di bge-m3 non valida.', 'cloudflare', false);
    vectors.push(...data);
    await logUsage({
      provider: 'cloudflare', model: AI_MODELS.cloudflareEmbedding, kind: 'embedding', outcome: 'ok',
      prompt_tokens: usage.prompt_tokens ?? 0, neurons: usage.neurons ?? 0, latency_ms,
    });
  }
  return vectors;
}

// ---- Testo -----------------------------------------------------------------

async function cloudflareChat(messages: ChatMessage[]) {
  const model = AI_MODELS.cloudflareChat;
  const { result, usage, latency_ms } = await cloudflareRun(model, { messages, max_tokens: 900, temperature: 0.1 }, 'chat');
  const choices = result.choices as Array<{ message?: { content?: string } }> | undefined;
  const text = (choices?.[0]?.message?.content ?? (result.response as string | undefined) ?? '').trim();
  await logUsage({
    provider: 'cloudflare', model, kind: 'chat', outcome: 'ok',
    prompt_tokens: usage.prompt_tokens ?? 0, completion_tokens: usage.completion_tokens ?? 0, neurons: usage.neurons ?? 0, latency_ms,
  });
  return text;
}

const headerNumber = (headers: Headers, name: string) => {
  const value = Number(headers.get(name));
  return Number.isFinite(value) && headers.has(name) ? value : null;
};

async function groqChat(messages: ChatMessage[]) {
  if (!groqConfigured()) throw new AiError('Groq non configurato.', 'groq', true);
  const model = AI_MODELS.groqChat;
  const started = Date.now();
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, max_completion_tokens: 1500, temperature: 0.1, reasoning_effort: 'low', include_reasoning: false }),
    signal: AbortSignal.timeout(60_000),
  }).catch(error => { throw new AiError(`Groq non raggiungibile: ${error instanceof Error ? error.message : error}`, 'groq', true); });
  const latency_ms = Date.now() - started;
  const rate = {
    rate_remaining_requests: headerNumber(response.headers, 'x-ratelimit-remaining-requests'),
    rate_remaining_tokens: headerNumber(response.headers, 'x-ratelimit-remaining-tokens'),
  };
  const json = await response.json().catch(() => ({})) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    error?: { message?: string };
  };
  if (!response.ok) {
    const exhausted = response.status === 429 || response.status >= 500;
    await logUsage({ provider: 'groq', model, kind: 'chat', outcome: exhausted ? 'esaurito' : 'errore', latency_ms, ...rate });
    throw new AiError(`Groq: ${json.error?.message || `HTTP ${response.status}`}`, 'groq', exhausted);
  }
  await logUsage({
    provider: 'groq', model, kind: 'chat', outcome: 'ok', latency_ms, ...rate,
    prompt_tokens: json.usage?.prompt_tokens ?? 0, completion_tokens: json.usage?.completion_tokens ?? 0,
  });
  return (json.choices?.[0]?.message?.content ?? '').trim();
}

/** Risposta testuale: Cloudflare, poi Groq. Restituisce anche chi ha risposto. */
export async function chatCompletion(messages: ChatMessage[]): Promise<{ text: string; provider: Provider; model: string }> {
  try {
    return { text: await cloudflareChat(messages), provider: 'cloudflare', model: AI_MODELS.cloudflareChat };
  } catch (error) {
    // Qualsiasi problema di Cloudflare (quota, errore, servizio giù) fa passare alla riserva.
    if (!(error instanceof AiError)) throw error;
    console.warn('[ai] cloudflare chat unavailable, falling back to groq:', error.message);
  }
  return { text: await groqChat(messages), provider: 'groq', model: AI_MODELS.groqChat };
}

// ---- Dettatura -------------------------------------------------------------

/** Parole che aiutano Whisper a riconoscere i termini tecnici. */
const TRANSCRIPTION_HINT = 'Taekwondo, arbitro, kyorugi, poomsae, gam-jeom, kyong-go, dollyo chagi, dwi chagi, ap chagi, '
  + 'naeryo chagi, PSS, video replay, hogu, chung, hong, WT, FITA.';

export async function transcribe(audio: Uint8Array, contentType: string): Promise<{ text: string; provider: Provider }> {
  try {
    const { result, usage, latency_ms } = await cloudflareRun(AI_MODELS.cloudflareTranscription, {
      audio: Buffer.from(audio).toString('base64'), language: 'it', vad_filter: true, initial_prompt: TRANSCRIPTION_HINT,
    }, 'transcription');
    const info = result.transcription_info as { duration?: number } | undefined;
    await logUsage({
      provider: 'cloudflare', model: AI_MODELS.cloudflareTranscription, kind: 'transcription', outcome: 'ok',
      audio_seconds: info?.duration ?? 0, neurons: usage.neurons ?? 0, latency_ms,
    });
    return { text: String(result.text ?? '').trim(), provider: 'cloudflare' };
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    console.warn('[ai] cloudflare transcription unavailable, falling back to groq:', error.message);
  }

  if (!groqConfigured()) throw new AiError('Groq non configurato.', 'groq', true);
  const model = AI_MODELS.groqTranscription;
  const form = new FormData();
  const extension = contentType.includes('mp4') || contentType.includes('aac') ? 'm4a' : contentType.includes('ogg') ? 'ogg' : 'webm';
  form.append('file', new Blob([audio.slice()], { type: contentType }), `audio.${extension}`);
  form.append('model', model);
  form.append('language', 'it');
  form.append('prompt', TRANSCRIPTION_HINT);
  form.append('response_format', 'verbose_json');
  const started = Date.now();
  const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` }, body: form, signal: AbortSignal.timeout(60_000),
  }).catch(error => { throw new AiError(`Groq non raggiungibile: ${error instanceof Error ? error.message : error}`, 'groq', true); });
  const latency_ms = Date.now() - started;
  const json = await response.json().catch(() => ({})) as { text?: string; duration?: number; error?: { message?: string } };
  const rate = {
    rate_remaining_requests: headerNumber(response.headers, 'x-ratelimit-remaining-requests'),
    rate_remaining_tokens: headerNumber(response.headers, 'x-ratelimit-remaining-tokens'),
  };
  if (!response.ok) {
    const exhausted = response.status === 429 || response.status >= 500;
    await logUsage({ provider: 'groq', model, kind: 'transcription', outcome: exhausted ? 'esaurito' : 'errore', latency_ms, ...rate });
    throw new AiError(`Groq: ${json.error?.message || `HTTP ${response.status}`}`, 'groq', exhausted);
  }
  await logUsage({ provider: 'groq', model, kind: 'transcription', outcome: 'ok', audio_seconds: json.duration ?? 0, latency_ms, ...rate });
  return { text: (json.text ?? '').trim(), provider: 'groq' };
}

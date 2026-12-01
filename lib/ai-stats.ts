import 'server-only';
import { supabaseAdmin } from './supabase-admin';
import { CLOUDFLARE_DAILY_NEURONS, aiConfiguration } from './ai';
import { CHAT_DAILY_LIMIT, TRANSCRIPTION_DAILY_LIMIT } from './chat';

// Statistiche per il pannello admin dell'assistente AI. I giorni sono in UTC, come la quota di Cloudflare.

type UsageRow = {
  created_at: string; provider: string; model: string; kind: string; outcome: string;
  prompt_tokens: number; completion_tokens: number; audio_seconds: number; neurons: number; latency_ms: number;
  rate_remaining_requests: number | null; rate_remaining_tokens: number | null;
};
type EventRow = { created_at: string; outcome: string; provider: string | null; citations: number; latency_ms: number };

const dayOf = (iso: string) => iso.slice(0, 10);

export async function aiStats(days = 14) {
  const db = supabaseAdmin();
  const since = new Date(Date.now() - days * 86_400_000);
  since.setUTCHours(0, 0, 0, 0);

  const [usageResult, eventsResult] = await Promise.all([
    db.from('ai_usage').select('created_at, provider, model, kind, outcome, prompt_tokens, completion_tokens, audio_seconds, neurons, latency_ms, rate_remaining_requests, rate_remaining_tokens')
      .gte('created_at', since.toISOString()).order('created_at', { ascending: false }).limit(20_000),
    db.from('chat_events').select('created_at, outcome, provider, citations, latency_ms')
      .gte('created_at', since.toISOString()).order('created_at', { ascending: false }).limit(20_000),
  ]);
  if (usageResult.error) throw usageResult.error;
  if (eventsResult.error) throw eventsResult.error;
  const usage = usageResult.data as UsageRow[];
  const events = eventsResult.data as EventRow[];

  const today = new Date().toISOString().slice(0, 10);
  const todayUsage = usage.filter(row => dayOf(row.created_at) === today);
  const todayEvents = events.filter(row => dayOf(row.created_at) === today);
  const neuronsToday = todayUsage.filter(row => row.provider === 'cloudflare').reduce((sum, row) => sum + row.neurons, 0);

  // Consumo medio per domanda con risposta: neuroni di Cloudflare degli ultimi giorni / domande.
  const answered = events.filter(row => row.outcome === 'risposta' || row.outcome === 'non_trovato').length;
  const chatNeurons = usage.filter(row => row.provider === 'cloudflare' && row.kind !== 'transcription').reduce((sum, row) => sum + row.neurons, 0);
  const neuronsPerQuestion = answered ? chatNeurons / answered : null;
  const remainingNeurons = Math.max(0, CLOUDFLARE_DAILY_NEURONS - neuronsToday);

  const lastGroq = usage.find(row => row.provider === 'groq' && row.rate_remaining_requests !== null);
  const lastFailure = usage.find(row => row.outcome !== 'ok');

  const count = (rows: EventRow[], outcome: string) => rows.filter(row => row.outcome === outcome).length;
  const history = [];
  for (let offset = 0; offset < days; offset++) {
    const day = new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
    const dayUsage = usage.filter(row => dayOf(row.created_at) === day);
    const dayEvents = events.filter(row => dayOf(row.created_at) === day);
    history.push({
      day,
      questions: dayEvents.length,
      answered: count(dayEvents, 'risposta'),
      notFound: count(dayEvents, 'non_trovato'),
      searchMode: count(dayEvents, 'ricerca'),
      limitReached: count(dayEvents, 'limite'),
      errors: count(dayEvents, 'errore'),
      cloudflareNeurons: Math.round(dayUsage.filter(row => row.provider === 'cloudflare').reduce((sum, row) => sum + row.neurons, 0)),
      groqCalls: dayUsage.filter(row => row.provider === 'groq' && row.outcome === 'ok').length,
      transcriptions: dayUsage.filter(row => row.kind === 'transcription' && row.outcome === 'ok').length,
      audioMinutes: Math.round(dayUsage.reduce((sum, row) => sum + row.audio_seconds, 0) / 6) / 10,
    });
  }

  const byModel = new Map<string, { provider: string; model: string; calls: number; failures: number; promptTokens: number; completionTokens: number; neurons: number; avgLatencyMs: number }>();
  for (const row of todayUsage) {
    const key = `${row.provider}:${row.model}`;
    const item = byModel.get(key) ?? { provider: row.provider, model: row.model, calls: 0, failures: 0, promptTokens: 0, completionTokens: 0, neurons: 0, avgLatencyMs: 0 };
    item.avgLatencyMs = (item.avgLatencyMs * item.calls + row.latency_ms) / (item.calls + 1);
    item.calls += 1;
    if (row.outcome !== 'ok') item.failures += 1;
    item.promptTokens += row.prompt_tokens;
    item.completionTokens += row.completion_tokens;
    item.neurons += row.neurons;
    byModel.set(key, item);
  }

  return {
    configuration: aiConfiguration(),
    limits: { cloudflareDailyNeurons: CLOUDFLARE_DAILY_NEURONS, questionsPerUser: CHAT_DAILY_LIMIT, transcriptionsPerUser: TRANSCRIPTION_DAILY_LIMIT },
    today: {
      day: today,
      resetsAt: `${today}T24:00:00Z`,
      cloudflareNeuronsUsed: Math.round(neuronsToday * 10) / 10,
      cloudflareNeuronsRemaining: Math.round(remainingNeurons),
      neuronsPerQuestion: neuronsPerQuestion ? Math.round(neuronsPerQuestion * 10) / 10 : null,
      estimatedQuestionsRemaining: neuronsPerQuestion ? Math.floor(remainingNeurons / neuronsPerQuestion) : null,
      questions: todayEvents.length,
      answered: count(todayEvents, 'risposta'),
      notFound: count(todayEvents, 'non_trovato'),
      searchMode: count(todayEvents, 'ricerca'),
      limitReached: count(todayEvents, 'limite'),
      activeProvider: neuronsToday >= CLOUDFLARE_DAILY_NEURONS ? (aiConfiguration().groq ? 'groq' : 'ricerca') : 'cloudflare',
    },
    groq: lastGroq ? {
      checkedAt: lastGroq.created_at,
      remainingRequests: lastGroq.rate_remaining_requests,
      remainingTokens: lastGroq.rate_remaining_tokens,
    } : null,
    lastFailure: lastFailure ? { at: lastFailure.created_at, provider: lastFailure.provider, model: lastFailure.model, outcome: lastFailure.outcome } : null,
    models: [...byModel.values()].map(item => ({ ...item, neurons: Math.round(item.neurons * 10) / 10, avgLatencyMs: Math.round(item.avgLatencyMs) })),
    history,
  };
}

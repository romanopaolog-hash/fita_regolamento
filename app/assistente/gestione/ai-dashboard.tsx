'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { useUser } from '../../../lib/portal-auth';
import { NeuronsChart, QuestionsChart } from './charts';
import ChatArchive from './chat-archive';

// Pannello admin: quale AI è in uso, quota rimasta, consumi, esiti delle domande e stato dell'indice.

type Stats = {
  configuration: { cloudflare: boolean; groq: boolean; models: Record<string, string> };
  limits: { cloudflareDailyNeurons: number; questionsPerUser: number; transcriptionsPerUser: number };
  today: {
    day: string; resetsAt: string; cloudflareNeuronsUsed: number; cloudflareNeuronsRemaining: number;
    neuronsPerQuestion: number | null; estimatedQuestionsRemaining: number | null; questions: number; answered: number;
    notFound: number; searchMode: number; limitReached: number; activeProvider: 'cloudflare' | 'groq' | 'ricerca';
  };
  groq: { checkedAt: string; remainingRequests: number | null; remainingTokens: number | null } | null;
  lastFailure: { at: string; provider: string; model: string; outcome: string } | null;
  models: Array<{ provider: string; model: string; calls: number; failures: number; promptTokens: number; completionTokens: number; neurons: number; avgLatencyMs: number }>;
  history: Array<{ day: string; questions: number; answered: number; notFound: number; searchMode: number; limitReached: number; errors: number; cloudflareNeurons: number; groqCalls: number; transcriptions: number; audioMinutes: number }>;
  index: Array<{ versionId: string; title: string; versionLabel: string; pages: number; emptyPages: number; chunks: number }>;
  articles: { articles: number; chunks: number };
  settings: { documentsEnabled: boolean };
};

const PROVIDER_LABEL = { cloudflare: 'Cloudflare Workers AI', groq: 'Groq (riserva)', ricerca: 'Solo ricerca (AI non disponibile)' };
const card = 'rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5';
const time = (iso: string) => new Date(iso).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });

async function fetchStats(): Promise<Stats | { error: string }> {
  const response = await fetch('/api/admin/ai', { cache: 'no-store', credentials: 'same-origin' }).catch(() => null);
  const result = await response?.json().catch(() => null) as (Stats & { error?: string }) | null;
  if (!response?.ok || !result) return { error: result?.error || 'Impossibile leggere le statistiche.' };
  return result;
}

export default function AiDashboard() {
  const { isLoaded, user } = useUser();
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [savingSources, setSavingSources] = useState(false);

  /** Interruttore per tutti: l'assistente usa anche i documenti ufficiali, oppure solo gli articoli. */
  const setDocuments = async (documentsEnabled: boolean) => {
    setSavingSources(true);
    setMessage('');
    const response = await fetch('/api/admin/ai', {
      method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ documentsEnabled }),
    }).catch(() => null);
    const result = await response?.json().catch(() => null) as { settings?: { documentsEnabled: boolean }; error?: string } | null;
    if (response?.ok && result?.settings) {
      setStats(current => current ? { ...current, settings: result.settings! } : current);
      setMessage(documentsEnabled ? 'L’assistente usa di nuovo anche i documenti ufficiali pubblicati.' : 'Da ora l’assistente usa solo gli articoli scritti nel portale.');
    } else {
      setError(result?.error || 'Impostazione non salvata.');
    }
    setSavingSources(false);
  };

  const apply = useCallback((result: Awaited<ReturnType<typeof fetchStats>>) => {
    if ('error' in result) setError(result.error); else { setStats(result); setError(''); }
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    if (!user) { window.location.assign('/sign-in'); return; }
    // Consumi, quote e archivio delle domande sono riservati agli admin.
    if (user.publicMetadata.role !== 'admin') { window.location.replace('/assistente'); return; }
    let active = true;
    void fetchStats().then(result => { if (active) apply(result); });
    return () => { active = false; };
  }, [isLoaded, user, apply]);

  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const refresh = async () => {
    setRefreshing(true);
    // Il giro dell'icona dura almeno mezzo secondo, così si vede che i dati sono stati riletti.
    const [result] = await Promise.all([fetchStats(), new Promise(resolve => setTimeout(resolve, 500))]);
    apply(result);
    if (!('error' in result)) setUpdatedAt(new Date());
    setRefreshing(false);
  };
  useEffect(() => { if (stats && !updatedAt) setUpdatedAt(new Date()); }, [stats, updatedAt]);

  const reindex = async (versionId?: string) => {
    setBusy(true);
    setMessage('');
    const response = await fetch('/api/admin/ai', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ versionId }),
    }).catch(() => null);
    const result = await response?.json().catch(() => null) as { versions?: number; chunks?: number; error?: string } | null;
    setMessage(response?.ok ? `Indice aggiornato: ${result?.versions} documenti, ${result?.chunks} frammenti.` : result?.error || 'Indicizzazione non riuscita.');
    setBusy(false);
    await refresh();
  };

  if (!isLoaded || (!stats && !error)) return <main className="mx-auto w-full max-w-5xl p-6 text-sm text-slate-600">Caricamento…</main>;

  const usedPercent = stats ? Math.min(100, Math.round((stats.today.cloudflareNeuronsUsed / stats.limits.cloudflareDailyNeurons) * 100)) : 0;

  return (
    <main className="min-h-screen bg-[#F4F6F9] px-4 py-6 text-slate-800">
      <div className="mx-auto w-full max-w-5xl space-y-4">
        <header className={`${card} flex flex-wrap items-start justify-between gap-3`}>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Admin</p>
            <h1 className="mt-1 text-2xl font-black text-[#0B1B3D]">Assistente AI: consumi e stato</h1>
            <p className="mt-1 text-sm text-slate-600">Giornata di riferimento in ora UTC: la quota gratuita di Cloudflare si azzera ogni notte alle 01:00 italiane (02:00 con l’ora legale).</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {updatedAt && (
              <span role="status" className="text-xs text-slate-500">
                {refreshing ? 'Aggiornamento…' : `Aggiornato alle ${updatedAt.toLocaleTimeString('it-IT')}`}
              </span>
            )}
            <button type="button" onClick={refresh} disabled={refreshing} aria-busy={refreshing} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-70">
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" /> {refreshing ? 'Aggiorno…' : 'Aggiorna'}
            </button>
            <Link href="/" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#0B1B3D] px-3 text-sm font-bold text-white hover:bg-slate-800">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Portale
            </Link>
          </div>
        </header>

        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{message}</p>}

        {stats && (
          <>
            <section className="grid gap-3 sm:grid-cols-3">
              <div className={card}>
                <p className="text-xs font-bold uppercase text-slate-500">AI in uso ora</p>
                <p className="mt-1 text-lg font-black text-[#0B1B3D]">{PROVIDER_LABEL[stats.today.activeProvider]}</p>
                <p className="mt-1 text-xs text-slate-600">Risposte: {stats.configuration.models.cloudflareChat}. Riserva: {stats.configuration.groq ? stats.configuration.models.groqChat : 'non configurata'}.</p>
              </div>
              <div className={card}>
                <p className="text-xs font-bold uppercase text-slate-500">Quota Cloudflare di oggi</p>
                <p className="mt-1 text-lg font-black text-[#0B1B3D]">{stats.today.cloudflareNeuronsRemaining.toLocaleString('it-IT')} neuroni rimasti</p>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={usedPercent} aria-label="Quota usata">
                  <div className={`h-full ${usedPercent > 85 ? 'bg-red-600' : usedPercent > 60 ? 'bg-amber-500' : 'bg-emerald-600'}`} style={{ width: `${usedPercent}%` }} />
                </div>
                <p className="mt-1 text-xs text-slate-600">Usati {stats.today.cloudflareNeuronsUsed.toLocaleString('it-IT')} su {stats.limits.cloudflareDailyNeurons.toLocaleString('it-IT')} ({usedPercent}%).</p>
              </div>
              <div className={card}>
                <p className="text-xs font-bold uppercase text-slate-500">Domande ancora possibili oggi</p>
                <p className="mt-1 text-lg font-black text-[#0B1B3D]">{stats.today.estimatedQuestionsRemaining ?? '—'}</p>
                <p className="mt-1 text-xs text-slate-600">
                  Stima con Cloudflare: {stats.today.neuronsPerQuestion ? `circa ${stats.today.neuronsPerQuestion} neuroni per domanda` : 'servono alcune domande per calcolarla'}. Poi si passa a Groq, se configurato, e infine alla sola ricerca.
                </p>
              </div>
            </section>

            <section className="grid gap-3 sm:grid-cols-2">
              <div className={card}>
                <h2 className="font-bold text-[#0B1B3D]">Domande di oggi</h2>
                <dl className="mt-2 grid grid-cols-2 gap-1 text-sm">
                  <dt>Totale</dt><dd className="font-bold">{stats.today.questions}</dd>
                  <dt>Con risposta e fonti</dt><dd className="font-bold">{stats.today.answered}</dd>
                  <dt>Risposta non trovata</dt><dd className="font-bold">{stats.today.notFound}</dd>
                  <dt>Solo ricerca (AI esaurita)</dt><dd className="font-bold">{stats.today.searchMode}</dd>
                  <dt>Utenti al limite giornaliero</dt><dd className="font-bold">{stats.today.limitReached}</dd>
                </dl>
                <p className="mt-2 text-xs text-slate-500">Limiti per utente: {stats.limits.questionsPerUser} domande e {stats.limits.transcriptionsPerUser} dettature al giorno. Le domande sono nell’archivio anonimo qui sotto.</p>
              </div>
              <div className={card}>
                <h2 className="font-bold text-[#0B1B3D]">Fornitori</h2>
                <ul className="mt-2 space-y-1 text-sm">
                  <li>Cloudflare Workers AI: <strong>{stats.configuration.cloudflare ? 'configurato' : 'non configurato'}</strong></li>
                  <li>Groq (riserva): <strong>{stats.configuration.groq ? 'configurato' : 'non configurato'}</strong>
                    {stats.groq && <span className="block text-xs text-slate-600">Ultimo controllo {time(stats.groq.checkedAt)}: {stats.groq.remainingRequests ?? '?'} richieste e {stats.groq.remainingTokens?.toLocaleString('it-IT') ?? '?'} token rimasti nel periodo.</span>}
                  </li>
                  <li>Dettatura: {stats.configuration.models.cloudflareTranscription}, riserva {stats.configuration.models.groqTranscription}</li>
                  <li>Ricerca per significato: {stats.configuration.models.cloudflareEmbedding}</li>
                </ul>
                {stats.lastFailure && <p className="mt-2 text-xs text-amber-800">Ultimo problema: {time(stats.lastFailure.at)}, {stats.lastFailure.provider} ({stats.lastFailure.model}): {stats.lastFailure.outcome}.</p>}
              </div>
            </section>

            <section className={card}>
              <h2 className="font-bold text-[#0B1B3D]">Consumi di oggi per modello</h2>
              {stats.models.length === 0 ? <p className="mt-2 text-sm text-slate-600">Nessuna chiamata oggi.</p> : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs text-slate-500"><tr><th className="py-1 pr-3">Modello</th><th className="pr-3">Chiamate</th><th className="pr-3">Errori</th><th className="pr-3">Token in/out</th><th className="pr-3">Neuroni</th><th>Tempo medio</th></tr></thead>
                    <tbody>
                      {stats.models.map(item => (
                        <tr key={`${item.provider}:${item.model}`} className="border-t border-slate-100">
                          <td className="py-1 pr-3">{item.provider}: {item.model}</td><td className="pr-3">{item.calls}</td><td className="pr-3">{item.failures}</td>
                          <td className="pr-3">{item.promptTokens.toLocaleString('it-IT')} / {item.completionTokens.toLocaleString('it-IT')}</td>
                          <td className="pr-3">{item.provider === 'cloudflare' ? item.neurons : '—'}</td><td>{(item.avgLatencyMs / 1000).toFixed(1)} s</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className={`${card} grid gap-6 lg:grid-cols-2`}>
              <NeuronsChart data={stats.history} quota={stats.limits.cloudflareDailyNeurons} />
              <QuestionsChart data={stats.history} />
            </section>

            <section className={card}>
              <h2 className="font-bold text-[#0B1B3D]">Ultimi 14 giorni (tabella)</h2>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-slate-500"><tr><th className="py-1 pr-3">Giorno</th><th className="pr-3">Domande</th><th className="pr-3">Risposte</th><th className="pr-3">Non trovate</th><th className="pr-3">Solo ricerca</th><th className="pr-3">Neuroni Cloudflare</th><th className="pr-3">Chiamate Groq</th><th>Dettature</th></tr></thead>
                  <tbody>
                    {stats.history.map(day => (
                      <tr key={day.day} className="border-t border-slate-100">
                        <td className="py-1 pr-3">{new Date(`${day.day}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</td>
                        <td className="pr-3">{day.questions}</td><td className="pr-3">{day.answered}</td><td className="pr-3">{day.notFound}</td><td className="pr-3">{day.searchMode}</td>
                        <td className="pr-3">{day.cloudflareNeurons.toLocaleString('it-IT')}</td><td className="pr-3">{day.groqCalls}</td><td>{day.transcriptions} ({day.audioMinutes} min)</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={card}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-xl">
                  <h2 className="font-bold text-[#0B1B3D]">Fonti dell’assistente</h2>
                  <p className="text-sm text-slate-600">
                    {stats.settings.documentsEnabled
                      ? 'Risponde con gli articoli del portale e con i documenti ufficiali pubblicati nelle sezioni. Ogni utente può comunque escludere i documenti dalla propria chat.'
                      : 'Risponde solo con gli articoli scritti nel portale: PDF e altri documenti ufficiali non vengono usati da nessuno. Consuma anche meno quota.'}
                  </p>
                </div>
                <button type="button" role="switch" aria-checked={stats.settings.documentsEnabled} disabled={savingSources}
                  onClick={() => setDocuments(!stats.settings.documentsEnabled)}
                  className={`inline-flex min-h-10 shrink-0 items-center gap-2.5 rounded-lg border px-3 text-sm font-bold transition-colors disabled:opacity-60 ${stats.settings.documentsEnabled ? 'border-[#0B1B3D]/20 bg-slate-50 text-[#0B1B3D]' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}>
                  <span aria-hidden="true" className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${stats.settings.documentsEnabled ? 'bg-[#0B1B3D]' : 'bg-slate-300'}`}>
                    <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 motion-reduce:transition-none ${stats.settings.documentsEnabled ? 'translate-x-4' : 'translate-x-0'}`} />
                  </span>
                  Usa anche i documenti ufficiali
                </button>
              </div>
            </section>

            <section className={card}>
              <h2 className="font-bold text-[#0B1B3D]">Articoli letti dall’assistente</h2>
              <p className="text-sm text-slate-600">
                Sono la fonte principale: {stats.articles.articles} articoli visibili agli utenti, divisi in {stats.articles.chunks} frammenti.
                Gli articoli e le sezioni nascosti non vengono mai usati. L’indice si aggiorna da solo quando un articolo cambia.
              </p>
            </section>

            <section className={card}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-bold text-[#0B1B3D]">Documenti ufficiali indicizzati</h2>
                  <p className="text-sm text-slate-600">Versioni in vigore. L’assistente usa solo quelle pubblicate in una sezione; le pagine scansionate (senza testo) non sono leggibili.</p>
                </div>
                <button type="button" disabled={busy} onClick={() => reindex()} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  {busy ? 'Indicizzazione…' : 'Ricostruisci tutto'}
                </button>
              </div>
              {stats.index.length === 0 ? <p className="mt-2 text-sm text-slate-600">Nessun documento in vigore. Caricali e approvali nell’<Link href="/fonti" className="underline">archivio documenti ufficiali</Link>.</p> : (
                <ul className="mt-2 space-y-2">
                  {stats.index.map(item => (
                    <li key={item.versionId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-sm">
                      <span>
                        <strong>{item.title}</strong> ({item.versionLabel}): {item.chunks} frammenti da {item.pages - item.emptyPages} pagine con testo su {item.pages}
                        {item.chunks === 0 && <span className="ml-1 font-semibold text-red-700">— non indicizzato</span>}
                      </span>
                      <button type="button" disabled={busy} onClick={() => reindex(item.versionId)} className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold disabled:opacity-50">Ricostruisci</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <ChatArchive />
          </>
        )}
      </div>
    </main>
  );
}

'use client';

import { useCallback, useEffect, useState } from 'react';

// Archivio anonimo di domande e risposte: aiuta gli admin a capire cosa cercano gli arbitri
// e quali argomenti mancano o non sono chiari nei documenti.

type Entry = {
  id: number; day: string; outcome: 'risposta' | 'non_trovato' | 'ricerca'; question: string; answer: string;
  citations: Array<{ n: number; kind?: 'article' | 'document'; title: string; section?: string; versionLabel?: string; page?: number; url: string }>; provider: string | null;
};
type Page = { items: Entry[]; total: number; nextOffset: number | null };

const LABEL = { risposta: 'Con risposta', non_trovato: 'Non trovata', ricerca: 'Solo ricerca' };
const BADGE = { risposta: 'bg-blue-50 text-blue-900', non_trovato: 'bg-orange-50 text-orange-900', ricerca: 'bg-emerald-50 text-emerald-900' };

async function fetchPage(outcome: string, query: string, offset: number): Promise<Page | { error: string }> {
  const params = new URLSearchParams({ offset: String(offset) });
  if (outcome) params.set('outcome', outcome);
  if (query) params.set('q', query);
  const response = await fetch(`/api/admin/chat-archive?${params}`, { cache: 'no-store', credentials: 'same-origin' }).catch(() => null);
  const result = await response?.json().catch(() => null) as (Page & { error?: string }) | null;
  if (!response?.ok || !result) return { error: result?.error || 'Impossibile leggere l\'archivio.' };
  return result;
}

export default function ChatArchive() {
  const [outcome, setOutcome] = useState('');
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState('');

  const apply = useCallback((result: Page | { error: string }, append: boolean) => {
    if ('error' in result) { setError(result.error); return; }
    setError('');
    setPage(current => append && current ? { ...result, items: [...current.items, ...result.items] } : result);
  }, []);

  useEffect(() => {
    let active = true;
    void fetchPage(outcome, applied, 0).then(result => { if (active) apply(result, false); });
    return () => { active = false; };
  }, [outcome, applied, apply]);

  const remove = async (entry: Entry) => {
    if (!window.confirm('Eliminare questa domanda dall\'archivio?')) return;
    const response = await fetch('/api/admin/chat-archive', {
      method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: entry.id }),
    }).catch(() => null);
    if (!response?.ok) { setError('Eliminazione non riuscita.'); return; }
    setPage(current => current ? { ...current, total: current.total - 1, items: current.items.filter(item => item.id !== entry.id) } : current);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="font-bold text-[#0B1B3D]">Domande e risposte (anonime)</h2>
      <p className="mt-1 text-sm text-slate-600">
        Tutte le domande fatte all’assistente, senza il nome di chi le ha scritte e con il solo giorno. Utili per capire cosa non è chiaro o quali documenti mancano: guarda soprattutto quelle <strong>non trovate</strong>. Si cancellano da sole dopo 180 giorni.
      </p>
      <form onSubmit={event => { event.preventDefault(); setApplied(query.trim()); }} className="mt-3 flex flex-wrap gap-2">
        <select value={outcome} onChange={event => setOutcome(event.target.value)} aria-label="Esito" className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
          <option value="">Tutti gli esiti</option>
          <option value="non_trovato">Non trovate</option>
          <option value="risposta">Con risposta</option>
          <option value="ricerca">Solo ricerca</option>
        </select>
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Cerca nelle domande…" aria-label="Cerca nelle domande" className="min-h-10 flex-1 rounded-lg border border-slate-300 px-3 text-sm" />
        <button type="submit" className="min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50">Cerca</button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      {page && <p className="mt-2 text-xs text-slate-500">{page.total} domande{outcome || applied ? ' con questi filtri' : ''}.</p>}
      <ul className="mt-2 space-y-2">
        {page?.items.map(entry => (
          <li key={entry.id} className="rounded-lg border border-slate-200 p-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-semibold text-slate-800">{entry.question}</p>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${BADGE[entry.outcome]}`}>{LABEL[entry.outcome]}</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {new Date(`${entry.day}T12:00:00Z`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}
              {entry.provider ? ` · risposta di ${entry.provider === 'groq' ? 'Groq' : 'Cloudflare'}` : ''}
            </p>
            <details className="mt-1">
              <summary className="cursor-pointer text-xs font-semibold text-blue-700">Mostra la risposta</summary>
              <p className="mt-1 whitespace-pre-wrap rounded bg-slate-50 p-2 text-slate-700">{entry.answer}</p>
              {entry.citations.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-xs">
                  {entry.citations.map(c => <li key={c.n}><a href={c.url} target="_blank" rel="noopener" className="text-blue-700 underline">[{c.n}] {c.title} {c.kind === 'article' ? `(articolo, sezione ${c.section})` : `(${c.versionLabel}), pagina ${c.page}`}</a></li>)}
                </ul>
              )}
            </details>
            <button type="button" onClick={() => remove(entry)} className="mt-2 text-xs font-semibold text-red-700 underline">Elimina</button>
          </li>
        ))}
      </ul>
      {page?.items.length === 0 && <p className="mt-2 text-sm text-slate-600">Nessuna domanda.</p>}
      {page?.nextOffset != null && (
        <button type="button" onClick={async () => apply(await fetchPage(outcome, applied, page.nextOffset!), true)} className="mt-3 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">
          Mostra altre
        </button>
      )}
    </section>
  );
}

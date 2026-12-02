'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, ExternalLink, Loader2, RefreshCw, Search, X } from 'lucide-react';

// "Cerca nuovi documenti": legge WT, FITA e Comitato campano, propone i documenti nuovi
// e li importa come bozze, uno alla volta, con l'avanzamento a schermo.

type Site = 'wt' | 'fita' | 'campania';
type Candidate = {
  site: Site; url: string; title: string; sourceTitle: string; versionLabel: string; effectiveDate: string | null;
  publishedAt: string | null; body: string; discipline: string; category: string; preselected: boolean;
  token: string; status: 'new' | 'imported' | 'rejected';
};
type Outcome = { result: 'imported'; sourceTitle: string; versionLabel: string; pageCount: number; emptyPages: number; newSource: boolean }
  | { result: 'skipped'; reason: string } | { result: 'error'; reason: string };

const SITES: Array<{ id: Site; label: string; badge: string; short: string }> = [
  { id: 'wt', label: 'World Taekwondo', short: 'WT', badge: 'bg-[#0B1B3D] text-white' },
  { id: 'fita', label: 'FITA', short: 'FITA', badge: 'bg-[#A60F2D] text-white' },
  { id: 'campania', label: 'Comitato regionale Campania', short: 'CR', badge: 'bg-slate-200 text-slate-700' },
];

export default function DiscoveryPanel({ onDone, onClose }: { onDone: (text: string) => Promise<void>; onClose: () => void }) {
  const [phase, setPhase] = useState<'idle' | 'scanning' | 'ready' | 'importing' | 'done'>('idle');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [errors, setErrors] = useState<Array<{ site: Site; category: string; message: string }>>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [progress, setProgress] = useState({ done: 0, total: 0, current: '' });
  const [message, setMessage] = useState('');
  const [showKnown, setShowKnown] = useState(false);

  const scan = async () => {
    setPhase('scanning');
    setMessage('');
    setOutcomes({});
    const response = await fetch('/api/sources/discover', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'scan' }),
    }).catch(() => null);
    const result = await response?.json().catch(() => null) as { candidates?: Candidate[]; errors?: typeof errors; error?: string } | null;
    if (!response?.ok || !result?.candidates) {
      setMessage(result?.error || 'Ricerca non riuscita. Riprova.');
      setPhase('idle');
      return;
    }
    setCandidates(result.candidates);
    setErrors(result.errors ?? []);
    setSelected(new Set(result.candidates.filter(c => c.status === 'new' && c.preselected).map(c => c.url)));
    setPhase('ready');
  };

  const importSelected = async () => {
    const queue = candidates.filter(c => selected.has(c.url));
    if (!queue.length) return;
    setPhase('importing');
    let imported = 0;
    for (const [index, candidate] of queue.entries()) {
      setProgress({ done: index, total: queue.length, current: candidate.title });
      const { token, status: _status, ...data } = candidate;
      const response = await fetch('/api/sources/discover', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import', candidate: data, token }),
      }).catch(() => null);
      const result = await response?.json().catch(() => null) as (Outcome & { error?: string }) | null;
      const outcome: Outcome = response?.ok && result?.result ? result : { result: 'error', reason: result?.error || 'Connessione non riuscita.' };
      if (outcome.result === 'imported') imported += 1;
      setOutcomes(current => ({ ...current, [candidate.url]: outcome }));
    }
    setProgress({ done: queue.length, total: queue.length, current: '' });
    setSelected(new Set());
    setPhase('done');
    await onDone(imported
      ? `${imported === 1 ? 'Importato 1 documento' : `Importati ${imported} documenti`} come bozza: li trovi in “Da revisionare”.`
      : 'Nessun documento importato.');
  };

  const shown = useMemo(() => candidates.filter(c => showKnown || c.status === 'new' || outcomes[c.url]), [candidates, showKnown, outcomes]);
  const newCount = candidates.filter(c => c.status === 'new').length;
  const known = candidates.length - newCount;
  const summary = Object.values(outcomes).reduce((acc, o) => ({ ...acc, [o.result]: (acc[o.result] ?? 0) + 1 }), {} as Record<string, number>);
  const busy = phase === 'scanning' || phase === 'importing';

  const setMany = (urls: string[], on: boolean) => setSelected(current => {
    const next = new Set(current);
    for (const url of urls) { if (on) next.add(url); else next.delete(url); }
    return next;
  });

  return (
    <section aria-labelledby="discovery-title" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-start gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <h2 id="discovery-title" className="text-base font-bold text-[#0B1B3D]">Cerca nuovi documenti</h2>
          <p className="text-sm text-slate-600">Regolamenti di World Taekwondo e FITA, PDF recenti del Comitato campano. Entrano come bozze da revisionare.</p>
        </div>
        <button type="button" onClick={scan} disabled={busy} className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg bg-[#0B1B3D] px-3.5 text-sm font-bold text-white hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60">
          {phase === 'scanning' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : phase === 'idle' ? <Search className="h-4 w-4" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
          <span className="hidden sm:inline">{phase === 'scanning' ? 'Ricerca…' : phase === 'idle' ? 'Avvia ricerca' : 'Cerca di nuovo'}</span>
        </button>
        <button type="button" onClick={onClose} disabled={phase === 'importing'} aria-label="Chiudi la ricerca" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-40">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {phase === 'idle' && (
        <div className="flex flex-wrap gap-2 px-4 py-3 sm:px-5">
          {SITES.map(site => (
            <span key={site.id} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-black ${site.badge}`}>{site.short}</span>{site.label}
            </span>
          ))}
        </div>
      )}
      {phase === 'scanning' && <p role="status" className="px-4 py-6 text-center text-sm text-slate-500 sm:px-5">Lettura dei siti in corso…</p>}
      {message && <p role="alert" className="mx-4 my-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 sm:mx-5">{message}</p>}

      {(phase === 'ready' || phase === 'importing' || phase === 'done') && (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-100 bg-slate-50 px-4 py-2 text-sm sm:px-5">
            <span className="font-semibold text-[#0B1B3D]">{newCount === 0 ? 'Nessun documento nuovo' : `${newCount} nuovi`}</span>
            {known > 0 && (
              <button type="button" onClick={() => setShowKnown(value => !value)} className="text-slate-600 underline underline-offset-2 hover:text-[#0B1B3D]">
                {showKnown ? 'nascondi' : 'mostra'} i {known} già in archivio
              </button>
            )}
            {phase === 'done' && (
              <span className="ml-auto text-xs text-slate-600">
                {summary.imported ?? 0} importati · {summary.skipped ?? 0} saltati{summary.error ? ` · ${summary.error} errori` : ''}
              </span>
            )}
          </div>

          {errors.length > 0 && (
            <p role="status" className="mx-4 mt-3 flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:mx-5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Non letti: {errors.map(e => `${SITES.find(s => s.id === e.site)?.label} › ${e.category} (${e.message})`).join('; ')}.
            </p>
          )}

          <div className="divide-y divide-slate-200">
            {SITES.map(site => {
              const items = shown.filter(c => c.site === site.id);
              if (!items.length) return null;
              const selectable = items.filter(c => c.status === 'new' && !outcomes[c.url]).map(c => c.url);
              const chosen = selectable.filter(url => selected.has(url)).length;
              const categories = [...new Set(items.map(c => c.category))];
              return (
                <details key={site.id} open={site.id !== 'campania'} className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-2.5 hover:bg-slate-50 sm:px-5 [&::-webkit-details-marker]:hidden">
                    <ChevronDown className="h-4 w-4 shrink-0 -rotate-90 text-slate-400 transition-transform group-open:rotate-0" aria-hidden="true" />
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-black ${site.badge}`}>{site.short}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-bold text-[#0B1B3D]">{site.label}</span>
                    <span className="shrink-0 text-xs text-slate-500">{chosen}/{selectable.length} scelti</span>
                  </summary>
                  <div className="pb-2">
                    <div className="flex items-center gap-3 px-4 pb-1 text-xs sm:px-5 sm:pl-12">
                      <button type="button" disabled={phase === 'importing' || !selectable.length} onClick={() => setMany(selectable, true)} className="font-semibold text-blue-700 hover:underline disabled:opacity-40">Seleziona tutti</button>
                      <button type="button" disabled={phase === 'importing' || !chosen} onClick={() => setMany(selectable, false)} className="font-semibold text-blue-700 hover:underline disabled:opacity-40">Nessuno</button>
                    </div>
                    {site.id === 'campania' && (
                      <p className="mx-4 my-1.5 flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:mx-5 sm:ml-12">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Ci sono anche circolari, convocazioni ed elenchi di atleti: scegli solo regolamenti e comunicati utili agli arbitri, mai documenti con dati personali.
                      </p>
                    )}
                    {categories.map(category => (
                      <div key={category}>
                        {categories.length > 1 && <p className="px-4 pt-2 pb-0.5 text-[11px] font-bold uppercase tracking-wide text-slate-400 sm:px-5 sm:pl-12">{category}</p>}
                        <ul>
                          {items.filter(c => c.category === category).map(candidate => (
                            <CandidateRow key={candidate.url} candidate={candidate} outcome={outcomes[candidate.url]}
                              checked={selected.has(candidate.url)} disabled={candidate.status !== 'new' || phase === 'importing' || Boolean(outcomes[candidate.url])}
                              importing={phase === 'importing' && progress.current === candidate.title && !outcomes[candidate.url]}
                              onToggle={() => setMany([candidate.url], !selected.has(candidate.url))} />
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </details>
              );
            })}
          </div>

          {(phase === 'ready' || phase === 'importing') && newCount > 0 && (
            <div className="sticky bottom-0 z-10 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:px-5">
              {phase === 'importing' ? (
                <div role="status" className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="inline-flex min-w-0 items-center gap-2 font-semibold text-[#0B1B3D]">
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                      <span className="truncate">Importo {progress.done + 1} di {progress.total}: {progress.current}</span>
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">non chiudere la pagina</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-[#0B1B3D] transition-[width] duration-500" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-slate-600"><strong className="text-[#0B1B3D]">{selected.size}</strong> {selected.size === 1 ? 'documento scelto' : 'documenti scelti'}</p>
                  <button type="button" onClick={importSelected} disabled={selected.size === 0} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#0B1B3D] px-4 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-40">
                    Importa come bozze
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function CandidateRow({ candidate, outcome, checked, disabled, importing, onToggle }: {
  candidate: Candidate; outcome?: Outcome; checked: boolean; disabled: boolean; importing: boolean; onToggle: () => void;
}) {
  const known = candidate.status !== 'new';
  return (
    <li className={`flex items-start gap-3 px-4 py-1.5 sm:px-5 sm:pl-12 ${known ? 'opacity-60' : ''}`}>
      <input id={`cand-${candidate.url}`} type="checkbox" checked={checked} disabled={disabled} onChange={onToggle}
        className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[#0B1B3D] disabled:cursor-default" />
      <div className="min-w-0 flex-1">
        <label htmlFor={`cand-${candidate.url}`} className={`block text-sm leading-snug text-slate-800 ${disabled ? '' : 'cursor-pointer'}`}>
          <span className="[overflow-wrap:anywhere]">{candidate.title}</span>
        </label>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
          <span>{candidate.versionLabel}</span>
          {candidate.status === 'imported' && <span className="font-semibold">· già in archivio</span>}
          {candidate.status === 'rejected' && <span className="font-semibold">· scartato in passato</span>}
          <a href={candidate.url} target="_blank" rel="noopener noreferrer" aria-label={`Apri ${candidate.title} sul sito`} className="inline-flex items-center gap-0.5 text-slate-400 hover:text-[#0B1B3D]">
            · originale <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </p>
        {importing && <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[#0B1B3D]"><Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Download e lettura del testo…</p>}
        {outcome && (
          <p className={`mt-0.5 flex items-start gap-1 text-xs font-semibold ${outcome.result === 'imported' ? 'text-emerald-700' : outcome.result === 'skipped' ? 'text-slate-500' : 'text-red-700'}`}>
            {outcome.result === 'imported' && <Check className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            {outcome.result === 'imported'
              ? `Importato${outcome.newSource ? '' : ` come nuova versione di “${outcome.sourceTitle}”`} · ${outcome.pageCount} ${outcome.pageCount === 1 ? 'pagina' : 'pagine'}${outcome.emptyPages ? `, ${outcome.emptyPages} senza testo` : ''}`
              : outcome.result === 'skipped' ? `Saltato: ${outcome.reason}` : `Errore: ${outcome.reason}`}
          </p>
        )}
      </div>
    </li>
  );
}

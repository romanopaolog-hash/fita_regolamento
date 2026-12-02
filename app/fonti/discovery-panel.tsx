'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Loader2, RefreshCw, Search } from 'lucide-react';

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

const SITE_LABEL: Record<Site, string> = { wt: 'World Taekwondo', fita: 'FITA', campania: 'Comitato regionale Campania' };
const SITES: Site[] = ['wt', 'fita', 'campania'];

export default function DiscoveryPanel({ onDone }: { onDone: (text: string) => Promise<void> }) {
  const [phase, setPhase] = useState<'idle' | 'scanning' | 'ready' | 'importing' | 'done'>('idle');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [errors, setErrors] = useState<Array<{ site: Site; category: string; message: string }>>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [progress, setProgress] = useState({ done: 0, total: 0 });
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
    setProgress({ done: 0, total: queue.length });
    let imported = 0;
    for (const [index, candidate] of queue.entries()) {
      const { token, status: _status, ...data } = candidate;
      const response = await fetch('/api/sources/discover', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import', candidate: data, token }),
      }).catch(() => null);
      const result = await response?.json().catch(() => null) as (Outcome & { error?: string }) | null;
      const outcome: Outcome = response?.ok && result?.result ? result : { result: 'error', reason: result?.error || 'Connessione non riuscita.' };
      if (outcome.result === 'imported') imported += 1;
      setOutcomes(current => ({ ...current, [candidate.url]: outcome }));
      setProgress({ done: index + 1, total: queue.length });
    }
    setSelected(new Set());
    setPhase('done');
    await onDone(imported
      ? `${imported === 1 ? 'Importato 1 documento' : `Importati ${imported} documenti`} come bozza: revisiona e approva qui sotto, poi pubblica nelle sezioni.`
      : 'Nessun documento importato.');
  };

  const visible = useMemo(() => candidates.filter(c => showKnown || c.status === 'new' || outcomes[c.url]), [candidates, showKnown, outcomes]);
  const known = candidates.filter(c => c.status !== 'new').length;
  const toggle = (url: string) => setSelected(current => {
    const next = new Set(current);
    if (next.has(url)) next.delete(url); else next.add(url);
    return next;
  });

  return (
    <section aria-labelledby="discovery-title" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 id="discovery-title" className="text-lg font-bold text-[#0B1B3D]">Cerca nuovi documenti</h2>
          <p className="mt-1 text-sm text-slate-600">
            Legge le pagine dei regolamenti di World Taekwondo e FITA e i PDF recenti del Comitato campano. I documenti scelti entrano qui come bozze: nessuno li vede finché non li approvi e li pubblichi in una sezione.
          </p>
        </div>
        <button type="button" onClick={scan} disabled={phase === 'scanning' || phase === 'importing'} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#0B1B3D] px-4 text-sm font-bold text-white hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60">
          {phase === 'scanning' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : phase === 'idle' ? <Search className="h-4 w-4" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
          {phase === 'scanning' ? 'Ricerca in corso…' : phase === 'idle' ? 'Cerca nuovi documenti' : 'Cerca di nuovo'}
        </button>
      </div>

      {message && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p>}
      {errors.length > 0 && (
        <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Non sono riuscito a leggere: {errors.map(e => `${SITE_LABEL[e.site]} › ${e.category} (${e.message})`).join('; ')}.
        </p>
      )}

      {phase !== 'idle' && phase !== 'scanning' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-slate-700">
              {candidates.length - known} nuovi su {candidates.length} trovati.
              {known > 0 && (
                <button type="button" onClick={() => setShowKnown(value => !value)} className="ml-2 font-semibold text-blue-700 underline">
                  {showKnown ? 'Nascondi' : 'Mostra'} i {known} già in archivio
                </button>
              )}
            </p>
            {phase === 'importing' && (
              <p role="status" className="inline-flex items-center gap-2 font-semibold text-[#0B1B3D]">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Importazione {progress.done} di {progress.total}…
              </p>
            )}
          </div>
          {phase === 'importing' && (
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
              <div className="h-full rounded-full bg-[#0B1B3D] transition-[width] duration-300" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
            </div>
          )}

          {SITES.map(site => {
            const items = visible.filter(c => c.site === site);
            if (!items.length) return null;
            return (
              <fieldset key={site} className="space-y-2">
                <legend className="text-sm font-bold text-[#0B1B3D]">{SITE_LABEL[site]}</legend>
                {site === 'campania' && (
                  <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Qui ci sono anche circolari, convocazioni ed elenchi di atleti: spunta solo regolamenti e comunicati utili agli arbitri, mai documenti con dati personali.
                  </p>
                )}
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {items.map(candidate => {
                    const outcome = outcomes[candidate.url];
                    const disabled = candidate.status !== 'new' || phase === 'importing' || Boolean(outcome);
                    return (
                      <li key={candidate.url} className="flex items-start gap-3 px-3 py-2">
                        <input type="checkbox" checked={selected.has(candidate.url)} disabled={disabled} onChange={() => toggle(candidate.url)}
                          aria-label={`Importa ${candidate.title}`} className="mt-1 h-4 w-4 shrink-0 accent-[#0B1B3D]" />
                        <div className="min-w-0 flex-1 text-sm">
                          <a href={candidate.url} target="_blank" rel="noopener noreferrer" className="[overflow-wrap:anywhere] font-semibold text-[#0B1B3D] hover:underline">{candidate.title}</a>
                          <p className="text-xs text-slate-500">
                            {candidate.category} · {candidate.versionLabel}
                            {candidate.status === 'imported' && ' · già in archivio'}
                            {candidate.status === 'rejected' && ' · scartato in passato'}
                          </p>
                          {outcome && (
                            <p className={`mt-0.5 flex items-start gap-1 text-xs font-semibold ${outcome.result === 'imported' ? 'text-emerald-700' : outcome.result === 'skipped' ? 'text-slate-600' : 'text-red-700'}`}>
                              {outcome.result === 'imported' && <Check className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                              {outcome.result === 'imported'
                                ? `Importato come bozza in “${outcome.sourceTitle}”${outcome.newSource ? ' (nuova scheda)' : ''} · ${outcome.pageCount} ${outcome.pageCount === 1 ? 'pagina' : 'pagine'}${outcome.emptyPages ? `, ${outcome.emptyPages} senza testo` : ''}`
                                : outcome.result === 'skipped' ? `Saltato: ${outcome.reason}` : `Errore: ${outcome.reason}`}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            );
          })}

          {visible.length === 0 && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Nessun documento nuovo: l’archivio è aggiornato.</p>}

          {phase === 'ready' && (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={importSelected} disabled={selected.size === 0} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#0B1B3D] px-4 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">
                Importa {selected.size} {selected.size === 1 ? 'documento' : 'documenti'} come bozze
              </button>
              <p className="text-xs text-slate-500">I PDF vengono scaricati uno alla volta: con molti documenti può servire qualche minuto.</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

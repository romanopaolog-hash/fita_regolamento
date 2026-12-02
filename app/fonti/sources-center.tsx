'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, ChevronDown, ExternalLink, FileText, History, Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { useUser } from '../../lib/portal-auth';
import { getSectionTabs, type SectionTab } from '../../lib/section-tabs';
import DiscoveryPanel from './discovery-panel';
import ImportQueuePanel from './import-queue-panel';

// Archivio dei documenti ufficiali (WT, FITA, ETU), solo per gli admin: importazione, revisione e approvazione.
// Un documento arriva agli utenti (e all'assistente AI) solo quando un admin lo pubblica in una sezione.

type Status = 'draft' | 'current' | 'superseded' | 'rejected';
type Version = {
  id: string; status: Status; versionLabel: string; effectiveDate: string | null; notes: string;
  fileName: string; fileSize: number; pageCount: number; emptyPages: number; originalUrl: string | null;
  importedAt: string; reviewedAt: string | null;
};
type Source = {
  id: string; title: string; body: string; discipline: string; officialUrl: string | null; versions: Version[];
};
type Preview = { emptyPageNumbers: number[]; sample: Array<{ page: number; text: string }> };

const BODIES: Record<string, string> = { WT: 'World Taekwondo', FITA: 'FITA', ETU: 'European Taekwondo Union', altro: 'Altro' };
const DISCIPLINES: Record<string, string> = {
  kyorugi: 'Kyorugi', poomsae: 'Poomsae', freestyle: 'Freestyle', para: 'Para-taekwondo', generale: 'Generale',
};
const STATUS: Record<Status, { label: string; className: string }> = {
  draft: { label: 'Bozza da revisionare', className: 'bg-amber-100 text-amber-900' },
  current: { label: 'In vigore', className: 'bg-emerald-100 text-emerald-900' },
  superseded: { label: 'Versione precedente', className: 'bg-slate-100 text-slate-700' },
  rejected: { label: 'Scartata', className: 'bg-red-50 text-red-700' },
};

const input = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-800';
const primary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#0B1B3D] px-4 text-sm font-bold text-white hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60';
const secondary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const secondaryWhite = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

const formatDate = (value: string | null) =>
  value ? new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const formatSize = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

async function send(url: string, method: string, body: unknown) {
  const response = await fetch(url, {
    method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }).catch(() => null);
  const result = await response?.json().catch(() => null) as { error?: string } | null;
  if (!response?.ok) throw new Error(result?.error || 'Operazione non riuscita. Riprova.');
  return result;
}

/** Scheda Documenti di una sezione del portale, dove si può pubblicare un documento. */
type Placement = { sectionId: string; tabId: string; label: string };

/** Dove ogni documento è pubblicato e tutte le schede Documenti disponibili. */
async function fetchPublications(): Promise<{ bySource: Map<string, Placement[]>; targets: Placement[] }> {
  const response = await fetch('/api/articles', { cache: 'no-store', credentials: 'same-origin' }).catch(() => null);
  const result = await response?.json().catch(() => null) as {
    sections?: Array<{ id: string; title?: string; hidden?: boolean; sectionTabs?: SectionTab[]; officialDocuments?: Array<{ sourceId?: string; tabId?: string }> }>;
  } | null;
  const bySource = new Map<string, Placement[]>();
  const targets: Placement[] = [];
  for (const section of result?.sections ?? []) {
    const title = section.title ?? section.id;
    const tabs = getSectionTabs(section).filter(tab => tab.kind === 'materials' && !tab.archived);
    for (const tab of tabs) {
      targets.push({ sectionId: section.id, tabId: tab.id, label: `${tabs.length > 1 ? `${title} › ${tab.title}` : title}${section.hidden ? ' (sezione nascosta)' : ''}` });
    }
    for (const item of section.officialDocuments ?? []) {
      if (typeof item?.sourceId !== 'string') continue;
      const tabId = item.tabId ?? 'materials';
      const target = targets.find(t => t.sectionId === section.id && t.tabId === tabId);
      bySource.set(item.sourceId, [...(bySource.get(item.sourceId) ?? []), target ?? { sectionId: section.id, tabId, label: title }]);
    }
  }
  return { bySource, targets };
}

async function fetchSources(): Promise<{ sources: Source[]; isAdmin: boolean } | { error: string }> {
  const response = await fetch('/api/sources', { cache: 'no-store', credentials: 'same-origin' }).catch(() => null);
  const result = await response?.json().catch(() => null) as { sources?: Source[]; isAdmin?: boolean; error?: string } | null;
  if (!response?.ok || !result?.sources) return { error: result?.error || 'Impossibile caricare i documenti ufficiali.' };
  return { sources: result.sources, isAdmin: Boolean(result.isAdmin) };
}

type Tab = 'review' | 'current' | 'all';
const BODY_BADGE: Record<string, string> = {
  WT: 'bg-[#0B1B3D] text-white', FITA: 'bg-[#A60F2D] text-white', ETU: 'bg-slate-700 text-white', altro: 'bg-slate-200 text-slate-700',
};

export default function SourcesCenter() {
  const { isLoaded, user } = useUser();
  const [sources, setSources] = useState<Source[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [bodyFilter, setBodyFilter] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState('');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<Tab | null>(null);
  const [panel, setPanel] = useState<'discover' | 'new' | null>(null);
  const [publications, setPublications] = useState<{ bySource: Map<string, Placement[]>; targets: Placement[] }>({ bySource: new Map(), targets: [] });
  const [queueKey, setQueueKey] = useState(0);

  const apply = useCallback((result: Awaited<ReturnType<typeof fetchSources>>) => {
    // L'archivio è riservato agli admin: gli utenti trovano i documenti dentro le sezioni.
    if (!('error' in result) && !result.isAdmin) { window.location.replace('/'); return; }
    if ('error' in result) setError(result.error);
    else { setSources(result.sources); setIsAdmin(result.isAdmin); setError(''); void fetchPublications().then(setPublications); }
    setLoading(false);
  }, []);
  const load = useCallback(() => fetchSources().then(apply), [apply]);
  // Aggiornamento silenzioso quando la coda produce una nuova bozza.
  const reloadQuietly = useCallback(() => { void load(); }, [load]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!user) { window.location.assign('/sign-in'); return; }
    let active = true;
    void fetchSources().then(result => { if (active) apply(result); });
    return () => { active = false; };
  }, [isLoaded, user, apply]);

  const hasDraft = (source: Source) => source.versions.some(v => v.status === 'draft');
  const hasCurrent = (source: Source) => source.versions.some(v => v.status === 'current');
  const counts = {
    review: sources.filter(hasDraft).length,
    current: sources.filter(hasCurrent).length,
    all: sources.length,
  };
  // Si apre su "Da revisionare" se c'è qualcosa da controllare.
  const activeTab: Tab = tab ?? (counts.review > 0 ? 'review' : 'all');

  const visibleList = useMemo(() => {
    const words = query.trim().toLowerCase();
    return sources.filter(source =>
      (activeTab === 'all' || (activeTab === 'review' ? hasDraft(source) : hasCurrent(source)))
      && (!bodyFilter || source.body === bodyFilter)
      && (!disciplineFilter || source.discipline === disciplineFilter)
      && (!words || source.title.toLowerCase().includes(words)));
  }, [sources, activeTab, bodyFilter, disciplineFilter, query]);
  const visible = visibleList;

  const done = async (text: string) => { setMessage(text); await load(); };

  // Selezione multipla: approvare o eliminare più documenti insieme.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selectedVisible = visible.filter(source => selected.has(source.id));
  const [bulk, setBulk] = useState<{ label: string; done: number; total: number } | null>(null);
  const toggle = (id: string) => setSelected(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  /** Esegue un'azione su più documenti, uno alla volta, con l'avanzamento a schermo. */
  const runBulk = async (label: string, items: Source[], action: (source: Source) => Promise<unknown>, doneText: (ok: number) => string) => {
    let ok = 0;
    const failed: string[] = [];
    setBulk({ label, done: 0, total: items.length });
    for (const [index, source] of items.entries()) {
      try { await action(source); ok += 1; } catch { failed.push(source.title); }
      setBulk({ label, done: index + 1, total: items.length });
    }
    setBulk(null);
    setSelected(new Set());
    if (failed.length) setError(`Non riuscito per: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? ` e altri ${failed.length - 5}` : ''}.`);
    await done(doneText(ok));
  };

  const draftOf = (source: Source) => source.versions.find(v => v.status === 'draft');
  const approveMany = async (items: Source[]) => {
    const withDraft = items.filter(draftOf);
    if (!withDraft.length) return;
    if (!window.confirm(`Approvare ${withDraft.length === 1 ? 'la bozza selezionata' : `le ${withDraft.length} bozze selezionate`}? Diventano le versioni in vigore; poi potrai pubblicarle nelle sezioni.`)) return;
    await runBulk('Approvazione', withDraft,
      source => send('/api/sources/versions', 'PATCH', { versionId: draftOf(source)!.id, action: 'approve' }),
      ok => ok === 1 ? '1 documento approvato.' : `${ok} documenti approvati.`);
  };
  const deleteMany = async (items: Source[], everything = false) => {
    if (!items.length) return;
    if (everything) {
      const typed = window.prompt(`Stai per eliminare TUTTI i ${items.length} documenti dell’archivio, con le versioni in vigore, e toglierli dalle sezioni. L’assistente AI non li userà più e non si può annullare.\n\nScrivi ELIMINA per confermare.`);
      if (typed?.trim().toUpperCase() !== 'ELIMINA') return;
    } else {
      const published = items.filter(source => source.versions.some(v => v.status === 'current' || v.status === 'superseded')).length;
      if (!window.confirm(`Eliminare definitivamente ${items.length === 1 ? 'il documento selezionato' : `i ${items.length} documenti selezionati`}?${published ? ` ${published} ${published === 1 ? 'è in vigore' : 'sono in vigore'}: spariranno anche dalle sezioni e dall’assistente AI.` : ''} L’operazione non si può annullare.`)) return;
    }
    await runBulk('Eliminazione', items,
      source => send('/api/sources', 'DELETE', { id: source.id }),
      ok => ok === 1 ? '1 documento eliminato.' : `${ok} documenti eliminati.`);
  };
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 4500);
    return () => window.clearTimeout(timer);
  }, [message]);

  if (!isLoaded || loading) return <main className="mx-auto w-full max-w-5xl p-6 text-sm text-slate-600">Caricamento documenti…</main>;

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'review', label: 'Da revisionare' }, { id: 'current', label: 'In vigore' }, { id: 'all', label: 'Tutti' },
  ];

  return (
    <main className="min-h-screen bg-[#F4F6F9] px-3 py-4 text-slate-800 sm:px-4 sm:py-6">
      <div className="mx-auto w-full max-w-5xl space-y-3">
        <header className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:px-5 sm:py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#A60F2D]">Area riservata admin</p>
            <h1 className="text-xl font-black text-[#0B1B3D] sm:text-2xl">Archivio documenti ufficiali</h1>
            <p className="mt-0.5 max-w-2xl text-sm text-slate-600">
              I regolamenti importati restano qui. Gli utenti e l’assistente AI li vedono solo dopo l’approvazione e la pubblicazione in una sezione (scheda Documenti › “+ Dall’archivio ufficiale”).
            </p>
          </div>
          <Link href="/" className={secondary}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Portale</Link>
        </header>

        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {/* Conferme come popup temporaneo, in basso: compaiono per qualche secondo e spariscono da sole. */}
        <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
          {message && (
            <p key={message} role="status" className="toast-in pointer-events-auto flex max-w-md items-center gap-2.5 rounded-xl bg-[#0B1B3D] py-2.5 pr-2 pl-3.5 text-sm text-white shadow-lg shadow-slate-900/20">
              <Check className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
              <span className="min-w-0">{message}</span>
              <button type="button" onClick={() => setMessage('')} aria-label="Chiudi" className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
            </p>
          )}
        </div>

        {isAdmin && (
          <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <button type="button" onClick={() => setPanel(value => value === 'discover' ? null : 'discover')} aria-expanded={panel === 'discover'}
              className={`group flex items-center gap-3 rounded-xl px-4 py-3 text-left shadow-sm transition-colors ${panel === 'discover' ? 'bg-[#13285a] text-white ring-2 ring-[#0B1B3D]/30' : 'bg-[#0B1B3D] text-white hover:bg-[#13285a]'}`}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white/15"><Search className="h-5 w-5" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">Cerca nuovi documenti</span>
                <span className="block text-xs text-slate-300">Controlla World Taekwondo, FITA e Comitato campano e importa i regolamenti che mancano</span>
              </span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-300 transition-transform ${panel === 'discover' ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => setPanel(value => value === 'new' ? null : 'new')} aria-expanded={panel === 'new'}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left shadow-sm transition-colors ${panel === 'new' ? 'border-[#0B1B3D]/40 bg-slate-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-[#0B1B3D]"><Plus className="h-5 w-5" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-[#0B1B3D]">Carica un PDF</span>
                <span className="block text-xs text-slate-500">Aggiungi a mano un documento dal computer</span>
              </span>
            </button>
          </div>
        )}
        {isAdmin && panel === 'discover' && (
          <DiscoveryPanel onClose={() => setPanel(null)} onQueued={added => {
            setPanel(null);
            setQueueKey(key => key + 1);
            setMessage(added === 1 ? '1 documento in coda: il sito lo importa da solo.' : `${added} documenti in coda: il sito li importa da soli, uno alla volta.`);
          }} />
        )}
        {isAdmin && <ImportQueuePanel refreshKey={queueKey} onImported={reloadQuietly} />}
        {isAdmin && panel === 'new' && <NewSourceForm onDone={async text => { setPanel(null); await done(text); }} onClose={() => setPanel(null)} />}

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-2 border-b border-slate-200 p-3 lg:flex-row lg:items-center lg:justify-between">
            <div role="tablist" aria-label="Stato dei documenti" className="flex w-full rounded-lg bg-slate-100 p-1 text-sm lg:w-auto">
              {tabs.map(item => (
                <button key={item.id} type="button" role="tab" aria-selected={activeTab === item.id} onClick={() => setTab(item.id)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition-colors lg:flex-none ${activeTab === item.id ? 'bg-white text-[#0B1B3D] shadow-sm' : 'text-slate-600 hover:text-[#0B1B3D]'}`}>
                  {item.label}
                  <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${activeTab === item.id ? (item.id === 'review' && counts.review ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600') : 'bg-slate-200/70 text-slate-600'}`}>{counts[item.id]}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
                <span className="sr-only">Cerca per titolo</span>
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Cerca per titolo…" className="h-9 w-full rounded-lg border border-slate-300 pr-3 pl-8 text-sm" />
              </label>
              <select value={bodyFilter} onChange={event => setBodyFilter(event.target.value)} aria-label="Ente" className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm">
                <option value="">Tutti gli enti</option>
                {Object.entries(BODIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <select value={disciplineFilter} onChange={event => setDisciplineFilter(event.target.value)} aria-label="Disciplina" className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm">
                <option value="">Tutte le discipline</option>
                {Object.entries(DISCIPLINES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>

          {visible.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              {sources.length === 0 ? 'L’archivio è vuoto: usa “Cerca nuovi documenti” o “Nuovo documento”.'
                : activeTab === 'review' && counts.review === 0 ? 'Nessuna bozza da revisionare.' : 'Nessun documento corrisponde ai filtri.'}
            </p>
          ) : (
            <>
              {isAdmin && (
                <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm sm:px-4">
                  <input id="select-all" type="checkbox" disabled={Boolean(bulk)}
                    checked={visible.every(source => selected.has(source.id))}
                    ref={box => { if (box) box.indeterminate = visible.some(source => selected.has(source.id)) && !visible.every(source => selected.has(source.id)); }}
                    onChange={event => setSelected(event.target.checked ? new Set(visible.map(source => source.id)) : new Set())}
                    className="h-4 w-4 accent-[#0B1B3D]" />
                  <label htmlFor="select-all" className="cursor-pointer font-semibold text-slate-700">Seleziona tutti ({visible.length})</label>
                  {selectedVisible.length > 0 && <span className="text-slate-500">· {selectedVisible.length} selezionati</span>}
                </div>
              )}
              <ul className="divide-y divide-slate-200">
                {visible.map(source => (
                  <SourceRow key={source.id} source={source} isAdmin={isAdmin} publishedIn={publications.bySource.get(source.id) ?? []} targets={publications.targets} onDone={done} onError={setError}
                    selected={selected.has(source.id)} onToggle={bulk ? undefined : () => toggle(source.id)} />
                ))}
              </ul>
            </>
          )}

          {isAdmin && (selectedVisible.length > 0 || bulk) && (
            <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white/95 px-3 py-3 backdrop-blur sm:px-4">
              {bulk ? (
                <div role="status" className="flex w-full items-center gap-3 text-sm font-semibold text-[#0B1B3D]">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                  <span className="shrink-0">{bulk.label}: {bulk.done} di {bulk.total}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <span className="block h-full rounded-full bg-[#0B1B3D] transition-[width] duration-300" style={{ width: `${(bulk.done / Math.max(1, bulk.total)) * 100}%` }} />
                  </span>
                </div>
              ) : (
                <>
                  <span className="mr-auto text-sm text-slate-600"><strong className="text-[#0B1B3D]">{selectedVisible.length}</strong> {selectedVisible.length === 1 ? 'documento selezionato' : 'documenti selezionati'}</span>
                  <button type="button" onClick={() => setSelected(new Set())} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Annulla</button>
                  {selectedVisible.some(draftOf) && (
                    <button type="button" onClick={() => approveMany(selectedVisible)} className={primary}>
                      <Check className="h-4 w-4" aria-hidden="true" /> Approva {selectedVisible.filter(draftOf).length === 1 ? 'la bozza' : `${selectedVisible.filter(draftOf).length} bozze`}
                    </button>
                  )}
                  <button type="button" onClick={() => deleteMany(selectedVisible)} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-red-700 px-4 text-sm font-bold text-white hover:bg-red-800">
                    <Trash2 className="h-4 w-4" aria-hidden="true" /> Elimina
                  </button>
                </>
              )}
            </div>
          )}
        </section>

        {isAdmin && sources.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-white px-4 py-3">
            <p className="text-sm text-slate-600"><strong className="text-red-800">Svuota l’archivio</strong> · elimina tutti i {sources.length} documenti, anche quelli in vigore.</p>
            <button type="button" disabled={Boolean(bulk)} onClick={() => deleteMany(sources, true)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-red-300 px-3 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-50">
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Elimina tutti
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

function SourceRow({ source, isAdmin, publishedIn, targets, onDone, onError, selected, onToggle }: {
  source: Source; isAdmin: boolean; publishedIn: Placement[]; targets: Placement[]; onDone: (text: string) => Promise<void>; onError: (text: string) => void;
  selected: boolean; onToggle?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const current = source.versions.find(v => v.status === 'current');
  const previous = source.versions.filter(v => v.status === 'superseded');
  const review = source.versions.filter(v => v.status === 'draft');
  const latest = review[0] ?? current;

  const remove = async () => {
    const warning = current || previous.length
      ? `Eliminare definitivamente “${source.title}”?\n\nSi cancellano tutte le versioni, anche quella in vigore${publishedIn.length ? `; il documento sparisce da ${publishedIn.map(p => p.label).join(', ')}` : ''} e l’assistente AI non lo userà più. L’operazione non si può annullare.`
      : `Eliminare “${source.title}”? Il PDF verrà cancellato.`;
    if (!window.confirm(warning)) return;
    try { await send('/api/sources', 'DELETE', { id: source.id }); await onDone('Documento eliminato.'); }
    catch (error) { onError(error instanceof Error ? error.message : 'Eliminazione non riuscita.'); }
  };

  return (
    <li className={selected ? 'bg-blue-50/50' : open ? 'bg-slate-50' : ''}>
      <div className="flex items-start gap-3 px-3 py-3 sm:px-4">
        {isAdmin && (
          <input type="checkbox" checked={selected} disabled={!onToggle} onChange={() => onToggle?.()} aria-label={`Seleziona ${source.title}`}
            className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-[#0B1B3D]" />
        )}
        <span className={`mt-0.5 inline-flex h-6 min-w-11 shrink-0 items-center justify-center rounded px-1.5 text-[11px] font-black ${BODY_BADGE[source.body] ?? BODY_BADGE.altro}`}>
          {source.body === 'altro' ? 'ALTRO' : source.body}
        </span>
        <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} className="min-w-0 flex-1 text-left">
          <span className="block [overflow-wrap:anywhere] text-sm font-bold text-[#0B1B3D]">{source.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span>{DISCIPLINES[source.discipline] ?? source.discipline}</span>
            {latest && <><span aria-hidden="true">·</span><span>{latest.versionLabel}</span></>}
            {review.length > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">{review.length === 1 ? 'Bozza' : `${review.length} bozze`}</span>}
            {current && <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-900">In vigore</span>}
            <span className={`rounded-full px-2 py-0.5 font-semibold ${publishedIn.length ? 'bg-blue-50 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>
              {publishedIn.length ? `Pubblicato in ${publishedIn.map(p => p.label).join(', ')}` : 'Solo in archivio'}
            </span>
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1">
          {latest && (
            <a href={`/api/sources/file?version=${latest.id}`} target="_blank" rel="noopener" aria-label={`Apri il PDF di ${source.title}`} title="Apri il PDF"
              className="grid h-9 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </a>
          )}
          <button type="button" onClick={() => setOpen(value => !value)} aria-label={open ? 'Chiudi i dettagli' : 'Apri i dettagli'} aria-expanded={open}
            className="grid h-9 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100">
            <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {open && (
        <div className="px-3 pb-4 sm:pl-[4.75rem] sm:pr-4">
          <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {isAdmin && review.map(v => <DraftReview key={v.id} version={v} canDiscard={Boolean(current)} onDone={onDone} onError={onError} />)}
            {current && (
              <DetailBlock title="Versione in vigore" badge={<span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-900">In vigore</span>}>
                <VersionDetails version={current} />
              </DetailBlock>
            )}
            {isAdmin && current && (
              <DetailBlock title="Visibile agli utenti in">
                <PublishControl source={source} publishedIn={publishedIn} targets={targets} onDone={onDone} onError={onError} />
              </DetailBlock>
            )}
            {!current && review.length === 0 && <p className="p-4 text-sm text-slate-600">Nessuna versione in vigore.</p>}
            {previous.length > 0 && (
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                  <History className="h-4 w-4 text-slate-500" aria-hidden="true" /> Versioni precedenti ({previous.length})
                  <ChevronDown className="ml-auto h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="space-y-4 px-4 pb-4">{previous.map(v => <VersionDetails key={v.id} version={v} />)}</div>
              </details>
            )}
            {isAdmin && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-2.5">
                {source.officialUrl
                  ? <a href={source.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-[#0B1B3D] hover:underline">Pagina dell’ente <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
                  : <span />}
                <button type="button" onClick={remove} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50">
                  <Trash2 className="h-4 w-4" aria-hidden="true" /> Elimina documento
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function DetailBlock({ title, badge, tone = 'plain', children }: { title: string; badge?: React.ReactNode; tone?: 'plain' | 'draft'; children: React.ReactNode }) {
  return (
    <section className={`space-y-3 p-4 ${tone === 'draft' ? 'bg-amber-50/60' : ''}`}>
      <h3 className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#0B1B3D]">{title}{badge}</h3>
      {children}
    </section>
  );
}

/** Tutte le informazioni di una versione, leggibili: etichetta a sinistra, valore a destra. */
function VersionDetails({ version }: { version: Version }) {
  const rows: Array<[string, React.ReactNode]> = [
    ['Versione', version.versionLabel],
    ['In vigore dal', version.effectiveDate ? formatDate(version.effectiveDate) : 'non indicato'],
    ['Pagine', <>{version.pageCount}{version.emptyPages > 0 && <span className="font-semibold text-amber-800"> · {version.emptyPages} senza testo (scansioni)</span>}</>],
    ['File', <span className="[overflow-wrap:anywhere]">{version.fileName} · {formatSize(version.fileSize)}</span>],
    ['Importato il', formatDate(version.importedAt)],
  ];
  if (version.reviewedAt && version.status !== 'draft') rows.push(['Approvato il', formatDate(version.reviewedAt)]);
  if (version.originalUrl) rows.push(['Origine', <a href={version.originalUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#0B1B3D] hover:underline">sito originale <ExternalLink className="h-3 w-3" aria-hidden="true" /></a>]);
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-slate-800">{value}</dd>
          </div>
        ))}
      </dl>
      {version.notes && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">{version.notes}</p>}
      <div className="flex flex-wrap gap-2">
        <a href={`/api/sources/file?version=${version.id}`} target="_blank" rel="noopener" className={secondaryWhite}><FileText className="h-4 w-4" aria-hidden="true" /> Apri il PDF</a>
        <a href={`/api/sources/file?version=${version.id}&download=1`} className={secondaryWhite}>Scarica</a>
      </div>
    </div>
  );
}

/** Pubblica il documento in vigore nella scheda Documenti di una sezione, o lo toglie. */
function PublishControl({ source, publishedIn, targets, onDone, onError }: {
  source: Source; publishedIn: Placement[]; targets: Placement[]; onDone: (text: string) => Promise<void>; onError: (text: string) => void;
}) {
  const available = targets.filter(t => !publishedIn.some(p => p.sectionId === t.sectionId && p.tabId === t.tabId));
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const key = (p: Placement) => `${p.sectionId}::${p.tabId}`;

  const change = async (placement: Placement, publish: boolean) => {
    if (!publish && !window.confirm(`Togliere “${source.title}” da ${placement.label}? Resta nell’archivio.`)) return;
    setBusy(true);
    try {
      await send('/api/sources/publish', 'POST', { sourceId: source.id, sectionId: placement.sectionId, tabId: placement.tabId, publish });
      setChoice('');
      await onDone(publish ? `Pubblicato in ${placement.label}: ora è visibile a tutti.` : `Tolto da ${placement.label}.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Operazione non riuscita.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2.5">
      {publishedIn.length === 0
        ? <p className="text-sm text-slate-600">Nessuna sezione: per ora resta solo nell’archivio e l’assistente AI non lo usa.</p>
        : (
          <ul className="flex flex-wrap gap-1.5">
            {publishedIn.map(placement => (
              <li key={key(placement)} className="inline-flex items-center gap-1 rounded-full bg-blue-50 py-1 pr-1 pl-3 text-sm font-semibold text-blue-800">
                {placement.label}
                <button type="button" disabled={busy} onClick={() => change(placement, false)} aria-label={`Togli da ${placement.label}`} title="Togli da questa sezione" className="grid h-6 w-6 place-items-center rounded-full hover:bg-blue-100 disabled:opacity-40"><X className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>
        )}
      {available.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <select value={choice} onChange={event => setChoice(event.target.value)} aria-label="Sezione in cui pubblicare" className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-sm sm:max-w-xs">
            <option value="">Scegli una sezione…</option>
            {available.map(t => <option key={key(t)} value={key(t)}>{t.label}</option>)}
          </select>
          <button type="button" disabled={!choice || busy} onClick={() => { const target = available.find(t => key(t) === choice); if (target) void change(target, true); }}
            className={`${primary} disabled:opacity-40`}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Pubblica
          </button>
        </div>
      )}
    </div>
  );
}

function DraftReview({ version, canDiscard, onDone, onError }: {
  version: Version; canDiscard: boolean; onDone: (text: string) => Promise<void>; onError: (text: string) => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);

  const loadPreview = async () => {
    const response = await fetch(`/api/sources/preview?version=${version.id}`, { cache: 'no-store' }).catch(() => null);
    const result = await response?.json().catch(() => null) as Preview & { error?: string } | null;
    if (!response?.ok || !result) onError(result?.error || 'Anteprima non disponibile.');
    else setPreview(result);
  };

  const review = async (action: 'approve' | 'reject') => {
    const question = action === 'approve'
      ? `Approvare “${version.versionLabel}”? Diventa la versione in vigore: poi potrai pubblicarla in una sezione.`
      : `Scartare la bozza “${version.versionLabel}”? Il documento resta con la versione in vigore attuale.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      await send('/api/sources/versions', 'PATCH', { versionId: version.id, action });
      await onDone(action === 'approve' ? `“${version.versionLabel}” è ora in vigore.` : 'Bozza scartata: resta la versione in vigore.');
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Operazione non riuscita.');
      setBusy(false);
    }
  };

  return (
    <DetailBlock title={canDiscard ? 'Nuova versione da revisionare' : 'Bozza da revisionare'} tone="draft"
      badge={<span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">Bozza</span>}>
      <VersionDetails version={version} />
      {version.emptyPages > 0 && (
        <p className="text-xs font-semibold text-amber-900">
          {version.emptyPages} pagine su {version.pageCount} non contengono testo (probabilmente scansioni): l’assistente AI non potrà usarle.
        </p>
      )}
      {preview && (
        <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">
          {preview.emptyPageNumbers.length > 0 && <p>Pagine senza testo: {preview.emptyPageNumbers.join(', ')}.</p>}
          {preview.sample.length === 0 && <p>Nessun testo estratto.</p>}
          {preview.sample.map(item => (
            <p key={item.page} className="whitespace-pre-wrap"><strong>Pagina {item.page}:</strong> {item.text}{item.text.length >= 600 ? '…' : ''}</p>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2 border-t border-amber-200/70 pt-3">
        <button type="button" disabled={busy} onClick={() => review('approve')} className={primary}><Check className="h-4 w-4" aria-hidden="true" /> Approva</button>
        {!preview && <button type="button" onClick={loadPreview} className={secondaryWhite}>Controlla il testo estratto</button>}
        {/* Scartare ha senso solo se c'è già una versione in vigore da tenere; altrimenti si elimina il documento. */}
        {canDiscard && <button type="button" disabled={busy} onClick={() => review('reject')} className={`${secondaryWhite} text-red-700 hover:bg-red-50`}>Scarta questa bozza</button>}
      </div>
    </DetailBlock>
  );
}

/** Nuovo documento caricato a mano: scheda e PDF insieme, entra come bozza. */
function NewSourceForm({ onDone, onClose }: { onDone: (text: string) => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get('file');
    setError('');
    if (!(file instanceof File) || file.size === 0) { setError('Seleziona il PDF.'); return; }
    if (!file.name.toLowerCase().endsWith('.pdf')) { setError('Il file deve essere un PDF.'); return; }
    let sourceId: string | null = null;
    try {
      setBusy('Creazione del documento…');
      const created = await send('/api/sources', 'POST', {
        title: data.get('title'), body: data.get('body'), discipline: data.get('discipline'), officialUrl: data.get('officialUrl') || null,
      }) as { id: string };
      sourceId = created.id;
      // 1. Il server autorizza il caricamento; 2. il browser carica il PDF; 3. il server ne legge il testo.
      setBusy('Caricamento del PDF…');
      const ticket = await send('/api/sources/upload', 'POST', { size: file.size }) as { uploadUrl: string; pathname: string };
      const upload = await fetch(ticket.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/pdf', 'x-upsert': 'false' }, body: file });
      if (!upload.ok) throw new Error('Caricamento del PDF non riuscito.');
      setBusy('Lettura del testo…');
      const result = await send('/api/sources/versions', 'POST', {
        sourceId, mode: 'upload', pathname: ticket.pathname, fileName: file.name, originalUrl: data.get('officialUrl') || null,
        versionLabel: data.get('versionLabel'), effectiveDate: data.get('effectiveDate') || null, notes: '',
      }) as { pageCount?: number; emptyPages?: number };
      form.reset();
      const empty = result?.emptyPages ? `, ${result.emptyPages} senza testo` : '';
      await onDone(`Bozza creata (${result?.pageCount === 1 ? '1 pagina' : `${result?.pageCount ?? '?'} pagine`}${empty}): la trovi in “Da revisionare”.`);
    } catch (err) {
      // Se il PDF non è entrato, la scheda vuota non serve.
      if (sourceId) await send('/api/sources', 'DELETE', { id: sourceId }).catch(() => {});
      setError(err instanceof Error ? err.message : 'Creazione non riuscita.');
    } finally {
      setBusy('');
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 sm:p-5">
      <div className="flex items-start justify-between gap-3 sm:col-span-2">
        <div>
          <h2 className="text-base font-bold text-[#0B1B3D]">Nuovo documento</h2>
          <p className="text-sm text-slate-600">Carica un PDF dal computer: entra come bozza da revisionare.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Chiudi" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
      </div>
      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Titolo
        <input name="title" required maxLength={200} placeholder="Es. Competition Rules & Interpretation" className={input} />
      </label>
      <label className="text-sm font-semibold text-slate-700">Ente
        <select name="body" required defaultValue="FITA" className={input}>
          {Object.entries(BODIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="text-sm font-semibold text-slate-700">Disciplina
        <select name="discipline" required defaultValue="kyorugi" className={input}>
          {Object.entries(DISCIPLINES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">File PDF (max 50 MB)
        <input name="file" type="file" accept="application/pdf,.pdf" required className={input} />
      </label>
      <label className="text-sm font-semibold text-slate-700">Versione
        <input name="versionLabel" required maxLength={120} placeholder="Es. Edizione 2026" className={input} />
      </label>
      <label className="text-sm font-semibold text-slate-700">In vigore dal (facoltativo)
        <input name="effectiveDate" type="date" className={input} />
      </label>
      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Pagina ufficiale (facoltativa)
        <input name="officialUrl" type="url" placeholder="https://www.taekwondoitalia.it/…" className={input} />
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-red-700 sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={Boolean(busy)} className={primary}>{busy ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {busy}</> : 'Crea la bozza'}</button>
        <button type="button" onClick={onClose} className={secondary}>Annulla</button>
      </div>
    </form>
  );
}

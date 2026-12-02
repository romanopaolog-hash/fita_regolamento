'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, ChevronDown, ExternalLink, FileText, History, Loader2, Plus, Search, Trash2, Upload, X } from 'lucide-react';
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

  const visible = useMemo(() => {
    const words = query.trim().toLowerCase();
    return sources.filter(source =>
      (activeTab === 'all' || (activeTab === 'review' ? hasDraft(source) : hasCurrent(source)))
      && (!bodyFilter || source.body === bodyFilter)
      && (!disciplineFilter || source.discipline === disciplineFilter)
      && (!words || source.title.toLowerCase().includes(words)));
  }, [sources, activeTab, bodyFilter, disciplineFilter, query]);

  const done = async (text: string) => { setMessage(text); await load(); };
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
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setPanel(value => value === 'discover' ? null : 'discover')} aria-expanded={panel === 'discover'}
              className={panel === 'discover' ? primary : secondaryWhite}>
              <Search className="h-4 w-4" aria-hidden="true" /> Cerca nuovi documenti
            </button>
            <button type="button" onClick={() => setPanel(value => value === 'new' ? null : 'new')} aria-expanded={panel === 'new'}
              className={panel === 'new' ? primary : secondaryWhite}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Nuovo documento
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
            <ul className="divide-y divide-slate-200">
              {visible.map(source => (
                <SourceRow key={source.id} source={source} isAdmin={isAdmin} publishedIn={publications.bySource.get(source.id) ?? []} targets={publications.targets} onDone={done} onError={setError} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

function SourceRow({ source, isAdmin, publishedIn, targets, onDone, onError }: {
  source: Source; isAdmin: boolean; publishedIn: Placement[]; targets: Placement[]; onDone: (text: string) => Promise<void>; onError: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const current = source.versions.find(v => v.status === 'current');
  const previous = source.versions.filter(v => v.status === 'superseded');
  const review = source.versions.filter(v => v.status === 'draft');
  const rejected = source.versions.filter(v => v.status === 'rejected');
  const canDelete = isAdmin;
  const latest = review[0] ?? current;

  const remove = async () => {
    const warning = current || previous.length
      ? `Eliminare definitivamente “${source.title}”?\n\nSi cancellano tutte le versioni, anche quella in vigore${publishedIn.length ? `; il documento sparisce da ${publishedIn.map(p => p.label).join(', ')}` : ''} e l’assistente AI non lo userà più. L’operazione non si può annullare.`
      : `Eliminare “${source.title}” e le sue bozze?`;
    if (!window.confirm(warning)) return;
    try { await send('/api/sources', 'DELETE', { id: source.id }); await onDone('Documento eliminato.'); }
    catch (error) { onError(error instanceof Error ? error.message : 'Eliminazione non riuscita.'); }
  };

  return (
    <li className={open ? 'bg-slate-50/60' : ''}>
      <div className="flex items-start gap-3 px-3 py-3 sm:px-4">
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
        <div className="space-y-3 px-3 pb-4 sm:pl-[4.75rem] sm:pr-4">
          {isAdmin && review.map(v => <DraftReview key={v.id} version={v} onDone={onDone} onError={onError} />)}
          {current && <VersionRow version={current} />}
          {isAdmin && current && <PublishControl source={source} publishedIn={publishedIn} targets={targets} onDone={onDone} onError={onError} />}
          {!current && review.length === 0 && <p className="text-sm text-slate-600">Nessuna versione in vigore.</p>}
          {previous.length > 0 && (
            <details className="rounded-lg border border-slate-200 bg-white">
              <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-semibold text-slate-700">
                <History className="h-4 w-4" aria-hidden="true" /> Versioni precedenti ({previous.length})
              </summary>
              <div className="space-y-2 border-t border-slate-200 p-2">{previous.map(v => <VersionRow key={v.id} version={v} />)}</div>
            </details>
          )}
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setShowImport(value => !value)} className={secondaryWhite} aria-expanded={showImport}>
                <Upload className="h-4 w-4" aria-hidden="true" /> {showImport ? 'Chiudi importazione' : 'Importa nuova versione'}
              </button>
              {source.officialUrl && (
                <a href={source.officialUrl} target="_blank" rel="noopener noreferrer" className={secondaryWhite}>
                  Pagina ufficiale <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
              {canDelete && <button type="button" onClick={remove} className={`${secondaryWhite} text-red-700 hover:bg-red-50`}><Trash2 className="h-4 w-4" aria-hidden="true" /> Elimina</button>}
            </div>
          )}
          {showImport && <ImportForm source={source} onDone={async text => { setShowImport(false); await onDone(text); }} />}
          {rejected.length > 0 && <p className="text-xs text-slate-500">Bozze scartate: {rejected.map(v => v.versionLabel).join(', ')}.</p>}
        </div>
      )}
    </li>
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
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-sm font-semibold text-[#0B1B3D]">Visibile agli utenti in</p>
      {publishedIn.length === 0
        ? <p className="mt-0.5 text-xs text-slate-500">Nessuna sezione: per ora resta solo nell’archivio.</p>
        : (
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {publishedIn.map(placement => (
              <li key={key(placement)} className="inline-flex items-center gap-1 rounded-full bg-blue-50 py-0.5 pr-1 pl-2.5 text-xs font-semibold text-blue-800">
                {placement.label}
                <button type="button" disabled={busy} onClick={() => change(placement, false)} aria-label={`Togli da ${placement.label}`} className="grid h-5 w-5 place-items-center rounded-full hover:bg-blue-100 disabled:opacity-40"><X className="h-3 w-3" /></button>
              </li>
            ))}
          </ul>
        )}
      {available.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          <select value={choice} onChange={event => setChoice(event.target.value)} aria-label="Sezione in cui pubblicare" className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm sm:flex-none">
            <option value="">Scegli una sezione…</option>
            {available.map(t => <option key={key(t)} value={key(t)}>{t.label}</option>)}
          </select>
          <button type="button" disabled={!choice || busy} onClick={() => { const target = available.find(t => key(t) === choice); if (target) void change(target, true); }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B1B3D] px-3 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-40">
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Pubblica
          </button>
        </div>
      )}
    </div>
  );
}

function VersionRow({ version }: { version: Version }) {
  const status = STATUS[version.status];
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
          {version.versionLabel}
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${status.className}`}>{status.label}</span>
        </p>
        <p className="text-xs text-slate-500">
          {version.effectiveDate ? `In vigore dal ${formatDate(version.effectiveDate)} · ` : ''}
          {version.pageCount === 1 ? '1 pagina' : `${version.pageCount} pagine`} · {formatSize(version.fileSize)}
          {version.emptyPages > 0 && <span className="font-semibold text-amber-800"> · {version.emptyPages} senza testo</span>}
        </p>
      </div>
      <div className="flex gap-1 text-sm">
        <a href={`/api/sources/file?version=${version.id}`} target="_blank" rel="noopener" className="rounded-lg px-2.5 py-1.5 font-semibold text-[#0B1B3D] hover:bg-slate-100">Apri</a>
        <a href={`/api/sources/file?version=${version.id}&download=1`} className="rounded-lg px-2.5 py-1.5 font-semibold text-[#0B1B3D] hover:bg-slate-100">Scarica</a>
      </div>
    </div>
  );
}

function DraftReview({ version, onDone, onError }: {
  version: Version; onDone: (text: string) => Promise<void>; onError: (text: string) => void;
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
      ? `Approvare "${version.versionLabel}"? Diventa la versione in vigore: poi potrai pubblicarla in una sezione dalla scheda “In vigore”.`
      : `Scartare "${version.versionLabel}"? Il PDF verrà eliminato.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      await send('/api/sources/versions', 'PATCH', { versionId: version.id, action });
      await onDone(action === 'approve' ? `"${version.versionLabel}" è ora in vigore.` : 'Bozza scartata.');
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Operazione non riuscita.');
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5">
      <VersionRow version={version} />
      {version.notes && <p className="px-1 text-xs text-slate-600">{version.notes}</p>}
      {version.emptyPages > 0 && (
        <p className="px-1 text-xs font-semibold text-amber-900">
          {version.emptyPages} pagine su {version.pageCount} non contengono testo (probabilmente scansioni): l’assistente AI non potrà usarle.
        </p>
      )}
      {preview && (
        <div className="max-h-60 space-y-2 overflow-y-auto rounded-lg bg-white p-3 text-xs text-slate-700">
          {preview.emptyPageNumbers.length > 0 && <p>Pagine senza testo: {preview.emptyPageNumbers.join(', ')}.</p>}
          {preview.sample.length === 0 && <p>Nessun testo estratto.</p>}
          {preview.sample.map(item => (
            <p key={item.page} className="whitespace-pre-wrap"><strong>Pagina {item.page}:</strong> {item.text}{item.text.length >= 600 ? '…' : ''}</p>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => review('approve')} className={primary}><Check className="h-4 w-4" aria-hidden="true" /> Approva</button>
        {!preview && <button type="button" onClick={loadPreview} className={secondaryWhite}>Controlla il testo</button>}
        <button type="button" disabled={busy} onClick={() => review('reject')} className={`${secondaryWhite} text-red-700 hover:bg-red-50`}>Scarta</button>
      </div>
    </div>
  );
}

function NewSourceForm({ onDone, onClose }: { onDone: (text: string) => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError('');
    try {
      await send('/api/sources', 'POST', {
        title: data.get('title'), body: data.get('body'), discipline: data.get('discipline'), officialUrl: data.get('officialUrl') || null,
      });
      form.reset();
      await onDone('Documento creato: aprilo nell’elenco e importa il suo PDF.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Creazione non riuscita.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 sm:p-5">
      <h2 className="text-base font-bold text-[#0B1B3D] sm:col-span-2">Nuovo documento</h2>
      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Titolo
        <input name="title" required maxLength={200} placeholder="Es. Competition Rules & Interpretation" className={input} />
      </label>
      <label className="text-sm font-semibold text-slate-700">Ente
        <select name="body" required defaultValue="WT" className={input}>
          {Object.entries(BODIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="text-sm font-semibold text-slate-700">Disciplina
        <select name="discipline" required defaultValue="kyorugi" className={input}>
          {Object.entries(DISCIPLINES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Pagina ufficiale (facoltativa)
        <input name="officialUrl" type="url" placeholder="https://www.worldtaekwondo.org/…" className={input} />
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-red-700 sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={busy} className={primary}>{busy ? 'Creazione…' : 'Crea documento'}</button>
        <button type="button" onClick={onClose} className={secondary}>Annulla</button>
      </div>
    </form>
  );
}

function ImportForm({ source, onDone }: { source: Source; onDone: (text: string) => Promise<void> }) {
  const [mode, setMode] = useState<'upload' | 'link'>('upload');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const common = {
      sourceId: source.id,
      versionLabel: data.get('versionLabel'),
      effectiveDate: data.get('effectiveDate') || null,
      notes: data.get('notes') || '',
    };
    setError('');
    try {
      let result: { pageCount?: number; emptyPages?: number } | null;
      if (mode === 'upload') {
        const file = data.get('file');
        if (!(file instanceof File) || file.size === 0) throw new Error('Seleziona un PDF.');
        if (!file.name.toLowerCase().endsWith('.pdf')) throw new Error('Il file deve essere un PDF.');
        // 1. Il server autorizza il caricamento; 2. il browser carica il PDF su Supabase; 3. il server lo elabora.
        setBusy('Caricamento del PDF…');
        const ticket = await send('/api/sources/upload', 'POST', { size: file.size }) as { uploadUrl: string; pathname: string };
        const upload = await fetch(ticket.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/pdf', 'x-upsert': 'false' }, body: file });
        if (!upload.ok) throw new Error('Caricamento del PDF non riuscito.');
        setBusy('Lettura del testo…');
        result = await send('/api/sources/versions', 'POST', {
          ...common, mode: 'upload', pathname: ticket.pathname, fileName: file.name, originalUrl: data.get('originalUrl') || null,
        }) as typeof result;
      } else {
        setBusy('Download dal sito ufficiale…');
        result = await send('/api/sources/versions', 'POST', { ...common, mode: 'link', url: data.get('url') }) as typeof result;
      }
      const empty = result?.emptyPages ? ` (${result.emptyPages} pagine senza testo)` : '';
      await onDone(`Bozza importata: ${result?.pageCount === 1 ? '1 pagina' : `${result?.pageCount ?? '?'} pagine`}${empty}. Controllala e approvala per pubblicarla.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Importazione non riuscita.');
    } finally {
      setBusy('');
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
      <fieldset className="flex flex-wrap gap-2 sm:col-span-2">
        <legend className="mb-1 text-sm font-semibold text-slate-700">Da dove arriva il PDF?</legend>
        <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold">
          <input type="radio" checked={mode === 'upload'} onChange={() => setMode('upload')} /> Dal computer
        </label>
        <label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold">
          <input type="radio" checked={mode === 'link'} onChange={() => setMode('link')} /> Da un link ufficiale
        </label>
      </fieldset>
      {mode === 'upload' ? (
        <>
          <label className="text-sm font-semibold text-slate-700 sm:col-span-2">File PDF (max 50 MB)
            <input name="file" type="file" accept="application/pdf,.pdf" required className={input} />
          </label>
          <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Link all’originale (facoltativo)
            <input name="originalUrl" type="url" placeholder="https://…" className={input} />
          </label>
        </>
      ) : (
        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Link al PDF
          <input name="url" type="url" required placeholder="https://www.worldtaekwondo.org/…/regolamento.pdf" className={input} />
          <span className="mt-1 block text-xs font-normal text-slate-500">Il server scarica il file una sola volta. Se il sito non lo permette, scaricalo e usa “Dal computer”.</span>
        </label>
      )}
      <label className="text-sm font-semibold text-slate-700">Versione
        <input name="versionLabel" required maxLength={120} placeholder="Es. Edizione giugno 2026" className={input} />
      </label>
      <label className="text-sm font-semibold text-slate-700">In vigore dal (facoltativo)
        <input name="effectiveDate" type="date" className={input} />
      </label>
      <label className="text-sm font-semibold text-slate-700 sm:col-span-2">Note (facoltative)
        <textarea name="notes" maxLength={1000} rows={2} placeholder="Es. Principali modifiche rispetto alla versione precedente" className={input} />
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-red-700 sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <button type="submit" disabled={Boolean(busy)} className={primary}>{busy || 'Importa come bozza'}</button>
      </div>
    </form>
  );
}

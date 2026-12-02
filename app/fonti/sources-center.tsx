'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, ExternalLink, FileText, History } from 'lucide-react';
import { useUser } from '../../lib/portal-auth';
import DiscoveryPanel from './discovery-panel';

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

/** Sezioni in cui ogni documento è pubblicato (sourceId → titoli delle sezioni). */
async function fetchPublications(): Promise<Map<string, string[]>> {
  const response = await fetch('/api/articles', { cache: 'no-store', credentials: 'same-origin' }).catch(() => null);
  const result = await response?.json().catch(() => null) as { sections?: Array<{ title?: string; id: string; officialDocuments?: Array<{ sourceId?: string }> }> } | null;
  const map = new Map<string, string[]>();
  for (const section of result?.sections ?? []) {
    for (const item of section.officialDocuments ?? []) {
      if (typeof item?.sourceId !== 'string') continue;
      const titles = map.get(item.sourceId) ?? [];
      if (!titles.includes(section.title ?? section.id)) titles.push(section.title ?? section.id);
      map.set(item.sourceId, titles);
    }
  }
  return map;
}

async function fetchSources(): Promise<{ sources: Source[]; isAdmin: boolean } | { error: string }> {
  const response = await fetch('/api/sources', { cache: 'no-store', credentials: 'same-origin' }).catch(() => null);
  const result = await response?.json().catch(() => null) as { sources?: Source[]; isAdmin?: boolean; error?: string } | null;
  if (!response?.ok || !result?.sources) return { error: result?.error || 'Impossibile caricare i documenti ufficiali.' };
  return { sources: result.sources, isAdmin: Boolean(result.isAdmin) };
}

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
  const [publications, setPublications] = useState<Map<string, string[]>>(new Map());

  const apply = useCallback((result: Awaited<ReturnType<typeof fetchSources>>) => {
    // L'archivio è riservato agli admin: gli utenti trovano i documenti dentro le sezioni.
    if (!('error' in result) && !result.isAdmin) { window.location.replace('/'); return; }
    if ('error' in result) setError(result.error);
    else { setSources(result.sources); setIsAdmin(result.isAdmin); setError(''); void fetchPublications().then(setPublications); }
    setLoading(false);
  }, []);
  const load = useCallback(() => fetchSources().then(apply), [apply]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!user) { window.location.assign('/sign-in'); return; }
    let active = true;
    void fetchSources().then(result => { if (active) apply(result); });
    return () => { active = false; };
  }, [isLoaded, user, apply]);

  const visible = useMemo(() => {
    const words = query.trim().toLowerCase();
    return sources.filter(source =>
      (!bodyFilter || source.body === bodyFilter)
      && (!disciplineFilter || source.discipline === disciplineFilter)
      && (!words || source.title.toLowerCase().includes(words)));
  }, [sources, bodyFilter, disciplineFilter, query]);

  const drafts = sources.reduce((count, source) => count + source.versions.filter(v => v.status === 'draft').length, 0);

  const done = async (text: string) => { setMessage(text); await load(); };

  if (!isLoaded || loading) return <main className="mx-auto w-full max-w-5xl p-6 text-sm text-slate-600">Caricamento documenti…</main>;

  return (
    <main className="min-h-screen bg-[#F4F6F9] px-4 py-6 text-slate-800">
      <div className="mx-auto w-full max-w-5xl space-y-4">
        <header className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Area riservata admin</p>
            <h1 className="mt-1 text-2xl font-black text-[#0B1B3D]">Archivio documenti ufficiali</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Qui arrivano i regolamenti importati e restano visibili solo agli admin. Per mostrarli agli utenti apri la sezione, scheda Documenti, e usa “+ Dall’archivio ufficiale”: solo allora diventano anche una fonte dell’assistente AI.
            </p>
          </div>
          <Link href="/" className={primary}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Torna al portale</Link>
        </header>

        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{message}</p>}

        {isAdmin && (
          <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4 sm:p-6">
            <h2 className="text-lg font-bold text-[#0B1B3D]">Gestione (admin)</h2>
            <p className="text-sm text-slate-700">
              Crea un documento, poi importa i suoi PDF come bozze. Approvando una bozza diventa la versione in vigore e la precedente passa allo storico; gli utenti la vedono nelle sezioni in cui il documento è pubblicato.
              {drafts > 0 && <strong> Bozze da revisionare: {drafts}.</strong>}
            </p>
            <NewSourceForm onDone={done} />
          </section>
        )}
        {isAdmin && <DiscoveryPanel onDone={done} />}

        <section className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Cerca per titolo…" aria-label="Cerca per titolo" className="min-h-10 flex-1 rounded-lg border border-slate-300 px-3 text-sm" />
          <select value={bodyFilter} onChange={event => setBodyFilter(event.target.value)} aria-label="Ente" className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">Tutti gli enti</option>
            {Object.entries(BODIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select value={disciplineFilter} onChange={event => setDisciplineFilter(event.target.value)} aria-label="Disciplina" className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
            <option value="">Tutte le discipline</option>
            {Object.entries(DISCIPLINES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </section>

        {visible.length === 0 && (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
            {sources.length === 0 ? 'Non ci sono ancora documenti ufficiali.' : 'Nessun documento corrisponde ai filtri.'}
          </p>
        )}

        {visible.map(source => (
          <SourceCard key={source.id} source={source} isAdmin={isAdmin} publishedIn={publications.get(source.id) ?? []} onDone={done} onError={setError} />
        ))}
      </div>
    </main>
  );
}

function SourceCard({ source, isAdmin, publishedIn, onDone, onError }: {
  source: Source; isAdmin: boolean; publishedIn: string[]; onDone: (text: string) => Promise<void>; onError: (text: string) => void;
}) {
  const [showHistory, setShowHistory] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const current = source.versions.find(v => v.status === 'current');
  const previous = source.versions.filter(v => v.status === 'superseded');
  const review = source.versions.filter(v => v.status === 'draft');
  const rejected = source.versions.filter(v => v.status === 'rejected');
  const canDelete = isAdmin && !current && previous.length === 0;

  const remove = async () => {
    if (!window.confirm(`Eliminare "${source.title}" e le sue bozze?`)) return;
    try { await send('/api/sources', 'DELETE', { id: source.id }); await onDone('Documento eliminato.'); }
    catch (error) { onError(error instanceof Error ? error.message : 'Eliminazione non riuscita.'); }
  };

  return (
    <article className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{BODIES[source.body] ?? source.body} · {DISCIPLINES[source.discipline] ?? source.discipline}</p>
          <h2 className="text-lg font-bold text-[#0B1B3D]">{source.title}</h2>
          <p className={`mt-1 inline-block rounded px-2 py-0.5 text-xs font-semibold ${publishedIn.length ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
            {publishedIn.length ? `Pubblicato in: ${publishedIn.join(', ')}` : 'Solo in archivio: non visibile agli utenti'}
          </p>
        </div>
        {source.officialUrl && (
          <a href={source.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 underline">
            Pagina ufficiale <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}
      </div>

      {current
        ? <VersionRow version={current} />
        : <p className="text-sm text-slate-600">Nessuna versione in vigore{isAdmin && review.length > 0 ? ': approva una bozza.' : '.'}</p>}

      {previous.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowHistory(value => !value)} className={secondary} aria-expanded={showHistory}>
            <History className="h-4 w-4" aria-hidden="true" /> {showHistory ? 'Nascondi' : 'Mostra'} versioni precedenti ({previous.length})
          </button>
          {showHistory && <div className="mt-2 space-y-2">{previous.map(v => <VersionRow key={v.id} version={v} />)}</div>}
        </div>
      )}

      {isAdmin && (
        <div className="space-y-2 border-t border-slate-200 pt-3">
          {review.map(v => <DraftReview key={v.id} version={v} onDone={onDone} onError={onError} />)}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setShowImport(value => !value)} className={secondary} aria-expanded={showImport}>
              <FileText className="h-4 w-4" aria-hidden="true" /> {showImport ? 'Chiudi importazione' : 'Importa nuova versione'}
            </button>
            {canDelete && <button type="button" onClick={remove} className={`${secondary} text-red-700`}>Elimina documento</button>}
          </div>
          {showImport && <ImportForm source={source} onDone={async text => { setShowImport(false); await onDone(text); }} />}
          {rejected.length > 0 && <p className="text-xs text-slate-500">Bozze scartate: {rejected.map(v => v.versionLabel).join(', ')}.</p>}
        </div>
      )}
    </article>
  );
}

function VersionRow({ version }: { version: Version }) {
  const status = STATUS[version.status];
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-800">
          {version.versionLabel}
          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${status.className}`}>{status.label}</span>
        </p>
        <p className="text-xs text-slate-600">
          {version.effectiveDate ? `In vigore dal ${formatDate(version.effectiveDate)} · ` : ''}
          {version.pageCount === 1 ? '1 pagina' : `${version.pageCount} pagine`} · {formatSize(version.fileSize)}
        </p>
        {version.notes && <p className="mt-1 text-xs text-slate-600">{version.notes}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={`/api/sources/file?version=${version.id}`} target="_blank" rel="noopener" className={secondary}>Apri PDF</a>
        <a href={`/api/sources/file?version=${version.id}&download=1`} className={secondary}>Scarica</a>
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
      ? `Approvare "${version.versionLabel}"? Diventerà la versione in vigore, visibile a tutti.`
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
    <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
      <VersionRow version={version} />
      {version.emptyPages > 0 && (
        <p className="text-xs font-semibold text-amber-900">
          Attenzione: {version.emptyPages} pagine su {version.pageCount} non contengono testo (probabilmente scansioni). Si leggono nel PDF ma non saranno utilizzabili per ricerca e citazioni.
        </p>
      )}
      {preview && (
        <div className="space-y-2 rounded-lg bg-white p-3 text-xs text-slate-700">
          {preview.emptyPageNumbers.length > 0 && <p>Pagine senza testo: {preview.emptyPageNumbers.join(', ')}.</p>}
          {preview.sample.length === 0 && <p>Nessun testo estratto.</p>}
          {preview.sample.map(item => (
            <p key={item.page} className="whitespace-pre-wrap"><strong>Pagina {item.page}:</strong> {item.text}{item.text.length >= 600 ? '…' : ''}</p>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!preview && <button type="button" onClick={loadPreview} className={secondary}>Controlla il testo estratto</button>}
        <button type="button" disabled={busy} onClick={() => review('approve')} className={primary}>Approva e pubblica</button>
        <button type="button" disabled={busy} onClick={() => review('reject')} className={`${secondary} text-red-700`}>Scarta</button>
      </div>
    </div>
  );
}

function NewSourceForm({ onDone }: { onDone: (text: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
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
      setOpen(false);
      await onDone('Documento creato. Ora importa il suo PDF.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Creazione non riuscita.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) return <button type="button" onClick={() => setOpen(true)} className={primary}>Nuovo documento</button>;

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-2">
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
        <button type="button" onClick={() => setOpen(false)} className={secondary}>Annulla</button>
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

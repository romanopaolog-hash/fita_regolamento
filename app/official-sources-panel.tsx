'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, FileText, History, Trash2, X } from 'lucide-react';

// Documenti ufficiali (PDF con versioni) nella scheda "Documenti" di una sezione.
// I documenti importati restano nell'archivio degli admin (/fonti) finché un admin non li pubblica in una sezione.

type Version = { id: string; status: string; versionLabel: string; effectiveDate: string | null; pageCount: number };
export type OfficialSource = { id: string; title: string; body: string; discipline: string; officialUrl: string | null; versions: Version[] };

const BODIES: Record<string, string> = { WT: 'World Taekwondo', FITA: 'FITA', ETU: 'European Taekwondo Union', altro: 'Altro' };

// Un solo caricamento per visita, condiviso tra le sezioni.
let cache: Promise<OfficialSource[] | null> | null = null;
function loadSources() {
  cache ??= fetch('/api/sources', { cache: 'no-store', credentials: 'same-origin' })
    .then(response => response.ok ? response.json() : null)
    .then((result: { sources?: OfficialSource[] } | null) => result?.sources ?? null)
    .catch(() => null);
  return cache;
}

/** Documenti ufficiali leggibili da chi guarda: gli admin ricevono l'archivio completo, gli utenti solo quelli pubblicati. */
export function useOfficialSources() {
  const [sources, setSources] = useState<OfficialSource[] | null>(null);
  useEffect(() => {
    let active = true;
    void loadSources().then(result => { if (active) setSources(result); });
    return () => { active = false; };
  }, []);
  return sources;
}

const formatDate = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });

export const currentVersion = (source: OfficialSource) => source.versions.find(v => v.status === 'current');

/** Scheda di un documento ufficiale, con lo stesso aspetto dei file caricati nella sezione. */
export function OfficialDocumentCard({ source, onRemove }: { source: OfficialSource; onRemove?: () => void }) {
  const [showHistory, setShowHistory] = useState(false);
  const current = currentVersion(source);
  const previous = source.versions.filter(v => v.status === 'superseded');
  return (
    <div className="flex flex-wrap items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex min-w-0 flex-1 basis-full items-start gap-2.5 sm:basis-auto">
        <div className="shrink-0 rounded-lg bg-[#0B1B3D] p-2.5 text-xs font-black text-white">{source.body}</div>
        <div className="min-w-0">
          <h4 className="[overflow-wrap:anywhere] text-sm font-bold text-[#0B1B3D]">{source.title}</h4>
          <p className="text-xs text-slate-600">
            Regolamento ufficiale · {BODIES[source.body] ?? source.body}
            {current ? ` · ${current.versionLabel}` : ''}
            {current?.effectiveDate ? ` · in vigore dal ${formatDate(current.effectiveDate)}` : ''}
          </p>
        </div>
      </div>
      {current ? (
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <a href={`/api/sources/file?version=${current.id}`} target="_blank" rel="noopener" className="flex min-h-11 items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-slate-700">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" /> Apri
          </a>
          {source.officialUrl && (
            <a href={source.officialUrl} target="_blank" rel="noopener noreferrer" aria-label="Pagina ufficiale dell’ente" title="Pagina ufficiale dell’ente" className="flex min-h-11 items-center rounded-lg px-2 text-slate-500 hover:bg-slate-100">
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          )}
          {previous.length > 0 && (
            <button type="button" onClick={() => setShowHistory(value => !value)} aria-expanded={showHistory} aria-label={`Versioni precedenti (${previous.length})`} title="Versioni precedenti" className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-slate-500 hover:bg-slate-100">
              <History className="h-4 w-4" aria-hidden="true" /> {previous.length}
            </button>
          )}
          {onRemove && (
            <button type="button" onClick={onRemove} aria-label={`Togli ${source.title} dalla sezione`} title="Togli dalla sezione (resta nell’archivio)" className="rounded-lg p-1.5 text-red-600 hover:bg-red-50">
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ) : (
        <p className="text-xs text-amber-800">Nessuna versione in vigore: approvala nell’archivio.</p>
      )}
      {showHistory && (
        <ul className="basis-full space-y-1 border-t border-slate-100 pt-2 text-xs">
          {previous.map(version => (
            <li key={version.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-700">{version.versionLabel}{version.effectiveDate ? ` (dal ${formatDate(version.effectiveDate)})` : ''}</span>
              <a href={`/api/sources/file?version=${version.id}`} target="_blank" rel="noopener" className="font-semibold text-blue-700 underline">Apri</a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Finestra per gli admin: sceglie dall'archivio un documento approvato da pubblicare nella sezione. */
export function ArchivePicker({ sources, excluded, onPick, onClose }: {
  sources: OfficialSource[] | null; excluded: Set<string>; onPick: (source: OfficialSource) => void; onClose: () => void;
}) {
  const available = (sources ?? []).filter(source => currentVersion(source) && !excluded.has(source.id));
  const drafts = (sources ?? []).filter(source => !currentVersion(source) && source.versions.some(v => v.status === 'draft')).length;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="archive-picker-title" className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl" onClick={event => event.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 id="archive-picker-title" className="text-base font-bold text-[#0B1B3D]">Aggiungi dall’archivio ufficiale</h3>
            <p className="text-xs text-slate-600">Solo documenti approvati. Una volta aggiunto, il documento è visibile agli utenti di questa sezione e l’assistente AI può usarlo.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Chiudi" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        {sources === null && <p className="text-sm text-slate-600">Caricamento archivio…</p>}
        {sources !== null && available.length === 0 && (
          <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
            Nessun documento approvato da aggiungere{drafts > 0 ? ` (${drafts} in bozza da revisionare)` : ''}.
          </p>
        )}
        <ul className="space-y-2">
          {available.map(source => (
            <li key={source.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
              <div className="min-w-0">
                <p className="[overflow-wrap:anywhere] text-sm font-bold text-[#0B1B3D]">{source.title}</p>
                <p className="text-xs text-slate-600">{BODIES[source.body] ?? source.body} · {currentVersion(source)?.versionLabel}</p>
              </div>
              <button type="button" onClick={() => onPick(source)} className="shrink-0 rounded-lg bg-[#0B1B3D] px-3 py-2 text-xs font-bold text-white">Aggiungi</button>
            </li>
          ))}
        </ul>
        <a href="/fonti" className="mt-4 inline-block text-xs font-semibold text-blue-700 underline">Apri l’archivio documenti ufficiali</a>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, FileText, History, Settings } from 'lucide-react';

// Regolamenti ufficiali (PDF con versioni) dentro la scheda "Documenti" di ogni sezione.

type Version = { id: string; status: string; versionLabel: string; effectiveDate: string | null; pageCount: number };
type Source = { id: string; title: string; body: string; discipline: string; officialUrl: string | null; versions: Version[] };

/** Discipline mostrate in ogni sezione del portale; i documenti "generale" compaiono ovunque. */
const SECTION_DISCIPLINES: Record<string, string[]> = {
  kyorugi: ['kyorugi', 'para'],
  'video-replay': ['kyorugi'],
  poomsae: ['poomsae', 'para'],
  freestyle: ['freestyle'],
};
const BODIES: Record<string, string> = { WT: 'World Taekwondo', FITA: 'FITA', ETU: 'European Taekwondo Union', altro: 'Altro' };

// Un solo caricamento per visita, condiviso tra le sezioni.
let cache: Promise<Source[] | null> | null = null;
function loadSources() {
  cache ??= fetch('/api/sources', { cache: 'no-store', credentials: 'same-origin' })
    .then(response => response.ok ? response.json() : null)
    .then((result: { sources?: Source[] } | null) => result?.sources ?? null)
    .catch(() => null);
  return cache;
}

const formatDate = (value: string) =>
  new Date(`${value}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });

export default function OfficialSourcesPanel({ sectionId, isAdmin }: { sectionId: string; isAdmin: boolean }) {
  const [sources, setSources] = useState<Source[] | null>(null);

  useEffect(() => {
    let active = true;
    void loadSources().then(result => { if (active) setSources(result); });
    return () => { active = false; };
  }, []);

  if (!sources) return null;
  const disciplines = SECTION_DISCIPLINES[sectionId] ?? [];
  const published = sources.filter(source => source.versions.some(v => v.status === 'current'));
  const specific = published.filter(source => disciplines.includes(source.discipline));
  const general = published.filter(source => source.discipline === 'generale');
  if (!specific.length && !general.length && !isAdmin) return null;

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-bold uppercase text-[#0B1B3D]">Regolamenti ufficiali</h4>
        {isAdmin && (
          <a href="/fonti" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100">
            <Settings className="h-3.5 w-3.5" aria-hidden="true" /> Gestisci
          </a>
        )}
      </div>
      {!specific.length && !general.length && (
        <p className="text-xs text-slate-500">Nessun regolamento ufficiale per questa sezione. Caricali da “Gestisci”.</p>
      )}
      {specific.length > 0 && <SourceList sources={specific} />}
      {general.length > 0 && (
        <>
          <h5 className="pt-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">Regolamenti generali</h5>
          <SourceList sources={general} />
        </>
      )}
      <p className="text-[11px] text-slate-500">Testi ufficiali in PDF. In caso di dubbio fa fede la versione pubblicata dall’ente.</p>
    </div>
  );
}

function SourceList({ sources }: { sources: Source[] }) {
  return (
    <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
      {sources.map(source => <SourceItem key={source.id} source={source} />)}
    </ul>
  );
}

function SourceItem({ source }: { source: Source }) {
  const [showHistory, setShowHistory] = useState(false);
  const current = source.versions.find(v => v.status === 'current')!;
  const previous = source.versions.filter(v => v.status === 'superseded');
  return (
    <li className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex items-start gap-2.5">
        <div className="shrink-0 rounded-lg bg-[#0B1B3D] p-2 text-[10px] font-black text-white">{source.body}</div>
        <div className="min-w-0">
          <p className="[overflow-wrap:anywhere] text-sm font-bold text-[#0B1B3D]">{source.title}</p>
          <p className="text-xs text-slate-600">
            {BODIES[source.body] ?? source.body} · {current.versionLabel}
            {current.effectiveDate ? ` · in vigore dal ${formatDate(current.effectiveDate)}` : ''}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs font-bold">
        <a href={`/api/sources/file?version=${current.id}`} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[#0B1B3D] px-3 text-white">
          <FileText className="h-3.5 w-3.5" aria-hidden="true" /> Apri PDF
        </a>
        <a href={`/api/sources/file?version=${current.id}&download=1`} className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 px-3 text-slate-700">Scarica</a>
        {source.officialUrl && (
          <a href={source.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-slate-700">
            Sito ufficiale <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
        {previous.length > 0 && (
          <button type="button" onClick={() => setShowHistory(value => !value)} aria-expanded={showHistory} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-slate-700">
            <History className="h-3.5 w-3.5" aria-hidden="true" /> Versioni precedenti ({previous.length})
          </button>
        )}
      </div>
      {showHistory && (
        <ul className="space-y-1 border-t border-slate-100 pt-2 text-xs">
          {previous.map(version => (
            <li key={version.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-700">{version.versionLabel}{version.effectiveDate ? ` (dal ${formatDate(version.effectiveDate)})` : ''}</span>
              <a href={`/api/sources/file?version=${version.id}`} target="_blank" rel="noopener" className="font-semibold text-blue-700 underline">Apri</a>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

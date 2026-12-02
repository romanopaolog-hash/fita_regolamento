'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, CircleAlert, Clock, Loader2, MinusCircle } from 'lucide-react';

// Avanzamento della coda di importazione: si aggiorna da solo mentre il server lavora.

type Item = {
  id: string; status: 'waiting' | 'working' | 'imported' | 'skipped' | 'error'; message: string;
  addedAt: string; finishedAt: string | null; candidate: { title: string; site: string; category: string };
};

const ICON = {
  waiting: <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />,
  working: <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0B1B3D]" aria-hidden="true" />,
  imported: <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />,
  skipped: <MinusCircle className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />,
  error: <CircleAlert className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />,
};
const LABEL = { waiting: 'In attesa', working: 'In lavorazione', imported: 'Bozza pronta', skipped: 'Saltato', error: 'Errore' };

export default function ImportQueuePanel({ refreshKey, onImported }: { refreshKey: number; onImported: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const importedCount = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const poll = async () => {
      const response = await fetch('/api/sources/queue', { cache: 'no-store', credentials: 'same-origin' }).catch(() => null);
      const result = await response?.json().catch(() => null) as { items?: Item[] } | null;
      if (!active) return;
      const list = result?.items ?? [];
      setItems(list);
      // Quando arriva una nuova bozza, l'elenco dell'archivio si aggiorna.
      const imported = list.filter(item => item.status === 'imported').length;
      if (importedCount.current !== null && imported > importedCount.current) onImported();
      importedCount.current = imported;
      if (list.some(item => item.status === 'waiting' || item.status === 'working')) timer = window.setTimeout(poll, 4000);
    };
    void poll();
    return () => { active = false; window.clearTimeout(timer); };
  }, [refreshKey, onImported]);

  const clear = async (what: 'finished' | 'waiting') => {
    if (what === 'waiting' && !window.confirm('Annullare i documenti ancora in attesa?')) return;
    const response = await fetch('/api/sources/queue', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'clear', what }),
    }).catch(() => null);
    const result = await response?.json().catch(() => null) as { items?: Item[] } | null;
    if (result?.items) setItems(result.items);
  };

  if (!items.length) return null;
  const pending = items.filter(item => item.status === 'waiting' || item.status === 'working');
  const finished = items.filter(item => item.status !== 'waiting' && item.status !== 'working');
  const count = (status: Item['status']) => items.filter(item => item.status === status).length;
  const working = items.find(item => item.status === 'working');
  const total = items.length;
  const doneShare = total ? (finished.length / total) * 100 : 0;

  return (
    <section aria-label="Importazione documenti" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 sm:px-5">
        {pending.length ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#0B1B3D]" aria-hidden="true" /> : <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-[#0B1B3D]">
            {pending.length ? `Importazione in corso: ${finished.length} di ${total}` : `Importazione completata: ${count('imported') === 1 ? '1 bozza pronta' : `${count('imported')} bozze pronte`}`}
          </span>
          <span className="block truncate text-xs text-slate-500">
            {working ? `Sto leggendo “${working.candidate.title}”` : pending.length ? 'In attesa del server…' : `${count('skipped')} saltati${count('error') ? ` · ${count('error')} errori` : ''} · le bozze sono in “Da revisionare”`}
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {pending.length > 0 && (
        <div className="h-1 bg-slate-100" aria-hidden="true">
          <div className="h-full bg-[#0B1B3D] transition-[width] duration-500" style={{ width: `${doneShare}%` }} />
        </div>
      )}
      {open && (
        <div className="border-t border-slate-200">
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
            {[...pending, ...finished.slice().reverse()].map(item => (
              <li key={item.id} className="flex items-start gap-2.5 px-4 py-2 sm:px-5">
                <span className="mt-0.5 shrink-0">{ICON[item.status]}</span>
                <div className="min-w-0 flex-1">
                  <p className="[overflow-wrap:anywhere] text-sm text-slate-800">{item.candidate.title}</p>
                  <p className="text-xs text-slate-500">{LABEL[item.status]}{item.message ? ` · ${item.message}` : ''}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-4 py-2 sm:px-5">
            {count('waiting') > 0 && <button type="button" onClick={() => clear('waiting')} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50">Annulla quelli in attesa</button>}
            {finished.length > 0 && <button type="button" onClick={() => clear('finished')} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100">Pulisci il riepilogo</button>}
          </div>
        </div>
      )}
    </section>
  );
}

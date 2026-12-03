'use client';

import { useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';

// Avviso discreto quando il sito è stato aggiornato mentre la pagina (o l'app installata) era aperta.
// L'app installata carica sempre la versione attuale all'apertura: basta ricaricare, non reinstallare.
// Controlla quando l'app torna in primo piano e ogni 15 minuti; l'avviso non blocca nulla e si può chiudere.

const CHECK_EVERY_MS = 15 * 60_000;

async function currentVersion(): Promise<string | null> {
  const response = await fetch('/api/version', { cache: 'no-store' }).catch(() => null);
  const result = await response?.json().catch(() => null) as { version?: string } | null;
  return typeof result?.version === 'string' ? result.version : null;
}

export default function UpdateNotice() {
  const loaded = useRef<string | null>(null);
  const [available, setAvailable] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      const version = await currentVersion();
      if (!active || !version) return;
      if (loaded.current === null) { loaded.current = version; return; }
      if (version !== loaded.current) setAvailable(version);
    };
    void check();
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    return () => { active = false; document.removeEventListener('visibilitychange', onVisible); window.clearInterval(timer); };
  }, []);

  if (!available || dismissed === available) return null;

  return (
    <div role="status" className="toast-in fixed top-3 left-1/2 z-[75] flex w-[calc(100%-1.5rem)] max-w-sm -translate-x-1/2 items-center gap-2 rounded-xl border border-slate-200 bg-white py-2 pr-1.5 pl-3 text-sm text-slate-700 shadow-lg">
      <RefreshCw className="h-4 w-4 shrink-0 text-[#0B1B3D]" aria-hidden="true" />
      <span className="min-w-0 flex-1">Il portale è stato aggiornato.</span>
      <button type="button" onClick={() => window.location.reload()} className="shrink-0 rounded-lg bg-[#0B1B3D] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#13285a]">Aggiorna</button>
      <button type="button" onClick={() => setDismissed(available)} aria-label="Più tardi" title="Più tardi" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600">
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

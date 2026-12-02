'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { useUser } from '../lib/portal-auth';
import { LEGAL_VERSION, MINIMUM_AGE } from '../lib/legal';

// Quando informativa privacy o termini cambiano (nuova LEGAL_VERSION), chi era già registrato
// deve leggerli e accettarli di nuovo prima di continuare: si registrano versione e momento.
export default function LegalUpdateNotice() {
  const { isLoaded, user } = useUser();
  const pathname = usePathname();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Le pagine dei testi e del profilo restano leggibili; chi completa la registrazione accetta lì.
  const exempt = ['/privacy', '/termini', '/profilo', '/completa-profilo', '/sign-in', '/sign-up'].some(path => pathname?.startsWith(path));
  if (exempt || !isLoaded || !user || user.unsafeMetadata.legalAcceptedVersion === LEGAL_VERSION) return null;

  const accept = async () => {
    setBusy(true);
    setError('');
    const response = await fetch('/api/me', {
      method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acceptLegal: LEGAL_VERSION }),
    }).catch(() => null);
    if (response?.ok) { window.location.reload(); return; }
    setError('Salvataggio non riuscito. Riprova.');
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="legal-update-title" className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#0B1B3D] text-white"><ShieldCheck className="h-5 w-5" aria-hidden="true" /></span>
          <div>
            <h2 id="legal-update-title" className="text-lg font-bold text-[#0B1B3D]">Abbiamo aggiornato informativa e termini</h2>
            <p className="mt-1 text-sm text-slate-600">
              Per continuare a usare il portale leggi le nuove versioni: descrivono anche l’assistente AI, i documenti ufficiali e i tempi di conservazione dei dati.
            </p>
          </div>
        </div>
        <label className="mt-4 flex items-start gap-2.5 text-sm text-slate-700">
          <input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Ho letto l’<Link className="font-semibold text-blue-700 underline" href="/privacy" target="_blank">informativa privacy</Link>, accetto i{' '}
            <Link className="font-semibold text-blue-700 underline" href="/termini" target="_blank">termini d’uso</Link> e confermo di avere almeno {MINIMUM_AGE} anni.
          </span>
        </label>
        {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <a href="/profilo" className="text-sm font-semibold text-slate-600 underline underline-offset-2">Non accetto: gestisci o elimina l’account</a>
          <button type="button" disabled={!checked || busy} onClick={accept} className="inline-flex min-h-10 items-center rounded-lg bg-[#0B1B3D] px-4 text-sm font-bold text-white hover:bg-[#13285a] disabled:opacity-40">
            {busy ? 'Salvataggio…' : 'Accetto e continuo'}
          </button>
        </div>
      </section>
    </div>
  );
}

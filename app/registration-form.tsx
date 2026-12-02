'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { getAccountRegion, REGIONS } from '../lib/account-preferences';
import { MINIMUM_AGE } from '../lib/legal';
import { GoogleButton } from '../lib/portal-auth';

// Mantenuto per compatibilità con i componenti che lo passano ancora a SignIn.
export const authAppearance = {};

const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm';

/** Registrazione con email, oppure (google) completamento del profilo dopo il primo accesso con Google. */
export function RegistrationForm({ embedded = false, google = false }: { embedded?: boolean; google?: boolean }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [suggested, setSuggested] = useState<{ email: string; firstName: string; lastName: string } | null>(null);

  useEffect(() => {
    if (!google) return;
    void fetch('/api/auth/complete-profile', { cache: 'no-store', credentials: 'same-origin' })
      .then(r => r.ok ? r.json() : null)
      .then((data: { email: string; firstName: string; lastName: string; complete: boolean } | null) => {
        if (!data) { window.location.assign('/sign-in'); return; }
        if (data.complete) { window.location.assign('/'); return; }
        setSuggested(data);
      })
      .catch(() => setError('Connessione non riuscita.'));
  }, [google]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!google && data.get('password') !== data.get('confirm')) { setError('Le due password non coincidono.'); return; }
    setBusy(true);
    setError('');
    const response = await fetch(google ? '/api/auth/complete-profile' : '/api/auth/sign-up', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstName: data.get('firstName'),
        lastName: data.get('lastName'),
        email: data.get('email'),
        password: data.get('password'),
        region: getAccountRegion(data.get('region')),
        notificationsEnabled: data.get('notifications') === 'yes',
        legal: data.get('legal') === 'yes',
      }),
    }).catch(() => null);
    if (!response?.ok) {
      const body = await response?.json().catch(() => null) as { error?: string } | null;
      setError(body?.error || 'Registrazione non riuscita. Riprova.');
      setBusy(false);
      return;
    }
    // Nuovo account collegato e in attesa di approvazione: il portale mostra lo stato.
    window.location.assign('/');
  };

  if (google && !suggested) {
    return <p className="text-sm text-slate-600">{error || 'Caricamento…'}</p>;
  }

  return (
    <form onSubmit={submit} className="mx-auto w-full max-w-sm space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-left shadow-sm">
      <h2 className="text-xl font-semibold text-[#0B1B3D]">{google ? 'Completa il profilo' : 'Crea un account'}</h2>
      {google
        ? <p className="text-xs text-slate-600">Accesso con Google come <strong>{suggested?.email}</strong>. Mancano solo questi dati.</p>
        : <><GoogleButton label="Registrati con Google" /><p className="text-center text-xs text-slate-500">oppure con email e password</p></>}
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm font-semibold text-slate-800">Nome
          <input name="firstName" required maxLength={60} autoComplete="given-name" defaultValue={suggested?.firstName} className={inputClass} />
        </label>
        <label className="block text-sm font-semibold text-slate-800">Cognome
          <input name="lastName" required maxLength={60} autoComplete="family-name" defaultValue={suggested?.lastName} className={inputClass} />
        </label>
      </div>
      {!google && <>
      <label className="block text-sm font-semibold text-slate-800">Email
        <input name="email" type="email" required autoComplete="email" className={inputClass} />
      </label>
      <label className="block text-sm font-semibold text-slate-800">Password (almeno 10 caratteri)
        <input name="password" type="password" required minLength={10} autoComplete="new-password" className={inputClass} />
      </label>
      <label className="block text-sm font-semibold text-slate-800">Ripeti la password
        <input name="confirm" type="password" required minLength={10} autoComplete="new-password" className={inputClass} />
      </label>
      </>}
      <label className="block text-sm font-semibold text-slate-800">
        Regione di appartenenza
        <select required name="region" defaultValue="" className={inputClass}>
          <option value="" disabled>Seleziona la tua regione</option>
          {REGIONS.map(region => <option key={region} value={region}>{region}</option>)}
        </select>
      </label>
      <fieldset className="space-y-1">
        <legend className="text-sm font-semibold text-slate-800">Vuoi ricevere le notifiche del portale?</legend>
        <p className="text-xs text-slate-600">Puoi cambiare scelta dal profilo. Per gli avvisi sul dispositivo serve anche il permesso del browser.</p>
        <div className="flex gap-2">
          <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold has-[:checked]:border-blue-600 has-[:checked]:bg-blue-50"><input type="radio" name="notifications" value="yes" required /> Sì</label>
          <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold has-[:checked]:border-blue-600 has-[:checked]:bg-blue-50"><input type="radio" name="notifications" value="no" required /> No</label>
        </div>
      </fieldset>
      <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
        <input type="checkbox" name="legal" value="yes" required className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Ho letto l’<Link className="font-semibold text-blue-700 underline" href="/privacy" target="_blank">informativa privacy</Link>, accetto i{' '}
          <Link className="font-semibold text-blue-700 underline" href="/termini" target="_blank">termini d’uso</Link> e dichiaro di avere almeno {MINIMUM_AGE} anni.
        </span>
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="min-h-11 w-full rounded-lg bg-[#0B1B3D] px-4 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Salvataggio…' : google ? 'Salva e continua' : 'Crea account'}</button>
      {!embedded && !google && <p className="text-center text-xs text-slate-600">Hai già un account? <Link className="font-semibold text-blue-700 underline" href="/sign-in">Accedi</Link></p>}
    </form>
  );
}

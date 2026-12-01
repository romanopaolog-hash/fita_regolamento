'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';

// Stato dell'account nel browser. Espone useUser / useClerk / SignIn / UserProfile con la
// stessa forma usata prima con Clerk, così le pagine esistenti cambiano solo l'import.

type Metadata = {
  publicMetadata: { role?: 'user' | 'admin'; approvalStatus?: 'pending' | 'approved' | 'rejected' };
  unsafeMetadata: { region?: string; notificationsEnabled?: boolean };
};
type AccountData = Metadata & {
  id: string;
  firstName: string;
  lastName: string;
  banned: boolean;
  createdAt: number;
  emailAddresses: Array<{ id: string; emailAddress: string }>;
};
export type PortalUser = AccountData & {
  primaryEmailAddress: { emailAddress: string } | null;
  reload: () => Promise<PortalUser>;
  update: (changes: { unsafeMetadata?: Metadata['unsafeMetadata'] }) => Promise<PortalUser | null>;
};

type AuthState = { isLoaded: boolean; user: PortalUser | null; refresh: () => Promise<AccountData | null> };
const AuthContext = createContext<AuthState>({ isLoaded: false, user: null, refresh: async () => null });

async function readError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null) as { error?: string } | null;
  return body?.error || fallback;
}

export function PortalAuthProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AccountData | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const response = await fetch('/api/me', { cache: 'no-store', credentials: 'same-origin' }).catch(() => null);
    // Collegato con Google ma senza profilo: si completa prima di usare il portale.
    if (response?.status === 409 && window.location.pathname !== '/completa-profilo') {
      window.location.assign('/completa-profilo');
    }
    const next = response?.ok ? (await response.json()).user as AccountData : null;
    setData(next);
    setIsLoaded(true);
    return next;
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const user = useMemo<PortalUser | null>(() => {
    if (!data) return null;
    const self: PortalUser = {
      ...data,
      primaryEmailAddress: data.emailAddresses[0] ?? null,
      reload: async () => {
        const next = await refresh();
        if (!next) throw new Error('Sessione scaduta.');
        return { ...self, ...next, primaryEmailAddress: next.emailAddresses[0] ?? null };
      },
      update: async changes => {
        const response = await fetch('/api/me', {
          method: 'PATCH', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(changes.unsafeMetadata ?? {}),
        });
        if (!response.ok) throw new Error(await readError(response, 'Impossibile salvare.'));
        const next = await refresh();
        return next ? { ...self, ...next, primaryEmailAddress: next.emailAddresses[0] ?? null } : null;
      },
    };
    return self;
  }, [data, refresh]);

  return <AuthContext.Provider value={{ isLoaded, user, refresh }}>{children}</AuthContext.Provider>;
}

export function useUser() {
  const { isLoaded, user } = useContext(AuthContext);
  return { isLoaded, user };
}

export function useClerk() {
  const { refresh } = useContext(AuthContext);
  return {
    signOut: async () => {
      await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'same-origin' });
      await refresh();
    },
  };
}

const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm';
const buttonClass = 'min-h-11 w-full rounded-lg bg-[#0B1B3D] px-4 text-sm font-bold text-white disabled:opacity-60';

/** Pulsante "Accedi con Google": il flusso parte dal server (app/auth/google). */
export function GoogleButton({ label = 'Accedi con Google' }: { label?: string }) {
  return (
    <a href="/auth/google" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-50">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
      {label}
    </a>
  );
}

/** Modulo di accesso. Le props sono accettate per compatibilità con il vecchio componente Clerk. */
export function SignIn(props: { signUpUrl?: string; routing?: string; appearance?: unknown }) {
  const { refresh } = useContext(AuthContext);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Ritorno da un accesso con Google fallito (?errore=google); sul server non c'è URL da leggere.
  const googleFailed = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get('errore') === 'google',
    () => false,
  );

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    const response = await fetch('/api/auth/sign-in', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
    }).catch(() => null);
    if (!response?.ok) {
      setError(response ? await readError(response, 'Accesso non riuscito.') : 'Connessione non riuscita.');
      setBusy(false);
      return;
    }
    await refresh();
    setBusy(false);
    // Dalla pagina dedicata si torna al portale; dentro il portale la vista si aggiorna da sola.
    if (window.location.pathname.startsWith('/sign-in')) window.location.assign('/');
  };

  return (
    <form onSubmit={submit} className="mx-auto w-full max-w-sm space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-left shadow-sm">
      <h2 className="text-xl font-bold text-[#0B1B3D]">Accedi</h2>
      <GoogleButton />
      <p className="text-center text-xs text-slate-500">oppure con email e password</p>
      <label className="block text-sm font-semibold text-slate-800">Email
        <input name="email" type="email" required autoComplete="email" className={inputClass} />
      </label>
      <label className="block text-sm font-semibold text-slate-800">Password
        <input name="password" type="password" required autoComplete="current-password" className={inputClass} />
      </label>
      {(error || googleFailed) && <p role="alert" className="text-sm font-semibold text-red-700">{error || 'Accesso con Google non riuscito. Riprova.'}</p>}
      <button type="submit" disabled={busy} className={buttonClass}>{busy ? 'Accesso…' : 'Accedi'}</button>
      <p className="text-xs text-slate-600">Password dimenticata? Chiedi a un amministratore una password temporanea.</p>
      <p className="text-center text-xs text-slate-600">Non hai un account? <Link className="font-semibold text-blue-700 underline" href={props.signUpUrl || '/sign-up'}>Registrati</Link></p>
    </form>
  );
}

/** Sicurezza dell'account: cambio password ed eliminazione. */
export function UserProfile(props: { appearance?: unknown }) {
  void props;
  const { user } = useUser();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (form.get('password') !== form.get('confirm')) { setMessage('Le due password non coincidono.'); return; }
    setBusy(true);
    const response = await fetch('/api/me', {
      method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: form.get('password') }),
    });
    setMessage(response.ok ? 'Password aggiornata.' : await readError(response, 'Impossibile cambiare la password.'));
    if (response.ok) formElement.reset();
    setBusy(false);
  };

  const deleteAccount = async () => {
    if (!window.confirm('Eliminare definitivamente il tuo account e i dati collegati? L’operazione non può essere annullata.')) return;
    setBusy(true);
    const response = await fetch('/api/me', { method: 'DELETE', credentials: 'same-origin' });
    if (response.ok) { window.location.assign('/'); return; }
    setMessage(await readError(response, 'Impossibile eliminare l’account.'));
    setBusy(false);
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-700">Email: <strong>{user?.primaryEmailAddress?.emailAddress}</strong></p>
      <form onSubmit={changePassword} className="max-w-sm space-y-3">
        <h3 className="font-bold text-[#0B1B3D]">Cambia password</h3>
        <label className="block text-sm font-semibold text-slate-800">Nuova password (almeno 10 caratteri)
          <input name="password" type="password" minLength={10} required autoComplete="new-password" className={inputClass} />
        </label>
        <label className="block text-sm font-semibold text-slate-800">Ripeti la nuova password
          <input name="confirm" type="password" minLength={10} required autoComplete="new-password" className={inputClass} />
        </label>
        <button type="submit" disabled={busy} className={buttonClass}>Salva password</button>
      </form>
      {message && <p role="status" className="text-sm font-semibold text-slate-800">{message}</p>}
      <div className="border-t border-slate-200 pt-4">
        <h3 className="font-bold text-red-700">Elimina account</h3>
        <p className="mb-2 text-sm text-slate-600">Cancella l’account, le iscrizioni alle notifiche e le segnalazioni inviate.</p>
        <button type="button" onClick={() => void deleteAccount()} disabled={busy} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-60">Elimina il mio account</button>
      </div>
    </div>
  );
}

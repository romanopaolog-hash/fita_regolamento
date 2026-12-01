import 'server-only';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { supabaseAdmin } from './supabase-admin';

// Accesso con Supabase Auth. Le API espongono gli utenti nella stessa forma usata
// prima con Clerk (publicMetadata / unsafeMetadata), così il resto del codice non cambia.

export type AccountRole = 'user' | 'admin';
export type AccountApproval = 'pending' | 'approved' | 'rejected';

export type AccountUser = {
  id: string;
  firstName: string;
  lastName: string;
  username: null;
  banned: boolean;
  createdAt: number;
  primaryEmailAddressId: 'primary';
  emailAddresses: Array<{ id: 'primary'; emailAddress: string; verification: { status: 'unverified' } }>;
  publicMetadata: { role?: AccountRole; approvalStatus?: AccountApproval };
  unsafeMetadata: { region?: string; notificationsEnabled?: boolean; legalAcceptedVersion?: string; legalAcceptedAt?: string };
};

type ProfileRow = {
  id: string; email: string; first_name: string; last_name: string; region: string | null;
  role: AccountRole; approval_status: AccountApproval; notifications_enabled: boolean;
  legal_version: string | null; legal_accepted_at: string | null; banned: boolean; created_at: string;
};

export function toAccountUser(row: ProfileRow): AccountUser {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    username: null,
    banned: row.banned,
    createdAt: Date.parse(row.created_at),
    primaryEmailAddressId: 'primary',
    emailAddresses: [{ id: 'primary', emailAddress: row.email, verification: { status: 'unverified' } }],
    publicMetadata: { role: row.role, approvalStatus: row.approval_status },
    unsafeMetadata: {
      region: row.region ?? undefined,
      notificationsEnabled: row.notifications_enabled,
      legalAcceptedVersion: row.legal_version ?? undefined,
      legalAcceptedAt: row.legal_accepted_at ?? undefined,
    },
  };
}

/** Client Supabase legato ai cookie di sessione della richiesta corrente. */
export async function supabaseSession() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY non sono configurate.');
  const store = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: list => {
        // Nei Server Component i cookie sono in sola lettura: il rinnovo avviene in proxy.ts.
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch {}
      },
    },
  });
}

/** Equivalente di auth() di Clerk: restituisce l'id dell'utente collegato, o null. */
export async function auth(): Promise<{ userId: string | null }> {
  const { data } = await (await supabaseSession()).auth.getUser();
  return { userId: data.user?.id ?? null };
}

async function getUser(userId: string): Promise<AccountUser> {
  const { data, error } = await supabaseAdmin().from('profiles').select('*').eq('id', userId).single();
  if (error) throw error;
  return toAccountUser(data as ProfileRow);
}

async function getUserList({ limit = 100, offset = 0 }: { limit?: number; offset?: number }) {
  const { data, error } = await supabaseAdmin().from('profiles').select('*')
    .order('created_at', { ascending: true }).range(offset, offset + limit - 1);
  if (error) throw error;
  return { data: (data as ProfileRow[]).map(toAccountUser) };
}

async function updateUserMetadata(userId: string, update: {
  publicMetadata?: AccountUser['publicMetadata'];
  unsafeMetadata?: AccountUser['unsafeMetadata'];
}) {
  const row: Partial<ProfileRow> = {};
  const pub = update.publicMetadata;
  const own = update.unsafeMetadata;
  if (pub?.role) row.role = pub.role;
  if (pub?.approvalStatus) row.approval_status = pub.approvalStatus;
  if (own && 'region' in own) row.region = own.region ?? null;
  if (own && typeof own.notificationsEnabled === 'boolean') row.notifications_enabled = own.notificationsEnabled;
  const { error } = await supabaseAdmin().from('profiles').update(row).eq('id', userId);
  if (error) throw error;
  return getUser(userId);
}

async function banUser(userId: string) {
  const db = supabaseAdmin();
  const { error } = await db.from('profiles').update({ banned: true }).eq('id', userId);
  if (error) throw error;
  // Blocca anche l'accesso a livello di Supabase Auth (circa 100 anni).
  await db.auth.admin.updateUserById(userId, { ban_duration: '876000h' });
}

async function deleteUser(userId: string) {
  const { error } = await supabaseAdmin().auth.admin.deleteUser(userId);
  if (error) throw error; // il profilo viene eliminato in cascata
}

/** Gestione account lato server: stessa interfaccia usata prima con clerkClient(). */
export async function accountsClient() {
  return { users: { getUser, getUserList, updateUserMetadata, banUser, deleteUser } };
}

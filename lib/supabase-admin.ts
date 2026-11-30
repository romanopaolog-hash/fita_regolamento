import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Client Supabase con chiave service_role: solo lato server, mai nel browser.
// Le tabelle hanno RLS senza policy, quindi questo è l'unico accesso possibile ai dati.
let client: SupabaseClient | null = null;

export function supabaseAdmin(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY non sono configurate.');
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export const STORAGE_BUCKET = 'portal';

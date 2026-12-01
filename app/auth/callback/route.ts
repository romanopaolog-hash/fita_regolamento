import { NextResponse } from 'next/server';
import { supabaseSession } from '../../../lib/auth-server';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { siteOrigin } from '../../../lib/site-origin';

// Ritorno da Google: scambia il codice con la sessione. Al primo accesso manca il profilo,
// quindi si chiedono regione e consenso privacy come nella registrazione con email.
export async function GET(request: Request) {
  const origin = siteOrigin(request);
  const code = new URL(request.url).searchParams.get('code');
  if (!code) return NextResponse.redirect(`${origin}/sign-in?errore=google`);
  try {
    const { data, error } = await (await supabaseSession()).auth.exchangeCodeForSession(code);
    if (error || !data.user) throw error ?? new Error('Utente mancante.');
    const { data: profile } = await supabaseAdmin().from('profiles').select('id').eq('id', data.user.id).maybeSingle();
    return NextResponse.redirect(profile ? `${origin}/` : `${origin}/completa-profilo`);
  } catch (error) {
    console.error('[auth] google callback failed', error);
    return NextResponse.redirect(`${origin}/sign-in?errore=google`);
  }
}

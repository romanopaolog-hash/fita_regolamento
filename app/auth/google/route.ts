import { NextResponse } from 'next/server';
import { supabaseSession } from '../../../lib/auth-server';
import { siteOrigin } from '../../../lib/site-origin';

// Avvia l'accesso con Google: Supabase salva il codice PKCE nei cookie e rimanda a Google.
export async function GET(request: Request) {
  const origin = siteOrigin(request);
  try {
    const { data, error } = await (await supabaseSession()).auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${origin}/auth/callback`, skipBrowserRedirect: true },
    });
    if (error || !data.url) throw error ?? new Error('URL di accesso mancante.');
    return NextResponse.redirect(data.url);
  } catch (error) {
    console.error('[auth] google start failed', error);
    return NextResponse.redirect(`${origin}/sign-in?errore=google`);
  }
}

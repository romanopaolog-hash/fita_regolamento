import { supabaseAdmin } from '../../../../lib/supabase-admin';
import { supabaseSession } from '../../../../lib/auth-server';
import { getAccountRegion } from '../../../../lib/account-preferences';
import { LEGAL_VERSION } from '../../../../lib/legal';
import { cleanText, fail, noStore, sameOrigin } from '../../../../lib/auth-routes';

async function sessionUser() {
  const { data } = await (await supabaseSession()).auth.getUser();
  return data.user;
}

function googleNames(meta: Record<string, unknown>) {
  const full = cleanText(meta.full_name ?? meta.name, 120);
  const first = cleanText(meta.given_name, 60) || full.split(' ')[0] || '';
  const last = cleanText(meta.family_name, 60) || full.split(' ').slice(1).join(' ').slice(0, 60);
  return { firstName: first, lastName: last };
}

// Dati suggeriti da Google per precompilare il modulo.
export async function GET() {
  const user = await sessionUser();
  if (!user) return fail('Accesso richiesto.', 401);
  const { data: profile } = await supabaseAdmin().from('profiles').select('id').eq('id', user.id).maybeSingle();
  return Response.json(
    { email: user.email ?? '', complete: Boolean(profile), ...googleNames(user.user_metadata ?? {}) },
    { headers: noStore },
  );
}

// Crea il profilo dopo il primo accesso con Google: nasce "in attesa" come nella registrazione.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  try {
    const user = await sessionUser();
    if (!user?.email) return fail('Accesso richiesto.', 401);
    const body = await request.json() as Record<string, unknown>;
    const firstName = cleanText(body.firstName, 60);
    const lastName = cleanText(body.lastName, 60);
    const region = getAccountRegion(body.region);
    if (!firstName || !lastName) return fail('Inserisci nome e cognome.', 400);
    if (!region) return fail('Seleziona la regione.', 400);
    if (body.legal !== true) return fail('Devi accettare informativa e termini.', 400);

    const { error } = await supabaseAdmin().from('profiles').insert({
      id: user.id, email: user.email.toLowerCase(), first_name: firstName, last_name: lastName, region,
      notifications_enabled: body.notificationsEnabled !== false,
      legal_version: LEGAL_VERSION, legal_accepted_at: new Date().toISOString(),
    });
    // Profilo già presente (doppio invio): va bene così.
    if (error && error.code !== '23505') throw error;
    return Response.json({ ok: true }, { status: 201, headers: noStore });
  } catch (error) {
    console.error('[auth] complete-profile failed', error);
    return fail('Salvataggio non riuscito. Riprova.', 503);
  }
}

import { supabaseAdmin } from '../../../../lib/supabase-admin';
import { supabaseSession } from '../../../../lib/auth-server';
import { getAccountRegion } from '../../../../lib/account-preferences';
import { LEGAL_VERSION } from '../../../../lib/legal';
import { cleanText, fail, noStore, sameOrigin, validEmail, validPassword, MIN_PASSWORD } from '../../../../lib/auth-routes';

// Registrazione: l'account nasce "in attesa" e un admin lo approva prima dell'accesso ai contenuti.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  try {
    const body = await request.json() as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const firstName = cleanText(body.firstName, 60);
    const lastName = cleanText(body.lastName, 60);
    const region = getAccountRegion(body.region);
    if (!validEmail(email)) return fail('Inserisci un indirizzo email valido.', 400);
    if (!validPassword(body.password)) return fail(`La password deve avere almeno ${MIN_PASSWORD} caratteri.`, 400);
    if (!firstName || !lastName) return fail('Inserisci nome e cognome.', 400);
    if (!region) return fail('Seleziona la regione.', 400);
    if (body.legal !== true) return fail('Devi accettare informativa e termini.', 400);

    const db = supabaseAdmin();
    const { data, error } = await db.auth.admin.createUser({
      email, password: body.password as string, email_confirm: true,
    });
    if (error || !data.user) {
      const exists = error && /already|exists|registered/i.test(error.message);
      return fail(exists ? 'Esiste già un account con questa email.' : 'Registrazione non riuscita.', exists ? 409 : 503);
    }

    const { error: profileError } = await db.from('profiles').insert({
      id: data.user.id, email, first_name: firstName, last_name: lastName, region,
      notifications_enabled: body.notificationsEnabled !== false,
      legal_version: LEGAL_VERSION, legal_accepted_at: new Date().toISOString(),
    });
    if (profileError) {
      await db.auth.admin.deleteUser(data.user.id);
      throw profileError;
    }

    // Accesso automatico subito dopo la registrazione.
    await (await supabaseSession()).auth.signInWithPassword({ email, password: body.password as string });
    return Response.json({ ok: true }, { status: 201, headers: noStore });
  } catch (error) {
    console.error('[auth] sign-up failed', error);
    return fail('Registrazione non riuscita. Riprova.', 503);
  }
}

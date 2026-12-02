import { LEGAL_VERSION } from '../../../lib/legal';
import { accountsClient, auth, supabaseSession } from '../../../lib/auth-server';
import { purgeAccountData } from '../../../lib/account-data';
import { getAccountRegion } from '../../../lib/account-preferences';
import { supabaseAdmin } from '../../../lib/supabase-admin';
import { fail, noStore, sameOrigin, validPassword, MIN_PASSWORD } from '../../../lib/auth-routes';

// Utente collegato, nella stessa forma usata dall'interfaccia (publicMetadata / unsafeMetadata).
export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) return fail('Accesso richiesto.', 401);
    // Primo accesso con Google non ancora completato: manca il profilo.
    const { data: profile } = await supabaseAdmin().from('profiles').select('id').eq('id', userId).maybeSingle();
    if (!profile) return fail('Profilo da completare.', 409);
    const user = await (await accountsClient()).users.getUser(userId);
    if (user.banned) return fail('Account bloccato.', 403);
    return Response.json({ user }, { headers: noStore });
  } catch {
    return fail('Impossibile leggere l’account.', 503);
  }
}

// Preferenze modificabili dall'utente: regione, notifiche, password.
export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  try {
    const { userId } = await auth();
    if (!userId) return fail('Accesso richiesto.', 401);
    const body = await request.json() as { region?: unknown; notificationsEnabled?: unknown; password?: unknown; acceptLegal?: unknown };

    // Accettazione della nuova versione di informativa e termini: si registrano versione e momento.
    if (body.acceptLegal === LEGAL_VERSION) {
      const { error } = await supabaseAdmin().from('profiles')
        .update({ legal_version: LEGAL_VERSION, legal_accepted_at: new Date().toISOString() }).eq('id', userId);
      if (error) throw error;
    }

    if (body.password !== undefined) {
      if (!validPassword(body.password)) return fail(`La password deve avere almeno ${MIN_PASSWORD} caratteri.`, 400);
      const { error } = await (await supabaseSession()).auth.updateUser({ password: body.password as string });
      if (error) return fail('Impossibile cambiare la password.', 400);
    }

    const unsafeMetadata: { region?: string; notificationsEnabled?: boolean } = {};
    if (body.region !== undefined) {
      const region = getAccountRegion(body.region);
      if (!region) return fail('Regione non valida.', 400);
      unsafeMetadata.region = region;
    }
    if (typeof body.notificationsEnabled === 'boolean') unsafeMetadata.notificationsEnabled = body.notificationsEnabled;

    const accounts = await accountsClient();
    const user = Object.keys(unsafeMetadata).length
      ? await accounts.users.updateUserMetadata(userId, { unsafeMetadata })
      : await accounts.users.getUser(userId);
    return Response.json({ user }, { headers: noStore });
  } catch {
    return fail('Impossibile salvare le modifiche.', 503);
  }
}

// Cancellazione del proprio account (diritto alla cancellazione, art. 17 GDPR).
export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  try {
    const { userId } = await auth();
    if (!userId) return fail('Accesso richiesto.', 401);
    const accounts = await accountsClient();
    const user = await accounts.users.getUser(userId);
    if (user.publicMetadata.role === 'admin') {
      const { count } = await supabaseAdmin().from('profiles')
        .select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('banned', false);
      if ((count ?? 0) <= 1) return fail('Sei l’unico admin: nomina prima un altro admin.', 409);
    }
    await purgeAccountData(userId);
    await (await supabaseSession()).auth.signOut();
    await accounts.users.deleteUser(userId);
    return Response.json({ ok: true }, { headers: noStore });
  } catch {
    return fail('Impossibile eliminare l’account.', 503);
  }
}

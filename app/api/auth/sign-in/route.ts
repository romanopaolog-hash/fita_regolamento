import { supabaseSession } from '../../../../lib/auth-server';
import { fail, noStore, sameOrigin } from '../../../../lib/auth-routes';

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  try {
    const body = await request.json() as { email?: unknown; password?: unknown };
    if (typeof body.email !== 'string' || typeof body.password !== 'string' || !body.email || !body.password) {
      return fail('Inserisci email e password.', 400);
    }
    const supabase = await supabaseSession();
    const { error } = await supabase.auth.signInWithPassword({
      email: body.email.trim().toLowerCase(), password: body.password,
    });
    // Messaggio unico: non rivela se l'email esiste.
    if (error) return fail('Email o password non corretti.', 401);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (error) {
    console.error('[auth] sign-in failed', error);
    return fail('Accesso non riuscito. Riprova.', 503);
  }
}

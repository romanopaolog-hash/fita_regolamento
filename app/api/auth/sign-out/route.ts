import { supabaseSession } from '../../../../lib/auth-server';
import { fail, noStore, sameOrigin } from '../../../../lib/auth-routes';

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail('Richiesta non valida.', 403);
  await (await supabaseSession()).auth.signOut();
  return Response.json({ ok: true }, { headers: noStore });
}

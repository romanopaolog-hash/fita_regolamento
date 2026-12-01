import { supabaseAdmin } from '../../../lib/supabase-admin';

// Controllo di stato usato da Render e dal servizio di visite periodiche.
// La piccola lettura sul database tiene attivo anche il progetto Supabase gratuito.
export async function GET() {
  const headers = { 'Cache-Control': 'no-store, max-age=0' };
  try {
    const { error } = await supabaseAdmin().from('content_documents').select('key').limit(1);
    if (error) throw error;
    return Response.json({ ok: true }, { headers });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers });
  }
}

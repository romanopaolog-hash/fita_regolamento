import { supabaseAdmin } from './supabase-admin';

/** Elimina i dati collegati a un account cancellato: iscrizioni push, segnalazioni e contatori giornalieri dell'assistente. */
export async function purgeAccountData(userId: string) {
  const db = supabaseAdmin();
  const [devices, reports, counters] = await Promise.all([
    db.from('push_devices').delete().eq('user_id', userId),
    db.from('article_reports').delete().eq('author_user_id', userId),
    db.from('chat_daily').delete().eq('user_id', userId),
  ]);
  if (devices.error) throw devices.error;
  if (reports.error) throw reports.error;
  if (counters.error) throw counters.error;
}

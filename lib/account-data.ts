import { supabaseAdmin } from './supabase-admin';

/** Elimina i dati collegati a un account cancellato: iscrizioni push e segnalazioni. */
export async function purgeAccountData(userId: string) {
  const db = supabaseAdmin();
  const [devices, reports] = await Promise.all([
    db.from('push_devices').delete().eq('user_id', userId),
    db.from('article_reports').delete().eq('author_user_id', userId),
  ]);
  if (devices.error) throw devices.error;
  if (reports.error) throw reports.error;
}

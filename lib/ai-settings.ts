import 'server-only';
import { STORAGE_BUCKET, supabaseAdmin } from './supabase-admin';

// Impostazioni dell'assistente scelte dagli admin, salvate in un piccolo file JSON nello storage.
// documentsEnabled: se false l'assistente usa solo gli articoli scritti nel portale, mai i documenti ufficiali.

export type AiSettings = { documentsEnabled: boolean };
const SETTINGS_PATH = 'fita-regolamento/ai-settings.json';
const DEFAULTS: AiSettings = { documentsEnabled: true };
const CACHE_MS = 30_000;

let cache: { value: AiSettings; at: number } | null = null;

export async function getAiSettings(): Promise<AiSettings> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const { data, error } = await supabaseAdmin().storage.from(STORAGE_BUCKET).download(SETTINGS_PATH);
  let value = DEFAULTS;
  if (!error && data) {
    try {
      const parsed = JSON.parse(await data.text()) as Partial<AiSettings>;
      value = { documentsEnabled: parsed.documentsEnabled !== false };
    } catch { /* file illeggibile: valori predefiniti */ }
  }
  cache = { value, at: Date.now() };
  return value;
}

export async function saveAiSettings(changes: Partial<AiSettings>): Promise<AiSettings> {
  const value = { ...(await getAiSettings()), ...changes };
  const { error } = await supabaseAdmin().storage.from(STORAGE_BUCKET)
    .upload(SETTINGS_PATH, new Blob([JSON.stringify(value)], { type: 'application/json' }), { upsert: true, contentType: 'application/json' });
  if (error) throw error;
  cache = { value, at: Date.now() };
  return value;
}

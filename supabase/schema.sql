-- Schema del portale su Supabase (regione Francoforte).
-- Eseguire una volta nell'SQL Editor del progetto. È idempotente.
--
-- Il sito accede ai dati SOLO dalle API server con la chiave service_role:
-- RLS è attivo su tutte le tabelle e non esiste nessuna policy per anon o
-- authenticated, quindi la chiave pubblica non può leggere né scrivere nulla.

-- Archivi condivisi (articoli e news) come documenti JSON versionati.
create table if not exists public.content_documents (
  key text primary key check (key in ('articles', 'news')),
  data jsonb not null,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- Storico: ogni salvataggio conserva la versione precedente (sostituisce i backup giornalieri).
create table if not exists public.content_history (
  id bigint generated always as identity primary key,
  key text not null,
  data jsonb not null,
  version integer not null,
  saved_at timestamptz not null default now(),
  saved_by text
);
create index if not exists content_history_key_saved_at on public.content_history (key, saved_at desc);

-- Salvataggio con controllo di concorrenza: aggiorna solo se la versione letta è ancora quella corrente.
-- Restituisce la nuova versione, oppure null se nel frattempo qualcun altro ha salvato.
create or replace function public.save_content(p_key text, p_data jsonb, p_expected_version integer, p_user text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  current_row public.content_documents%rowtype;
  new_version integer;
begin
  select * into current_row from public.content_documents where key = p_key for update;

  if not found then
    if p_expected_version is not null then return null; end if;
    insert into public.content_documents (key, data, version, updated_by) values (p_key, p_data, 1, p_user);
    return 1;
  end if;

  if p_expected_version is distinct from current_row.version then return null; end if;

  insert into public.content_history (key, data, version, saved_by)
    values (current_row.key, current_row.data, current_row.version, current_row.updated_by);
  delete from public.content_history where key = p_key and saved_at < now() - interval '90 days';

  new_version := current_row.version + 1;
  update public.content_documents
    set data = p_data, version = new_version, updated_at = now(), updated_by = p_user
    where key = p_key;
  return new_version;
end;
$$;

-- Segnalazioni degli utenti sugli articoli.
create table if not exists public.article_reports (
  id text primary key,
  article_id text not null,
  article_title text not null,
  section_title text not null default '',
  author_user_id text not null,
  author_name text not null,
  kind text not null check (kind in ('errore', 'suggerimento')),
  message text not null,
  created_at timestamptz not null default now()
);
create index if not exists article_reports_author on public.article_reports (author_user_id);

-- Dispositivi iscritti alle notifiche push.
create table if not exists public.push_devices (
  endpoint text primary key,
  user_id text not null,
  p256dh text,
  auth text,
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user on public.push_devices (user_id);

-- Segreti applicativi generati dal server (chiavi VAPID per le notifiche).
create table if not exists public.app_secrets (
  key text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.content_documents enable row level security;
alter table public.content_history enable row level security;
alter table public.article_reports enable row level security;
alter table public.push_devices enable row level security;
alter table public.app_secrets enable row level security;

revoke all on function public.save_content(text, jsonb, integer, text) from public, anon, authenticated;

-- Archivio file privato per media e documenti (limite del piano gratuito: 50 MB per file).
insert into storage.buckets (id, name, public, file_size_limit)
values ('portal', 'portal', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

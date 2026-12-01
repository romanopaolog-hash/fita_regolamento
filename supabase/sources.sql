-- Fonti ufficiali (regolamenti WT, FITA, ETU) con bozza, approvazione e storico delle versioni.
-- Eseguire dopo schema.sql nell'SQL Editor. È idempotente.
-- Come le altre tabelle: RLS attivo e nessuna policy, accesso solo dal server.

-- Un documento ufficiale (per esempio "Competition Rules & Interpretation").
create table if not exists public.official_sources (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 200),
  body text not null check (body in ('WT', 'FITA', 'ETU', 'altro')),
  discipline text not null check (discipline in ('kyorugi', 'poomsae', 'freestyle', 'para', 'generale')),
  official_url text,
  created_at timestamptz not null default now(),
  created_by text
);

-- Ogni PDF importato è una versione: nasce bozza, poi diventa in vigore o viene scartata.
create table if not exists public.source_versions (
  id uuid primary key,
  source_id uuid not null references public.official_sources (id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'current', 'superseded', 'rejected')),
  version_label text not null check (length(version_label) between 1 and 120),
  effective_date date,
  notes text not null default '',
  file_path text,
  file_name text not null,
  file_sha256 text not null,
  file_size integer not null,
  page_count integer not null,
  empty_pages integer not null default 0,
  original_url text,
  imported_by text not null,
  imported_at timestamptz not null default now(),
  reviewed_by text,
  reviewed_at timestamptz
);
create index if not exists source_versions_source on public.source_versions (source_id, imported_at desc);
-- Una sola versione in vigore per documento, e niente doppioni dello stesso file.
create unique index if not exists source_versions_one_current on public.source_versions (source_id) where status = 'current';
create unique index if not exists source_versions_same_file on public.source_versions (source_id, file_sha256) where status <> 'rejected';

-- Testo di ogni pagina, estratto all'importazione: servirà a ricerca e chat con citazioni.
create table if not exists public.source_pages (
  version_id uuid not null references public.source_versions (id) on delete cascade,
  page_number integer not null,
  text text not null,
  primary key (version_id, page_number)
);

-- Approvazione: la bozza diventa in vigore e la versione precedente passa allo storico, in un'unica transazione.
create or replace function public.approve_source_version(p_version uuid, p_user text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  draft public.source_versions%rowtype;
begin
  select * into draft from public.source_versions where id = p_version for update;
  if not found or draft.status <> 'draft' then return false; end if;

  update public.source_versions set status = 'superseded'
    where source_id = draft.source_id and status = 'current';
  update public.source_versions
    set status = 'current', reviewed_by = p_user, reviewed_at = now()
    where id = p_version;
  return true;
end;
$$;

alter table public.official_sources enable row level security;
alter table public.source_versions enable row level security;
alter table public.source_pages enable row level security;

revoke all on function public.approve_source_version(uuid, text) from public, anon, authenticated;

-- Chat AI sui documenti ufficiali: frammenti indicizzati, registro dei consumi e limiti per utente.
-- Eseguire dopo sources.sql nell'SQL Editor. È idempotente. RLS attivo, nessuna policy: solo il server.

create extension if not exists vector with schema extensions;

-- Frammenti di testo delle versioni approvate, con il vettore per la ricerca per significato (bge-m3, 1024 dimensioni).
create table if not exists public.source_chunks (
  id bigint generated always as identity primary key,
  version_id uuid not null references public.source_versions (id) on delete cascade,
  page_number integer not null,
  chunk_index integer not null,
  text text not null,
  embedding extensions.vector(1024) not null,
  tsv tsvector generated always as (to_tsvector('simple', text)) stored
);
create index if not exists source_chunks_version on public.source_chunks (version_id);
create index if not exists source_chunks_embedding on public.source_chunks using hnsw (embedding extensions.vector_cosine_ops);
create index if not exists source_chunks_tsv on public.source_chunks using gin (tsv);

-- I frammenti più vicini alla domanda, solo dalle versioni in vigore.
create or replace function public.match_source_chunks(p_embedding extensions.vector(1024), p_count integer)
returns table (chunk_id bigint, version_id uuid, source_title text, source_body text, version_label text, page_number integer, text text, similarity double precision)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select c.id, c.version_id, s.title, s.body, v.version_label, c.page_number, c.text,
         1 - (c.embedding <=> p_embedding) as similarity
  from public.source_chunks c
  join public.source_versions v on v.id = c.version_id and v.status = 'current'
  join public.official_sources s on s.id = v.source_id
  order by c.embedding <=> p_embedding
  limit least(p_count, 20);
$$;

-- Ricerca per parole, usata quando l'AI non è disponibile (modalità ricerca).
create or replace function public.search_source_chunks(p_query text, p_count integer)
returns table (chunk_id bigint, version_id uuid, source_title text, source_body text, version_label text, page_number integer, text text, rank real)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.version_id, s.title, s.body, v.version_label, c.page_number, c.text,
         ts_rank(c.tsv, websearch_to_tsquery('simple', p_query)) as rank
  from public.source_chunks c
  join public.source_versions v on v.id = c.version_id and v.status = 'current'
  join public.official_sources s on s.id = v.source_id
  where c.tsv @@ websearch_to_tsquery('simple', p_query)
  order by rank desc
  limit least(p_count, 20);
$$;

-- Registro delle chiamate ai fornitori AI (nessun testo: solo modello, esito e consumi).
create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  provider text not null,
  model text not null,
  kind text not null check (kind in ('chat', 'embedding', 'transcription')),
  outcome text not null,
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  audio_seconds real not null default 0,
  neurons real not null default 0,
  latency_ms integer not null default 0,
  rate_remaining_requests integer,
  rate_remaining_tokens integer
);
create index if not exists ai_usage_created on public.ai_usage (created_at desc);

-- Esito di ogni domanda alla chat, senza testo né utente: serve solo alle statistiche degli admin.
create table if not exists public.chat_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  outcome text not null check (outcome in ('risposta', 'non_trovato', 'ricerca', 'limite', 'errore')),
  provider text,
  citations integer not null default 0,
  latency_ms integer not null default 0
);
create index if not exists chat_events_created on public.chat_events (created_at desc);

-- Archivio anonimo di domande e risposte, consultabile dagli admin per capire cosa non è chiaro.
-- Nessun riferimento all'utente e solo il giorno (non l'ora). Conservazione: 180 giorni.
create table if not exists public.chat_archive (
  id bigint generated always as identity primary key,
  day date not null default ((now() at time zone 'utc')::date),
  outcome text not null check (outcome in ('risposta', 'non_trovato', 'ricerca')),
  question text not null,
  answer text not null,
  citations jsonb not null default '[]'::jsonb,
  provider text
);
create index if not exists chat_archive_day on public.chat_archive (day desc, id desc);

-- Domande per utente e giorno, per il limite giornaliero.
create table if not exists public.chat_daily (
  user_id text not null,
  day date not null,
  questions integer not null default 0,
  transcriptions integer not null default 0,
  primary key (user_id, day)
);

-- Incrementa il contatore e restituisce il nuovo valore (atomico).
create or replace function public.bump_chat_daily(p_user text, p_kind text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  result integer;
begin
  insert into public.chat_daily (user_id, day, questions, transcriptions)
    values (p_user, (now() at time zone 'utc')::date, case when p_kind = 'question' then 1 else 0 end, case when p_kind = 'transcription' then 1 else 0 end)
  on conflict (user_id, day) do update set
    questions = public.chat_daily.questions + case when p_kind = 'question' then 1 else 0 end,
    transcriptions = public.chat_daily.transcriptions + case when p_kind = 'transcription' then 1 else 0 end
  returning case when p_kind = 'question' then questions else transcriptions end into result;
  return result;
end;
$$;

alter table public.source_chunks enable row level security;
alter table public.ai_usage enable row level security;
alter table public.chat_daily enable row level security;
alter table public.chat_events enable row level security;
alter table public.chat_archive enable row level security;

revoke all on function public.match_source_chunks(extensions.vector, integer) from public, anon, authenticated;
revoke all on function public.search_source_chunks(text, integer) from public, anon, authenticated;
revoke all on function public.bump_chat_daily(text, text) from public, anon, authenticated;

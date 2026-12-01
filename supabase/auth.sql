-- Profili utente per Supabase Auth: ruolo, approvazione, regione e preferenze.
-- Eseguire dopo schema.sql. È idempotente.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  first_name text not null default '',
  last_name text not null default '',
  region text,
  role text not null default 'user' check (role in ('user', 'admin')),
  approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'rejected')),
  notifications_enabled boolean not null default true,
  legal_version text,
  legal_accepted_at timestamptz,
  banned boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists profiles_created_at on public.profiles (created_at);

alter table public.profiles enable row level security;

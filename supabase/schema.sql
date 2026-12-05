-- Prince Mini Bot persistent PostgreSQL schema
-- Safe to run more than once. The application also creates these tables at startup.

create table if not exists public.zuko_auth (
  session text not null,
  key text not null,
  value text not null,
  primary key (session, key)
);

create index if not exists zuko_auth_session_idx
  on public.zuko_auth (session);

create table if not exists public.zuko_kv (
  k text primary key,
  v text not null
);

-- These tables are accessed by the bot through its private PostgreSQL connection
-- string (DATABASE_URL). Do not expose WhatsApp auth rows through a public API.

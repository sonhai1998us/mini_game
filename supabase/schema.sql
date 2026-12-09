-- Cầu thủ bí ẩn: run once in Supabase → SQL Editor.
-- All tables are private: RLS is on with no policies, so only the server (service role key) can read or write.
-- Answers never leave the server; browsers get state through the Next.js API routes.

create extension if not exists pgcrypto;

create table if not exists players (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  nickname text not null,
  created_at timestamptz not null default now()
);

create table if not exists rounds (
  id text primary key,
  n int not null,
  preview boolean not null default false,
  started_at timestamptz not null,
  ended_at timestamptz,
  data jsonb not null
);
create index if not exists rounds_current on rounds (preview, ended_at, started_at desc);

create table if not exists plays (
  round_id text not null references rounds(id) on delete cascade,
  player_id uuid not null references players(id) on delete cascade,
  status text not null,
  score int not null default 0,
  updated_at timestamptz not null default now(),
  data jsonb not null,
  primary key (round_id, player_id)
);

create table if not exists rooms (
  code text primary key,
  phase text not null,
  version int not null,
  updated_at timestamptz not null,
  data jsonb not null
);
create index if not exists rooms_open on rooms (phase, updated_at desc);

alter table players enable row level security;
alter table rounds enable row level security;
alter table plays enable row level security;
alter table rooms enable row level security;

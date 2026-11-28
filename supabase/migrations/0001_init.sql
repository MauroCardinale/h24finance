-- h24finance — schema Fase 1
-- Eseguilo una volta nel SQL Editor di Supabase (vedi README).

create extension if not exists vector;

-- Fonti, sincronizzate da sources.yaml
create table if not exists sources (
  id              text primary key,
  name            text not null,
  feed_url        text,
  fallback_query  text,
  category        text not null,
  tier            smallint not null check (tier between 1 and 3),
  language        text not null,
  paywall         boolean not null default false,
  full_text       boolean not null default false,
  enabled         boolean not null default true,
  status          text not null default 'unknown'
                  check (status in ('unknown', 'ok', 'fallback', 'dead')),
  last_ok_at      timestamptz,
  last_error      text,
  last_item_count int,
  updated_at      timestamptz not null default now()
);

-- Una "storia" = la stessa notizia riportata da una o più fonti
create table if not exists stories (
  id                   bigint generated always as identity primary key,
  title                text not null,          -- titolo del primo articolo
  title_en             text,                   -- titolo neutro riscritto (inglese)
  title_it             text,                   -- titolo neutro riscritto (italiano)
  category             text,
  is_opinion           boolean not null default false,
  impact               smallint not null default 0 check (impact between 0 and 3),
  impact_reasons       text[] not null default '{}',
  source_count         int not null default 1,
  best_tier            smallint not null default 3,
  single_source        boolean generated always as (source_count <= 1) stored,
  rank_score           real not null default 0,
  centroid             vector(768),
  first_seen_at        timestamptz not null default now(),
  last_seen_at         timestamptz not null default now(),
  needs_classification boolean not null default true,
  classified_at        timestamptz
);
create index if not exists stories_last_seen_idx on stories (last_seen_at desc);
create index if not exists stories_rank_idx on stories (rank_score desc);

create table if not exists articles (
  id           bigint generated always as identity primary key,
  source_id    text not null references sources(id) on delete cascade,
  url          text not null,
  url_hash     text not null unique,
  title        text not null,
  abstract     text,
  full_text    text,                      -- solo fonti gratuite con full_text: true
  language     text,
  author       text,
  published_at timestamptz not null,
  fetched_at   timestamptz not null default now(),
  is_opinion   boolean not null default false,
  embedding    vector(768),
  story_id     bigint references stories(id) on delete set null
);
create index if not exists articles_published_idx on articles (published_at desc);
create index if not exists articles_story_idx on articles (story_id);

-- Aziende, paesi, settori, temi
create table if not exists story_tags (
  story_id bigint not null references stories(id) on delete cascade,
  kind     text not null check (kind in ('company', 'country', 'sector', 'topic')),
  value    text not null,
  primary key (story_id, kind, value)
);
create index if not exists story_tags_value_idx on story_tags (lower(value));

-- Brief generati (archivio ricercabile)
create table if not exists briefs (
  id           bigint generated always as identity primary key,
  user_id      uuid references auth.users(id) on delete cascade,
  kind         text not null check (kind in ('morning', 'on_demand', 'topic')),
  window_hours int not null,
  topic        text,
  categories   text[] not null default '{}',
  language     text not null default 'en',
  content      jsonb not null,
  plain_text   text not null default '',
  story_ids    bigint[] not null default '{}',
  model        text,
  local_date   date,                        -- data locale del brief mattutino
  created_at   timestamptz not null default now(),
  search       tsvector generated always as (to_tsvector('simple', plain_text)) stored
);
create index if not exists briefs_user_created_idx on briefs (user_id, created_at desc);
create index if not exists briefs_search_idx on briefs using gin (search);
create unique index if not exists briefs_one_morning_per_day
  on briefs (user_id, local_date) where kind = 'morning';

-- Preferenze dell'utente
create table if not exists settings (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  brief_time  time not null default '07:00',
  timezone    text not null default 'Europe/Rome',
  language    text not null default 'en' check (language in ('en', 'it')),
  updated_at  timestamptz not null default now()
);

-- Ogni chiamata all'LLM, per controllare uso e limiti del piano gratuito
create table if not exists llm_usage (
  id            bigint generated always as identity primary key,
  at            timestamptz not null default now(),
  provider      text not null,
  model         text not null,
  purpose       text not null,
  input_tokens  int,
  output_tokens int,
  ok            boolean not null,
  error         text
);
create index if not exists llm_usage_at_idx on llm_usage (at desc);

-- Diario della raccolta notizie
create table if not exists ingestion_runs (
  id             bigint generated always as identity primary key,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  new_articles   int not null default 0,
  new_stories    int not null default 0,
  classified     int not null default 0,
  failed_sources text[] not null default '{}',
  error          text
);

-- Sicurezza: nessuno legge le tabelle direttamente dal browser.
-- Il server dell'app usa la chiave "service role" e controlla il login.
alter table sources        enable row level security;
alter table stories        enable row level security;
alter table articles       enable row level security;
alter table story_tags     enable row level security;
alter table briefs         enable row level security;
alter table settings       enable row level security;
alter table llm_usage      enable row level security;
alter table ingestion_runs enable row level security;

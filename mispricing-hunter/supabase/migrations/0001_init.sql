-- Misprice Hunter · migración inicial
-- Ejecutar en Supabase SQL Editor o con: supabase db push

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Anuncios normalizados y puntuados
-- ---------------------------------------------------------------------------
create table if not exists public.listings (
  id text primary key,
  source text not null,
  source_id text not null,
  url text not null,
  title text not null,
  model_key text not null,
  category text not null default 'otros',
  location text,
  seller_name text,
  seller_reputation numeric(5,2),
  seller_reviews integer,
  image_url text,
  condition text,
  price numeric(12,2) not null check (price > 0),
  currency text not null default 'USD',
  observed_at timestamptz not null default now(),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  median numeric(12,2),
  sample_size integer not null default 0,
  discount_pct numeric(6,4),
  gross_margin numeric(12,2),
  estimated_margin numeric(12,2),
  is_deal boolean not null default false,
  reputation_ok boolean not null default false,
  status text not null default 'active' check (status in ('active', 'bought', 'discarded')),
  alerted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists listings_model_idx on public.listings (model_key, currency);
create index if not exists listings_deal_idx on public.listings (is_deal, status);
create index if not exists listings_source_idx on public.listings (source);
create index if not exists listings_last_seen_idx on public.listings (last_seen_at desc);

-- ---------------------------------------------------------------------------
-- Historial de precios (un punto por anuncio y día)
-- ---------------------------------------------------------------------------
create table if not exists public.price_points (
  id uuid primary key default gen_random_uuid(),
  listing_id text not null,
  model_key text not null,
  source text not null,
  price numeric(12,2) not null check (price > 0),
  currency text not null,
  observed_at timestamptz not null default now(),
  observed_day date not null default current_date,
  unique (listing_id, observed_day)
);

create index if not exists price_points_model_idx on public.price_points (model_key, currency, observed_at desc);
create index if not exists price_points_observed_idx on public.price_points (observed_at desc);

-- ---------------------------------------------------------------------------
-- Compras y P&L
-- ---------------------------------------------------------------------------
create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  listing_id text,
  title text not null,
  model_key text not null,
  source text not null,
  url text,
  buy_price numeric(12,2) not null check (buy_price > 0),
  extra_costs numeric(12,2) not null default 0 check (extra_costs >= 0),
  currency text not null default 'USD',
  expected_median numeric(12,2),
  status text not null default 'open' check (status in ('open', 'sold', 'cancelled')),
  sale_price numeric(12,2) check (sale_price is null or sale_price >= 0),
  sold_at timestamptz,
  bought_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists purchases_status_idx on public.purchases (status, bought_at desc);
create index if not exists purchases_listing_idx on public.purchases (listing_id);

-- ---------------------------------------------------------------------------
-- Caché HTTP persistente (10 minutos por defecto)
-- ---------------------------------------------------------------------------
create table if not exists public.scrape_cache (
  key text primary key,
  body text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists scrape_cache_expires_idx on public.scrape_cache (expires_at);

-- ---------------------------------------------------------------------------
-- Metadatos de la app (último escaneo, resumen, seed demo)
-- ---------------------------------------------------------------------------
create table if not exists public.app_meta (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Seguridad: RLS activado sin políticas públicas.
-- Solo la service role key del servidor (que ignora RLS) puede leer y escribir.
-- Nunca uses la anon key en este proyecto.
-- ---------------------------------------------------------------------------
alter table public.listings enable row level security;
alter table public.price_points enable row level security;
alter table public.purchases enable row level security;
alter table public.scrape_cache enable row level security;
alter table public.app_meta enable row level security;

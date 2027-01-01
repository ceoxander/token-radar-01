-- Fase 3: suscripciones por email/usuario con plan y límite diario de alertas.
-- Escrita por el webhook firmado de Lemon Squeezy y por el alta de usuario.
-- RLS activado sin políticas públicas: solo la service role key del servidor accede.

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  user_id text,
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  status text not null default 'active' check (status in ('active', 'cancelled', 'past_due')),
  provider text not null default 'signup',
  provider_subscription_id text,
  telegram_chat_id text,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_subscriptions_status on public.subscriptions (status);
create index if not exists idx_subscriptions_plan on public.subscriptions (plan);

alter table public.subscriptions enable row level security;

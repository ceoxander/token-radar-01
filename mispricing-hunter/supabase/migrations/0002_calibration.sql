-- Misprice Hunter · fase 2: zona, MAD y z-score robusto
-- Ejecutar después de 0001_init.sql.

-- Zona geográfica normalizada (MX, ES, US… o GLOBAL) por anuncio y por punto de precio.
alter table public.listings add column if not exists zone text not null default 'GLOBAL';
alter table public.listings add column if not exists mad numeric(12,2);
alter table public.listings add column if not exists robust_z numeric(10,4);

alter table public.price_points add column if not exists zone text not null default 'GLOBAL';

create index if not exists listings_model_zone_idx on public.listings (model_key, currency, zone);
create index if not exists price_points_model_zone_idx on public.price_points (model_key, currency, zone, observed_at desc);

-- Los datos existentes quedan en la zona GLOBAL hasta el próximo escaneo,
-- que recalcula la zona a partir de la ubicación de cada anuncio.
update public.listings set zone = 'GLOBAL' where zone is null or zone = '';
update public.price_points set zone = 'GLOBAL' where zone is null or zone = '';

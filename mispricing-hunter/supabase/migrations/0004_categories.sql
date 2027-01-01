-- Fase 5: verticales por YAML. Migra los datos actuales a la primera categoría (tech).
-- La categoría efectiva de cada anuncio la resuelve lib/categories.ts desde config/categories.yaml.

update public.listings
set category = 'tech', updated_at = now()
where category is distinct from 'tech';

alter table public.listings alter column category set default 'tech';

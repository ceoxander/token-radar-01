# HANDOFF.md — estado exacto del trabajo

Actualizado: 2027-01-01 (fase 2 completada).

## Estado
- Fases 0-2 completadas y commiteadas.
- Fase 2: mediana + MAD por modelo/moneda/zona, z-score robusto (umbral por defecto 3.0 calibrado), dedupe por id externo + similitud de título/precio, filtros de calidad, migración 0002 y script `npm run evaluate`.
- Calibración demo (2027-01-01): 10 modelos, 50 muestras, precisión 1.000, FP 0, cobertura 1.000, 15/15 gangas; z recomendado 3.0.
- Limitación de red: fuentes en vivo bloqueadas (B-002); el modo demo usa datos semilla.

## Siguiente acción
- Fase 3: landing pública en `/`, panel en `/panel`, auth Supabase con fallback demo, tabla de suscripciones y límites por plan, webhook Lemon Squeezy firmado (200/401), demo con 5 gangas.

## Archivos tocados (fase 2)
- `lib/{zone,quality,dedupe,scoring,config,types,seed,pipeline,dashboard}.ts`
- `lib/store/{memory,supabase}.ts`, `supabase/migrations/0002_calibration.sql`
- `scripts/evaluate-calibration.ts`, `tests/{base,calibration,scrapers}.test.ts`, `components/Dashboard.tsx`, `.env.example`, `README.md`

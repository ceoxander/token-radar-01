# HANDOFF.md — estado exacto del trabajo

Actualizado: 2027-01-01 (fases 0-5 completadas).

## Estado
- Fases 0-5 completadas y commiteadas.
- Fase 5: `config/categories.yaml` (vertical `tech`), `lib/categories.ts` (parseo, carga, resolución por keywords/modelos/rango/zonas y `z_threshold`), scoring por categoría en pipeline y seed, migración `0004_categories.sql`, `outputFileTracingIncludes: {'/**': ['./config/**']}`.
- Gates F1-F5 verificados en local; 38/38 tests, build OK y `npm run evaluate` con precisión 1.000. Sin credenciales reales (B-001): Telegram, Lemon Squeezy, Supabase Auth y Vercel pendientes.

## Siguiente acción
- Fase 6: `vercel.json` ya tiene crons `*/10` (scan) y `0 12` (digest); añadir guía/checklist de variables de producción, verificar build final, intentar deploy (bloqueado por B-004 → documentar), intentar alerta real de Telegram (bloqueado por B-005), reporte final en español con URL (si existe), fases, métricas F2, coste mensual y BLOCKERS.

## Archivos tocados (fase 5)
- `config/categories.yaml`, `lib/categories.ts`, `lib/scoring.ts`, `lib/pipeline.ts`, `lib/seed.ts`
- `next.config.ts`, `supabase/migrations/0004_categories.sql`, `tests/categories.test.ts`, `.env.example`, `README.md`

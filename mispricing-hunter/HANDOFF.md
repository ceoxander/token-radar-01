# HANDOFF.md — estado exacto del trabajo

Actualizado: 2027-01-01 (fase 0 completada).

## Estado
- Fase 0 completada: `/api/health` público, runner `npm test` con `tsx` + `node:test`, 7 tests base en verde, build OK, commit inicial.
- Modo demo activo (sin credenciales de servicios).

## Siguiente acción
- Fase 1: crear `src/scrapers/` con `Source { id, label, fetch, parse }`, mover adaptadores, fixtures reales de MercadoLibre y eBay, tests de selectores, estado `degraded`, idempotencia, proxy opcional y telemetría.

## Archivos tocados
- `mispricing-hunter/PROGRESS.md`, `DECISIONS.md`, `BLOCKERS.md`, `TELEMETRY.md`, `HANDOFF.md`
- `mispricing-hunter/package.json`, `lib/types.ts`, `lib/normalize.ts`, `app/api/health/route.ts`, `tests/base.test.ts`

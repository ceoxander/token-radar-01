# HANDOFF.md — estado exacto del trabajo

Actualizado: 2027-01-01 (fase 1 completada).

## Estado
- Fase 0 completada: healthcheck, tests base, commit inicial.
- Fase 1 completada: `src/scrapers/` con `Source { id, label, fetch, parse }`; 4 fuentes; fixtures ML/eBay; tests de layout roto; idempotencia; `degraded` por fuente en panel y `TELEMETRY.md`; proxy opcional (`SCRAPER_PROXY_URL` + undici).
- Limitación de red: las fuentes en vivo están bloqueadas (ver `BLOCKERS.md` B-002); los fixtures se construyeron con la estructura DOM conocida.

## Siguiente acción
- Fase 2: zona + MAD + z-score robusto, dedupe por similitud de título, filtros de calidad, seed con zonas y script de evaluación con precisión ≥ 0.5.

## Archivos tocados (fase 1)
- `src/scrapers/{types,mercadolibre,ebay,wallapop,fbmarketplace,index,telemetry}.ts`
- `tests/fixtures/{mercadolibre-search,ebay-search}.html`, `tests/scrapers.test.ts`
- `lib/pipeline.ts`, `lib/dashboard.ts`, `lib/types.ts`, `lib/http.ts`, `lib/config.ts`, `lib/store/memory.ts`, `components/Dashboard.tsx`, `.env.example`

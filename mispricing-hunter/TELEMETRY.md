# TELEMETRY.md — registro de ejecuciones y gates

Este archivo lo escriben el pipeline (`lib/telemetry.ts`), el script de calibración (`scripts/evaluate-calibration.ts`) y el agente en cada gate. No editar a mano las filas generadas.

## Gates por fase

| Fase | Gate | Estado | Evidencia |
| --- | --- | --- | --- |
| 0 | `npm install && npm run build && npm test` en verde, `/api/health` 200 | ✅ | `npm test` 7/7; build OK; `GET /api/health` 200 en local (modo demo) |

## Ejecuciones de scraping

<!-- SCRAPER_TELEMETRY -->

## Corridas de calibración

<!-- CALIBRATION_TELEMETRY -->

## Intentos de despliegue

| Fecha | Entorno | Resultado | Nota |
| --- | --- | --- | --- |
| 2027-01-01 | local | sin credenciales | Vercel/Supabase/Telegram no configurados (B-001, B-004) |

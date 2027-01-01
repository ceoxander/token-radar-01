# TELEMETRY.md — registro de ejecuciones y gates

Este archivo lo escriben el pipeline (`lib/telemetry.ts`), el script de calibración (`scripts/evaluate-calibration.ts`) y el agente en cada gate. No editar a mano las filas generadas.

## Gates por fase

| Fase | Gate | Estado | Evidencia |
| --- | --- | --- | --- |
| 0 | `npm install && npm run build && npm test` en verde, `/api/health` 200 | ✅ | `npm test` 7/7; build OK; `GET /api/health` 200 en local (modo demo) |
| 1 | 2 adaptadores con fixture, selector roto falla, 2 ejecuciones sin duplicar | ✅ | 16/16 tests (`tests/scrapers.test.ts`); fixtures ML/eBay; idempotencia en `MemoryStore`; `/api/scan` deja `sourceStatus` degradado/bloqueado y filas en TELEMETRY.md |

## Ejecuciones de scraping

<!-- SCRAPER_TELEMETRY -->
| Fecha | Fuente | Query | Vía | Items | Latencia (ms) | Estado | Nota |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2027-01-01T06:27:03.358Z | mercadolibre | iphone 13 128gb | blocked | 0 | 960 | blocked | HTML redirigido a verificación de cuenta \| Sin MELI_ACCESS_TOKEN para el respaldo de la API oficial |
| 2027-01-01T06:27:04.273Z | wallapop | iphone 13 128gb | html | 0 | 915 | degraded | API web HTTP 403 |
| 2027-01-01T06:27:05.959Z | wallapop | macbook air m1 | html | 0 | 1686 | degraded | API web HTTP 403 |
| 2027-01-01T06:27:07.952Z | wallapop | playstation 5 | html | 0 | 1993 | degraded | API web HTTP 403 |
| 2027-01-01T06:27:10.026Z | wallapop | rtx 3060 | html | 0 | 2074 | degraded | API web HTTP 403 |
| 2027-01-01T06:27:10.150Z | ebay | iphone 13 128gb | blocked | 0 | 123 | blocked | HTML HTTP 403 \| Sin EBAY_ACCESS_TOKEN ni EBAY_CLIENT_ID/EBAY_CLIENT_SECRET para el Browse API |

## Corridas de calibración

<!-- CALIBRATION_TELEMETRY -->

## Intentos de despliegue

| Fecha | Entorno | Resultado | Nota |
| --- | --- | --- | --- |
| 2027-01-01 | local | sin credenciales | Vercel/Supabase/Telegram no configurados (B-001, B-004) |

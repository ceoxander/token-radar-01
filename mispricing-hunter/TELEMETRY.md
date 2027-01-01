# TELEMETRY.md — registro de ejecuciones y gates

Este archivo lo escriben el pipeline (`src/scrapers/telemetry.ts`), el script de calibración (`scripts/evaluate-calibration.ts`) y el agente en cada gate. No editar a mano las filas generadas.

## Gates por fase

| Fase | Gate | Estado | Evidencia |
| --- | --- | --- | --- |
| 0 | `npm install && npm run build && npm test` en verde, `/api/health` 200 | ✅ | `npm test` 7/7; build OK; `GET /api/health` 200 en local (modo demo) |
| 1 | 2 adaptadores con fixture, selector roto falla, 2 ejecuciones sin duplicar | ✅ | 16/16 tests (`tests/scrapers.test.ts`); fixtures ML/eBay; idempotencia en `MemoryStore`; `/api/scan` deja `sourceStatus` degradado/bloqueado y filas en TELEMETRY.md |
| 2 | Precisión mínima 0.5 medida por el script sobre datos guardados | ✅ | `npm run evaluate`: precisión 1.000, FP 0, cobertura 1.000 (15/15), 10 modelos, 50 muestras; z calibrado=3.0; 21/21 tests |
| 3 | Alta local completa + webhook Lemon Squeezy 200/401 | ✅ (fallback demo) | Alta demo 201 con cookie de sesión y `/api/auth/me` 200; `/panel` 200 con cookie / 307 sin ella; webhook HMAC: 401 sin firma y con firma inválida, 200 con firma válida activando plan Pro. Supabase Auth, migración 0003 y pago real pendientes por B-001 |
| 4 | Post real al canal de prueba con las 3 alertas top del día | ⚠️ Degradado (B-001/B-005) | Verificado por HTTP contra receptor local de Telegram (`TELEGRAM_API_BASE`): `/api/cron/digest` 200 envía 3 gangas top a `@misprice_test` y 401 sin `CRON_SECRET`; `/api/telegram/webhook` responde `/start` con enlace de suscripción y contador (401 con secreto inválido). Sin token real no se envió a Telegram |
| 5 | Añadir categoría nueva sin tocar código | ✅ | `tests/categories.test.ts`: YAML temporal con `camaras` (keywords leica/sony a7/canon eos, rango 100-6000, zonas ES/MX/GLOBAL, z 2.5) clasifica "Leica Q2" como `camaras`; `tech` resuelve iPhone; semilla migrada a `tech`; 38/38 tests; `npm run evaluate` precisión 1.000 |
| 6 | URL pública 200 + primera alerta real en Telegram | ⚠️ Degradado (B-004/B-005) | Deploy temporal anónimo `https://rushing-kazoo-eb5xfw2.tmp.now`: `/api/health` 200 (`demo`), `/` 200 con 5 gangas demo, `/login` 200, `/panel` 307. Crons no admitidos en deploy anónimo; sin `VERCEL_TOKEN` no hay deploy de producción; sin `TELEGRAM_BOT_TOKEN` no hay alerta real |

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
| Fecha | Modo | Modelos | Z | Precisión | FP | Tasa FP | Cobertura | Positivos | Marcados | TP | Nota |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2027-01-01T06:34:41.120Z | demo | 10 | 2 | 1.000 | 0 | 0.000 | 1.000 | 15 | 15 | 15 | recomendado z=3; muestras=50; sinStats=0; filtrados=0 |
| 2027-01-01T06:35:12.439Z | demo | 10 | 3 | 1.000 | 0 | 0.000 | 1.000 | 15 | 15 | 15 | recomendado z=3; muestras=50; sinStats=0; filtrados=0 |
| 2027-01-01T06:52:57.407Z | demo | 10 | 3 | 1.000 | 0 | 0.000 | 1.000 | 15 | 15 | 15 | recomendado z=3; muestras=50; sinStats=0; filtrados=0 |

## Intentos de despliegue

- 2027-01-01T06:54Z · `vercel whoami` (npx vercel 69.12.0): `Logged out`, exit 1 · sin `VERCEL_TOKEN` en el entorno.
- 2027-01-01T06:55Z · `vercel deploy --temporary --yes`: build Next OK, falla con `Error: Anonymous deployments cannot define cron jobs.` (causa: `vercel.json` con crons).
- 2027-01-01T06:56Z · `vercel deploy --temporary --yes --local-config /tmp/mh-vercel-nocrons.json` (sin crons): OK · URL temporal `https://rushing-kazoo-eb5xfw2.tmp.now` (expira en 58 min; sin variables → modo demo) · `/api/health` 200, `/` 200 (5 gangas demo), `/login` 200, `/panel` 307.
- Pendiente para producción: `VERCEL_TOKEN` o `vercel login`, variables de producción y `vercel --prod` con crons `*/10` y `0 12`; alerta real de Telegram pendiente de `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHANNEL_ID`.

| Fecha | Entorno | Resultado | Nota |
| --- | --- | --- | --- |
| 2027-01-01 | local | sin credenciales | Vercel/Supabase/Telegram no configurados (B-001, B-004) |

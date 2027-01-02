# HANDOFF.md — estado actual

Actualizado: 2027-01-02.

## Estado
- Producción: `https://mispricing-hunter.vercel.app` (Vercel Hobby, `mode=supabase`). Smoke 3/3.
- Supabase activo (migraciones 0001-0004), Telegram real (`@misprices_hunter_bot`) y fuente real Vinted. 43/43 tests, typecheck y build OK.
- Datos reales: ~500 anuncios de Vinted en `listings` y 2 gangas activas: MacBook Air M2 (500 € vs 650 €) y MacBook Air M1 2020 256Go (245 € vs 399 €).
- Escaneo: GitHub Actions `cron.yml` (schedule `*/10 * * * *` + digest `0 12 * * *`), pero GitHub lo retrasa en la práctica (~3 h entre runs programados).
- Pagos: código de Stripe listo y probado en local (`lib/stripe.ts`, `/api/webhooks/stripe`, Payment Links por env). Faltan las 3 variables de Stripe.

## Siguiente acción exacta
1. **Stripe (B-001):** crear cuenta en `https://dashboard.stripe.com/register`, 2 Payment Links (Pro 9 USD/mes, Negocio 15 USD/mes) y el webhook a `https://mispricing-hunter.vercel.app/api/webhooks/stripe` (eventos `checkout.session.completed`, `customer.subscription.created|updated|deleted`). Cargar con `vercel env add <NOMBRE> production --type secret --value "$VALOR"` y redesplegar (`vercel deploy --prod --yes`). Guía: `GUIA-STRIPE.md`.
2. **Más gangas (B-003):** dejar correr el cron hasta llegar a 5 gangas reales. Opcional: pinger externo gratuito (cron-job.org) con cabecera `Authorization: Bearer CRON_SECRET` para forzar cada 10 min.
3. **Resto de fuentes (B-002):** MercadoLibre/eBay/Wallapop siguen bloqueados en esta red; desbloquear con tokens oficiales o `SCRAPER_PROXY_URL`.
4. **Opcional (B-004):** Login Connection de GitHub + `vercel git connect` para auto-deploy; dominio propio.

## Archivos de gestión
`PROGRESS.md`, `TELEMETRY.md`, `DECISIONS.md`, `BLOCKERS.md`, `CREDENCIALES.md`, `GUIA-STRIPE.md` y `README.md`.

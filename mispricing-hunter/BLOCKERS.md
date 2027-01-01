# BLOCKERS.md — bloqueos activos y fases degradadas

Formato: fase · bloqueo · impacto · mitigación · cómo desbloquear.

## B-001 · Fase 0-6 · Sin credenciales de servicios externos
- **Bloqueo:** el entorno no tiene `SUPABASE_SERVICE_ROLE_KEY` (ni forma de ejecutar migraciones SQL), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `LEMONSQUEEZY_WEBHOOK_SECRET`. `SUPABASE_URL` y `SUPABASE_ANON_KEY` ya están cargadas en Vercel y `.env.local` (2027-01-01); el CLI de Vercel está instalado y el deploy de producción funciona.
- **Impacto:** no se puede validar Supabase Auth real, migraciones reales, envío real de Telegram, checkout/webhook real de Lemon Squeezy ni despliegue de producción. Fase 3 validada con auth demo local y HMAC local; `SUPABASE_ANON_KEY` ausente mantiene la auth en modo demo; el deploy temporal anónimo cubre solo la URL pública de demostración (B-004).
- **Mitigación:** modo demo en memoria para auth, suscripciones y datos; tests con HMAC local para webhook; QA de entrega y `/start` con tests unitarios; `vercel.json` y guía de deploy listos.
- **Desbloquear:** definir las variables en `.env.local` (local) y en Vercel (producción); ejecutar `supabase/migrations/*.sql`; crear bot con @BotFather.

## B-002 · Fase 1 · Scraping en vivo bloqueado desde la red actual
- **Bloqueo:** MercadoLibre redirige a verificación de cuenta, eBay responde 403 y Wallapop responde 403 en su API web; no hay tokens oficiales (`MELI_ACCESS_TOKEN`, eBay OAuth).
- **Impacto:** los adaptadores se validan con fixtures HTML reales guardados en `tests/fixtures`; el pipeline real marca las fuentes como `degraded` en esta red.
- **Mitigación:** fixtures + tests de parser; respaldo de APIs oficiales implementado; estado `degraded` visible en el panel y en `TELEMETRY.md`.
- **Desbloquear:** tokens oficiales de MercadoLibre/eBay o ejecución desde IP residencial/proxy propio (`SCRAPER_PROXY_URL`).

## B-003 · Fase 3 · "Demo con 5 gangas reales"
- **Bloqueo:** derivado de B-002: no hay gangas reales extraídas en vivo desde esta red.
- **Impacto:** la landing muestra 5 gangas del modo demo (datos semilla, marcadas como demostración) en lugar de gangas reales.
- **Mitigación:** el bloque de demo lee del almacén activo; al conectar Supabase y fuentes reales se muestran las gangas reales sin cambiar código.
- **Desbloquear:** B-002 + `SUPABASE_URL`/key.

## B-005 · Fase 4 · Post real de Telegram sin token ni canal de prueba
- **Bloqueo:** derivado de B-001: no hay `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID` ni un canal de prueba real.
- **Impacto:** el gate de Fase 4 se validó por HTTP contra un receptor local de la API de Telegram (`TELEGRAM_API_BASE`), no contra Telegram real.
- **Mitigación:** `GET /api/cron/digest` (cron diario `0 12 * * *`) y `POST /api/telegram/webhook` implementados y probados; 33/33 tests; contador público visible en landing, digest y `/start`.
- **Desbloquear:** definir `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID` (y opcional `TELEGRAM_WEBHOOK_SECRET`), registrar `setWebhook`, ejecutar el digest una vez y confirmar el post en el canal.

## B-004 · Fase 6 · Sin dominio propio ni auto-deploy desde Git (deploy ya hecho)
- **Bloqueo:** no hay dominio propio y la conexión GitHub→Vercel falló (`vercel git connect`: falta Login Connection en la cuenta).
- **Estado (2027-01-01):** deploy de producción hecho por CLI en `https://mispricing-hunter.vercel.app` (Vercel, plan Hobby, equipo `xander-acba`, proyecto `mispricing-hunter`). Variables cargadas: `APP_URL`, `CRON_SECRET`, `AUTH_SECRET`. Secretos de GitHub `APP_URL` y `CRON_SECRET` actualizados. Cron verificado: `scan` run `53137552585` verde (HTTP 200) y `digest` run `53137627891` verde (HTTP 200).
- **Plan Hobby:** solo admite crons diarios, así que `vercel.json` queda con el digest diario (`0 12 * * *`); el escaneo cada 10 minutos lo hace GitHub Actions (`cron.yml`, schedule `*/10 * * * *` y `0 12 * * *`). Para volver a poner el escaneo en Vercel hace falta plan Pro (~20 USD/mes).
- **Impacto:** cada deploy es manual (`vercel deploy --prod --yes`). La app sigue en modo demo: sin Supabase, sin Telegram y sin pagos.
- **Mitigación:** deploy por CLI documentado en README; `vercel git connect` pendiente.
- **Desbloquear:** añadir Login Connection de GitHub en Vercel y ejecutar `vercel git connect`; opcional: dominio propio y actualizar `APP_URL`; opcional: plan Pro para crons de 10 min en Vercel.


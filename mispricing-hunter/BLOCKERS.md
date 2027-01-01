# BLOCKERS.md — bloqueos activos y fases degradadas

Formato: fase · bloqueo · impacto · mitigación · cómo desbloquear.

## B-001 · Fase 0-6 · Sin credenciales de Lemon Squeezy ni datos reales de scraping
- **Bloqueo:** el entorno no tiene `LEMONSQUEEZY_*` ni datos reales de scraping (B-002). Supabase está completo (URL, anon key y service role key en Vercel y `.env.local`; migraciones `0001`–`0004` aplicadas) y Telegram está configurado y validado (ver B-005 cerrado, 2027-01-01).
- **Impacto:** quedan sin validar el checkout/webhook real de Lemon Squeezy y el panel con anuncios reales (las fuentes siguen bloqueadas, B-002; el panel en `mode=supabase` arranca vacío). Supabase Auth, el panel con sesión real, Telegram y `/start` ya están validados.
- **Mitigación:** tests con HMAC local para el webhook de Lemon Squeezy.
- **Desbloquear:** tienda y webhook en Lemon Squeezy; fuentes reales o tokens para B-002.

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

## B-005 · Fase 4 · Telegram real — CERRADO (2027-01-01)
- **Estado:** cerrado. `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y `TELEGRAM_WEBHOOK_SECRET` cargados en Vercel producción y `.env.local`; deploy `mispricing-hunter-fh1ntckn7-xander-acba.vercel.app` en Ready.
- **Webhook:** registrado con `setWebhook` en `https://mispricing-hunter.vercel.app/api/telegram/webhook` con `secret_token` y `allowed_updates: ["message"]`. `getWebhookInfo` confirma la URL y `pending_update_count: 0`. Bot: `@misprices_hunter_bot`.
- **Verificación:** `GET /api/telegram/webhook` → `webhookSecretConfigured: true`; `POST` sin header → 401; `POST` firmado con `/start` → 200 `replied: true`, mensaje enviado al chat configurado.
- **Destino:** sin `TELEGRAM_CHANNEL_ID`; se usa `TELEGRAM_CHAT_ID`.
- **Digest:** ejecutado con `CRON_SECRET` vía `cron.yml` (run `53147351922`, verde) → HTTP 200 con `sent: false`, `skipped: "Sin gangas activas para el digest"` porque `listings` está vacío (B-002). El envío real del digest se confirmará cuando haya gangas.
- **Nota:** en `BLOCKERS.md` se mantiene este bloque solo como registro histórico; ya no es un bloqueo activo.

## B-004 · Fase 6 · Sin dominio propio ni auto-deploy desde Git (deploy ya hecho)
- **Bloqueo:** no hay dominio propio y la conexión GitHub→Vercel falló (`vercel git connect`: falta Login Connection en la cuenta).
- **Estado (2027-01-01):** deploy de producción hecho por CLI en `https://mispricing-hunter.vercel.app` (Vercel, plan Hobby, equipo `xander-acba`, proyecto `mispricing-hunter`). Variables cargadas: `APP_URL`, `CRON_SECRET`, `AUTH_SECRET`. Secretos de GitHub `APP_URL` y `CRON_SECRET` actualizados. Cron verificado: `scan` run `53137552585` verde (HTTP 200) y `digest` run `53137627891` verde (HTTP 200).
- **Plan Hobby:** solo admite crons diarios, así que `vercel.json` queda con el digest diario (`0 12 * * *`); el escaneo cada 10 minutos lo hace GitHub Actions (`cron.yml`, schedule `*/10 * * * *` y `0 12 * * *`). Para volver a poner el escaneo en Vercel hace falta plan Pro (~20 USD/mes).
- **Impacto:** cada deploy es manual (`vercel deploy --prod --yes`). La app sigue en modo demo: sin Supabase, sin Telegram y sin pagos.
- **Mitigación:** deploy por CLI documentado en README; `vercel git connect` pendiente.
- **Desbloquear:** añadir Login Connection de GitHub en Vercel y ejecutar `vercel git connect`; opcional: dominio propio y actualizar `APP_URL`; opcional: plan Pro para crons de 10 min en Vercel.


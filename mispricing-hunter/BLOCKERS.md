# BLOCKERS.md — bloqueos activos y fases degradadas

Formato: fase · bloqueo · impacto · mitigación · cómo desbloquear.

## B-001 · Fase 0-6 · Sin credenciales de cobro (Stripe) ni gangas reales todavía
- **Bloqueo:** Lemon Squeezy dejó de aceptar cuentas nuevas el 2026-11-16 y cierra el 2027-03-31. El 2027-01-01 se migró el cobro a **Stripe** (Payment Links + webhook firmado en `/api/webhooks/stripe`); faltan la cuenta de Stripe, los Payment Links (`STRIPE_PAYMENT_LINK_PRO`, `STRIPE_PAYMENT_LINK_BUSINESS`) y el secreto del webhook (`STRIPE_WEBHOOK_SECRET`). Supabase y Telegram están completos y validados (B-005 cerrado).
- **Impacto:** el checkout y el webhook reales de Stripe quedan sin validar; los botones de plan siguen apuntando al registro hasta tener los links. El panel y la landing ya usan datos reales de Vinted (B-002 parcial).
- **Mitigación:** `lib/stripe.ts` verifica la firma HMAC SHA-256 (`Stripe-Signature`) y traduce `checkout.session.completed` y `customer.subscription.*`; probado con tests locales.
- **Desbloquear:** crear la cuenta de Stripe, dos Payment Links (Pro 9 USD/mes y Negocio 15 USD/mes) y el webhook hacia `https://mispricing-hunter.vercel.app/api/webhooks/stripe`; cargar las tres variables en Vercel.

## B-002 · Fase 1 · Scraping en vivo parcial: Vinted responde, ML/eBay/Wallapop bloqueados
- **Bloqueo:** MercadoLibre redirige a verificación de cuenta, eBay responde 403 y Wallapop responde 403 en su API web; no hay tokens oficiales (`MELI_ACCESS_TOKEN`, eBay OAuth).
- **Estado (2027-01-01):** añadida la fuente **Vinted** (`src/scrapers/vinted.ts`): el catálogo público `www.vinted.es/catalog?search_text=…` responde 200 desde esta red y el pipeline guarda anuncios reales (zona ES, EUR). La reputación del vendedor se lee de la página del anuncio solo para candidatos con z ≥ umbral (máx. 5 por escaneo). Causa del 403 inicial con Vinted: cheerio cargaba otra copia de undici y cambiaba el dispatcher global; `lib/http.ts` ahora usa siempre un `Agent` propio de undici.
- **Estado (2027-01-01, cierre parcial):** con 12 búsquedas Vinted y el escaneo optimizado (~40 s) hay 364 anuncios reales en Supabase y ya salió la primera ganga real: `MacBook Air M2` a 500 € (mediana 650 €, z=4.05, vendedor 80/100), con alerta de Telegram enviada y digest diario con `sent: true, count: 1`. ML, eBay y Wallapop siguen `degraded`/`blocked` en esta red.
- **Impacto:** la landing ya muestra gangas reales de Vinted; la cobertura depende de una sola fuente.
- **Mitigación:** fixtures + tests de parser (incluido Vinted); respaldo de APIs oficiales implementado; estado `degraded` visible en el panel y en `TELEMETRY.md`.
- **Desbloquear (resto):** tokens oficiales de MercadoLibre/eBay o ejecución desde IP residencial/proxy propio (`SCRAPER_PROXY_URL`).

## B-003 · Fase 3 · Gangas reales en la landing — ABIERTO PARCIAL (2027-01-02)
- **Estado:** la landing lee del almacén activo y muestra 2 gangas reales de Vinted: `MacBook Air M2` (500 € vs mediana 650 €, z=4.05) y `MacBook Air M1 2020 256Go` (245 € vs mediana 399 €, z=4.00). El objetivo de 5 se completará con más escaneos.
- **Falso positivo corregido:** un `Ipad Air` a 15 € (funda/pieza) disparó una alerta el 2027-01-02. Se añadió un piso de precio por modelo (`min_prices` en `config/categories.yaml`) y las 3 filas de "iPad Air" quedaron descartadas.
- **Nota de ritmo:** el cron de GitHub Actions se retrasa (últimos runs programados cada ~3 h, no cada 10 min). Para acelerar se puede usar un pinger externo gratuito que llame a `/api/cron/scan` con `Authorization: Bearer CRON_SECRET`, pero requiere crear una cuenta externa.
- **Desbloquear:** dejar correr el cron; saldrán más gangas cuando haya más muestras y anuncios nuevos.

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


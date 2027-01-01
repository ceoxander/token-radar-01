# BLOCKERS.md — bloqueos activos y fases degradadas

Formato: fase · bloqueo · impacto · mitigación · cómo desbloquear.

## B-001 · Fase 0-6 · Sin credenciales de servicios externos
- **Bloqueo:** el entorno no tiene `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `LEMONSQUEEZY_WEBHOOK_SECRET`, `VERCEL_TOKEN` ni CLI de Vercel/Supabase instalada. Tampoco hay `.env.local`.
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

## B-004 · Fase 6 · Sin deploy de producción, crons ni dominio
- **Bloqueo:** no hay `VERCEL_TOKEN` ni sesión de Vercel CLI (`vercel whoami` → `Logged out`); los deploys anónimos no admiten crons (`Anonymous deployments cannot define cron jobs`) y expiran en ~1 hora. Tampoco hay dominio propio.
- **Impacto:** existe solo una URL temporal anónima de demostración (`https://rushing-kazoo-eb5xfw2.tmp.now`, expira en ~58 min, modo demo, sin crons ni variables); no se pueden verificar crons de producción ni dominio.
- **Cron no verificado (2027-01-01):** tras el merge fast-forward a `main`, `.github/workflows/cron.yml` está en la rama por defecto y `gh workflow list` lo muestra activo (junto a `CI`). Aun así, el cron **no se ha lanzado ni verificado**: la URL temporal caducó y `/api/health` responde HTTP 307 → `https://vercel.com/deployment-expired`. No se lanzó `workflow_dispatch` para no dejar un run fallido; el `schedule` activo (`*/10 * * * *` y `0 12 * * *`) fallará en cada disparo mientras `APP_URL` apunte a una URL caducada.
- **Mitigación:** `vercel.json` listo con `/api/cron/scan` `*/10 * * * *` y `/api/cron/digest` `0 12 * * *`; checklist de variables, migraciones 0001-0004, dominio, setWebhook y Lemon Squeezy documentados en README; límite de crons de Vercel Hobby documentado con alternativa gratuita (GitHub Actions o cron-job.org cada 10 min).
- **Desbloquear:** `npx vercel login` o `VERCEL_TOKEN`, cargar variables de producción, ejecutar `npx vercel --prod` y añadir el dominio. Nota: los crons cada 10 min requieren Vercel Pro o la alternativa gratuita documentada.


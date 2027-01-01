# DECISIONS.md — decisiones autónomas

Cada línea justifica una elección tomada sin preguntar. Formato: fecha · decisión · motivo.

- 2027-01-01 · El proyecto activo es `mispricing-hunter/` (ahí viven `README.md`, `GRAY.md` y la app Next.js); los documentos de gestión viven en esa carpeta y los commits se hacen desde el repo git padre. · Es la única carpeta con el MVP y evita tocar la landing existente.
- 2027-01-01 · Sin credenciales de Supabase/Telegram/Lemon Squeezy/Vercel se usa el modo demo y se marca la fase afectada como degradada en `BLOCKERS.md`. · La regla del MVP permite modo demo cuando falta una credencial; el entorno no tiene secretos.
- 2027-01-01 · Corredor de tests: `tsx` + `node:test` (devDependency gratuita) en lugar de Jest/Vitest. · Menos peso, cero configuración y soporte nativo de TypeScript.
- 2027-01-01 · El cron de Vercel pasa a cada 10 minutos en `vercel.json` aunque el plan Hobby no lo permita; se documenta el límite y la alternativa gratuita externa. · Lo exige la fase 6; el archivo es reversible.

## Fase 3 — Producto
- 2027-01-01: auth con Supabase Auth (`@supabase/ssr`, gratuita) y fallback local demo (usuarios en memoria + cookie HMAC `mh_session` con `AUTH_SECRET`) para operar sin credenciales; HTTP Basic Auth (`DASHBOARD_PASSWORD`) se mantiene como acceso del propietario. Justificación: el gate debe pasar en local sin cuentas de pago obligatorias y sin romper el acceso existente.
- 2027-01-01: planes Gratis 0 USD (2 alertas/día), Pro 9 USD/mes (25/día), Negocio 15 USD/mes (100/día) en `lib/plans.ts`; límite aplicado por suscriptor con `telegram_chat_id` y contador diario `alertUsage:<email>:<fecha>` en `app_meta`. Justificación: precios bajos y reversibles, sin cobrar hasta configurar Lemon Squeezy.
- 2027-01-01: suscripciones indexadas por email (`subscriptions`, migración 0003); el webhook mapea plan por `custom_data.plan`/nombre de variante y estado por evento. Se aceptan `order_created` y `subscription_*`; el resto responde 200 ignorado. Justificación: el email es el único identificador común entre checkout y panel.
- 2027-01-01: la landing en `/` muestra solo 5 gangas activas del almacén (sin vendedor ni ubicación) y contador de aciertos; el panel se movió a `/panel` con guard en página y APIs (se eliminó `middleware.ts`). Justificación: landing pública sin exponer datos personales (GRAY.md) y auth verificable por ruta.

## Fase 4 — Distribución
- 2027-01-01: digest diario a las 12:00 UTC con las 3 mejores gangas activas por z-score robusto, descuento y margen (`lib/distribution.ts`, `lib/digest.ts`, `/api/cron/digest`); destino `TELEGRAM_CHANNEL_ID` con fallback `TELEGRAM_CHAT_ID`. Justificación: un post diario estable evita saturar el canal y reutiliza el orden ya calibrado.
- 2027-01-01: `/api/telegram/webhook` responde a `/start` con enlace de suscripción (checkout Pro si existe; si no `APP_URL/#precios`) y contador público de aciertos; exige `X-Telegram-Bot-Api-Secret-Token` cuando `TELEGRAM_WEBHOOK_SECRET` está definido. Justificación: enlace directo a pago o a planes, y webhook protegido sin costo.
- 2027-01-01: `TELEGRAM_API_BASE` permite apuntar el envío a un receptor local solo para pruebas del gate; el valor por defecto sigue siendo `https://api.telegram.org`. Justificación: validar la petición HTTP real sin token de Telegram (B-005).

## Fase 5 — Verticales
- 2027-01-01: verticales por `config/categories.yaml` con `yaml` (MIT, gratuita) y `lib/categories.ts`; la categoría del YAML tiene prioridad sobre la del adaptador y la heurística legacy (`inferCategory` queda como fallback). Justificación: añadir una vertical es solo editar YAML, sin tocar código.
- 2027-01-01: `zones` vacío = todas las zonas; `GLOBAL` es una zona válida para anuncios sin ubicación (no un comodín). `z_threshold` por categoría sobrescribe `DEAL_Z_THRESHOLD` en pipeline y seed. Justificación: evita falsos positivos entre países y permite calibrar cada vertical por separado.
- 2027-01-01: migración `0004_categories.sql` mueve todos los anuncios existentes a `tech` (primera categoría) y fija el default de la columna. `next.config.ts` incluye `./config/**` en `outputFileTracingIncludes`. Justificación: los datos actuales son de tecnología y el YAML debe viajar en el bundle de Vercel.

## Fase 6 — Despliegue
- 2027-01-01: `vercel.json` fija scan cada 10 minutos (`*/10 * * * *`) y digest diario a las 12:00 UTC (`0 12 * * *`). Los deploys anónimos no admiten crons, así que se usó un deploy temporal con config local sin crons (`/tmp/mh-vercel-nocrons.json`) solo para verificar la URL pública; los crons quedan para el deploy autenticado. Justificación: cumplir el horario pedido sin falsear el deploy de producción.
- 2027-01-01: se documenta que Vercel Hobby limita los crons a una vez al día; alternativa gratuita = GitHub Actions o cron-job.org llamando a `/api/cron/scan` cada 10 min con `CRON_SECRET`. Justificación: ninguna dependencia de pago sin alternativa gratuita (regla dura).
- 2027-01-01: sin `VERCEL_TOKEN`/login ni `TELEGRAM_BOT_TOKEN` no se ejecuta deploy de producción ni alerta real; se registran como B-004/B-005 con pasos exactos para desbloquear. Justificación: no inventar credenciales ni marcar como verificado lo que no se vio.

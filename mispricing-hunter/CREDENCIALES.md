# CREDENCIALES.md — secretos de GitHub Actions

Lista exacta de secretos que usan los workflows de la raíz (`.github/workflows/cron.yml`).
No contiene valores reales: cada valor se introduce a mano en GitHub.

## Dónde se configuran

1. Abrir el repositorio en GitHub.
2. Ir a **Settings → Secrets and variables → Actions**.
3. En la pestaña **Secrets**, pulsar **New repository secret** para cada uno.
4. Guardar con el nombre exacto (mayúsculas y guion bajo incluidos).

No crear *environment secrets* ni *variables*: los workflows leen `secrets.APP_URL` y `secrets.CRON_SECRET`.

## Secretos necesarios

| Secreto | Para qué sirve | Ejemplo de valor (no real) |
| --- | --- | --- |
| `APP_URL` | URL pública de la app desplegada. El workflow le añade `/api/cron/scan` o `/api/cron/digest`. Sin barra final. | `https://tu-dominio.example` |
| `CRON_SECRET` | Secreto compartido con la app. El workflow lo envía como `Authorization: Bearer <CRON_SECRET>` y la app lo compara con su variable `CRON_SECRET`. | cadena aleatoria de 64 hex |

`ci.yml` no usa secretos.

## Cómo generar el CRON_SECRET

Generar una cadena aleatoria de 32 bytes en hexadecimal (64 caracteres). Cualquiera de estas opciones sirve:

```bash
openssl rand -hex 32
```

```bash
python3 -c "import secrets; print(secrets.token_hex(32))"
```

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Reglas:

- Usar el mismo valor en el secreto `CRON_SECRET` de GitHub Actions y en la variable de entorno `CRON_SECRET` de la app (por ejemplo, en Vercel o en `.env.local`).
- No reutilizar contraseñas ni tokens de otros servicios.
- No escribir el valor en el repositorio, en issues ni en chats.
- Si se filtra, generar uno nuevo y actualizarlo en ambos sitios a la vez.

## Estado actual (2027-01-01)

Repositorio: `ceoxander/token-radar-01` (rama `main`, tras el merge fast-forward del 2027-01-01). Configurados con `gh secret set`:

| Secreto | Estado | Nota |
| --- | --- | --- |
| `CRON_SECRET` | configurado (regenerado 2027-01-01) | 64 hex; mismo valor en el secreto de GitHub y en la variable `CRON_SECRET` de Vercel (producción). Valor oculto; no se registra aquí. |
| `APP_URL` | configurado (producción) | `https://mispricing-hunter.vercel.app` — deploy de producción en Vercel (plan Hobby). **Sustituir** con `gh secret set APP_URL --body "<url>"` si se añade un dominio propio. |

## Variables de la app en Vercel (producción, 2027-01-01)

Proyecto `mispricing-hunter` (equipo `xander-acba`). Configuradas con `vercel env add`:

| Variable | Valor / nota |
| --- | --- |
| `APP_URL` | `https://mispricing-hunter.vercel.app` |
| `CRON_SECRET` | 64 hex, igual que el secreto de GitHub Actions. |
| `AUTH_SECRET` | 24 bytes hex, para firmar cookies del modo demo. |
| `SUPABASE_URL` | `https://ujmwgvppkscduppcjftm.supabase.co` (proyecto nuevo, 2027-01-01). |
| `SUPABASE_ANON_KEY` | Publishable key (`sb_publishable_…`) del proyecto. Solo se usa en el servidor para Supabase Auth. Valor oculto. |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key (`sb_secret_…`) del proyecto. Solo servidor; activa `mode=supabase` (datos reales). Valor oculto; también en `.env.local` (ignorado). |
| `TELEGRAM_BOT_TOKEN` | Token del bot `@misprices_hunter_bot` (BotFather). Valor oculto; también en `.env.local` (ignorado). |
| `TELEGRAM_CHAT_ID` | Chat de destino del bot y del digest (no hay `TELEGRAM_CHANNEL_ID`). Valor oculto; también en `.env.local` (ignorado). |
| `TELEGRAM_WEBHOOK_SECRET` | 16 bytes hex (`openssl rand -hex 16`). Se envía como `secret_token` en `setWebhook` y se exige en el header `X-Telegram-Bot-Api-Secret-Token` de `POST /api/telegram/webhook`. Valor oculto; también en `.env.local` (ignorado). |

Faltan (opcionales hasta tener credenciales): `TELEGRAM_CHANNEL_ID`, `DASHBOARD_USER`, `DASHBOARD_PASSWORD`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PAYMENT_LINK_PRO`, `STRIPE_PAYMENT_LINK_BUSINESS`. (Lemon Squeezy ya no admite cuentas nuevas; se migró a Stripe el 2027-01-01.)

Telegram (2027-01-01): webhook registrado en `https://mispricing-hunter.vercel.app/api/telegram/webhook` con `allowed_updates=["message"]`; `getWebhookInfo` confirma URL y `pending_update_count: 0`. El digest usa `TELEGRAM_CHANNEL_ID` si existe; si no, `TELEGRAM_CHAT_ID`.

Migraciones Supabase aplicadas (SQL Editor, 2027-01-01): `0001_init.sql`, `0002_calibration.sql`, `0003_subscriptions.sql` y `0004_categories.sql`, en orden. Verificado por REST: existen `listings`, `price_points`, `purchases`, `subscriptions` y las columnas `zone` y `robust_z`.

## Si falta un secreto

El workflow de cron falla con un mensaje explícito:

- `Falta el secreto APP_URL en Settings > Secrets and variables > Actions`
- `Falta el secreto CRON_SECRET en Settings > Secrets and variables > Actions`

## Relación con la app

La app acepta el cron con `Authorization: Bearer <CRON_SECRET>` (ver `app/api/cron/scan/route.ts` y `app/api/cron/digest/route.ts`). Si `CRON_SECRET` está vacío en producción, la app responde 401 a las llamadas del cron.

## Otros secretos de la app (no son de Actions)

Las demás variables de la app (Supabase, Telegram, Stripe, `DASHBOARD_PASSWORD`, etc.) se configuran en el panel del hosting (Vercel) o en `.env.local`. Están listadas en `.env.example` y en el README. No hace falta cargarlas en GitHub Actions.

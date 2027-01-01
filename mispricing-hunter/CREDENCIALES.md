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
| `CRON_SECRET` | configurado | 64 hex; solo se registran los 4 primeros caracteres (`3702`). |
| `APP_URL` | configurado (temporal, caducado) | `https://rushing-kazoo-eb5xfw2.tmp.now` — deploy anónimo temporal de Vercel (`mode=demo`). Ya caducó: `/api/health` responde HTTP 307 → `https://vercel.com/deployment-expired`. **Hay que sustituirlo** por la URL de producción con `gh secret set APP_URL --body "<url>"` cuando exista el deploy real. El cron no está verificado hasta entonces. |

## Si falta un secreto

El workflow de cron falla con un mensaje explícito:

- `Falta el secreto APP_URL en Settings > Secrets and variables > Actions`
- `Falta el secreto CRON_SECRET en Settings > Secrets and variables > Actions`

## Relación con la app

La app acepta el cron con `Authorization: Bearer <CRON_SECRET>` (ver `app/api/cron/scan/route.ts` y `app/api/cron/digest/route.ts`). Si `CRON_SECRET` está vacío en producción, la app responde 401 a las llamadas del cron.

## Otros secretos de la app (no son de Actions)

Las demás variables de la app (Supabase, Telegram, Lemon Squeezy, `DASHBOARD_PASSWORD`, etc.) se configuran en el panel del hosting (Vercel) o en `.env.local`. Están listadas en `.env.example` y en el README. No hace falta cargarlas en GitHub Actions.

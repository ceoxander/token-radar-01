# Misprice Hunter

Detector de anuncios por debajo del precio de mercado. Recolecta listados públicos de MercadoLibre, Wallapop y eBay (y Facebook Marketplace de forma opcional), normaliza precio, modelo, categoría, zona, ubicación y reputación del vendedor, y avisa por Telegram cuando un anuncio está **muy por debajo de la mediana de su modelo y zona (z-score robusto ≥ 3 por defecto) en los últimos 30 días** y el vendedor tiene reputación aceptable.

Incluye una landing pública en `/` con copy en español, demo de 5 gangas y planes; y un panel privado en `/panel` con auth (Supabase Auth o modo demo local), tabla ordenable, filtros, histórico de precios por modelo, gráfico por modelo, botón **Comprar** y registro de **P&L** para medir el acierto real. Las suscripciones se activan con el webhook firmado de Stripe y cada plan tiene un límite diario de alertas.

Stack: Next.js 15 + TypeScript + Tailwind CSS v4 + Supabase (Postgres) + cron de Vercel + Telegram Bot API + Cheerio. Sin dependencias de pago.

> Antes de operar comercialmente, lee [GRAY.md](./GRAY.md): explica qué es scraping de datos públicos, dónde está la zona gris legal (ToS, reventa de datos, bloqueos) y cómo monetizar.

---

## Arranque rápido (modo demo, sin credenciales)

```bash
cd mispricing-hunter
cp .env.example .env.local   # todo vacío = modo demo
npm install
npm run dev
```

Abre <http://localhost:3000>. Sin credenciales de Supabase la app arranca en **modo demo**:

- Carga datos semilla deterministas en memoria: 10 modelos (≥5 exigidos), 30 días de historial de precios por modelo y zona (MX/ES/US), ~50 anuncios, ~15 gangas y varios anuncios "cebo" con reputación baja que no se marcan como ganga.
- Los datos demo están en **USD** y son sintéticos; los enlaces llevan a la búsqueda real del modelo en cada marketplace.
- Las compras y el P&L viven en memoria: se pierden al reiniciar el servidor.
- No se envían alertas de Telegram con datos sintéticos.

El botón **Escanear ahora** ejecuta el pipeline real: intenta las fuentes configuradas en `SCRAPER_SOURCES`, puntúa los anuncios y guarda el resumen del escaneo. Si un marketplace bloquea la petición, el escaneo sigue con las demás y muestra el motivo en el resumen.

### Comprobaciones

```bash
npm run typecheck
npm run build
npm test            # node:test + tsx (38 tests: parseo, fixtures, idempotencia, calibración, auth/planes/webhook, distribución, categorías YAML)
npm run evaluate    # precisión, falsos positivos y cobertura sobre los datos guardados
```

`npm run evaluate` lee el almacén activo (Supabase si hay credenciales; datos semilla en modo demo), barre umbrales de z, imprime precisión / falsos positivos / cobertura y añade una fila a `TELEMETRY.md`. Sale con código 1 si la precisión del umbral por defecto baja de 0.5.

Resultado con los datos semilla del 2027-01-01 (10 modelos, 50 anuncios, 15 gangas verdaderas):

| z | Marcados | TP | FP | Precisión | Tasa FP | Cobertura |
| --- | --- | --- | --- | --- | --- | --- |
| 1.00 | 16 | 15 | 1 | 0.938 | 0.029 | 1.000 |
| 2.00 | 15 | 15 | 0 | 1.000 | 0.000 | 1.000 |
| **3.00** | 15 | 15 | 0 | **1.000** | 0.000 | **1.000** |

La etiqueta de verdad de la evaluación es la regla anterior: descuento ≥ 35% frente a la mediana del modelo/zona y vendedor con reputación aceptable.

---

## Cómo funciona

1. **Recolecta** listados públicos con Cheerio o con la API oficial de respaldo:
   - MercadoLibre: HTML de `listado.mercadolibre.com.mx/<búsqueda>`; respaldo `api.mercadolibre.com` con `MELI_ACCESS_TOKEN`.
   - Wallapop: JSON del buscador web (`api.wallapop.com/api/v3/general/search`); respaldo HTML con JSON embebido.
   - eBay: HTML de `www.ebay.<dominio>/sch/`; respaldo Browse API (`EBAY_ACCESS_TOKEN` o `EBAY_CLIENT_ID` + `EBAY_CLIENT_SECRET`).
   - Vinted: HTML público de `www.vinted.es/catalog?search_text=…` (zona ES, moneda EUR). La reputación del vendedor no está en el catálogo: se lee de la página del anuncio solo para los candidatos claros (z ≥ umbral, máximo 5 por escaneo) y se vuelve a puntuar.
   - FB Marketplace: **desactivado por defecto** (`ENABLE_FB_MARKETPLACE=false`). Requiere sesión y su ToS prohíbe el scraping.
   - `demo`: solo existe en modo demo; es el seed local.
2. **Normaliza** (`lib/normalize.ts`, `lib/zone.ts`): precio a número (admite `$1.299,00`, `299 €`, `1,299.00 USD`), título sin frases de marketing, clave de modelo (primeras 5 palabras significativas: `"iPhone 13 128GB como nuevo"` → `iphone 13 128 gb`), categoría, zona normalizada (`MX`, `ES`, `US`… o `GLOBAL`), ubicación y reputación 0-100.
3. **Filtra y deduplica** (`lib/quality.ts`, `lib/dedupe.ts`): descarta accesorios (`funda`, `estuche`, `cargador`…), `"para partes"`, lotes y `"envío no incluido"`. Deduplica por id externo y por similitud de título (Jaccard ≥ 0.92) + precio (±2%) dentro de la misma fuente, modelo y zona.
4. **Puntúa** (`lib/scoring.ts`): calcula mediana y **MAD** del mismo `modelKey` + moneda + zona en los últimos 30 días (`MEDIAN_WINDOW_DAYS`) y el **z-score robusto** `0.6745 × (mediana − precio) / escala` (escala = MAD o 5% de la mediana si MAD = 0). Marca **ganga** si:
   - `z robusto >= DEAL_Z_THRESHOLD` (3.0 por defecto, calibrado con `npm run evaluate`),
   - hay al menos `3` muestras (`MIN_MODEL_OBSERVATIONS`),
   - el vendedor tiene reputación `>= 70` (`MIN_SELLER_REPUTATION`),
   - el anuncio pasó el filtro de calidad.
   - `margen estimado = mediana × (1 − comisión de reventa) − precio` (`RESALE_FEE_PCT=0.13` por defecto). El margen bruto también se guarda. `discountPct` y `robustZ` quedan en el anuncio para el panel.
5. **Alerta por Telegram** (`lib/telegram.ts`): enlace directo, precio, mediana, margen estimado, fuente, vendedor y ubicación. Cada anuncio se alerta una vez (`alerted_at`); máximo 10 alertas por escaneo.
6. **Panel privado** (`components/Dashboard.tsx`): KPIs, tabla ordenable por columna, filtros (texto, fuente, categoría, solo gangas), clic en un título o barra para ver el histórico del modelo, gráfico SVG de precio medio diario con línea de mediana.
7. **Comprar y P&L**: el botón *Comprar* registra la compra (precio, costos extra, notas) y marca el anuncio como comprado. En *Compras y P&L* se marca como vendida indicando el precio de venta; la ganancia realizada descuenta la comisión de reventa y calcula el ROI.
8. **Robustez** (`lib/http.ts`, `lib/rateLimit.ts`, `lib/robots.ts`, `src/scrapers/`):
   - reintentos con backoff exponencial + jitter (500 ms, 1 s, 2 s…), respeta `Retry-After` en 429;
   - rotación de 6 user-agents de navegador real;
   - caché de 10 minutos en memoria y en Supabase (`scrape_cache`);
   - límite de 1 petición cada 2 s por dominio (cola por host);
   - si una fuente bloquea (401/403/451/verificación), se cortan las búsquedas restantes de esa fuente en ese escaneo;
   - comprobación opcional de `robots.txt` con `RESPECT_ROBOTS=true`;
   - no se evaden logins, CAPTCHAs ni verificaciones.
9. **Persistencia y telemetría** (`lib/store/`, `src/scrapers/telemetry.ts`): Supabase si hay credenciales; si no, memoria (demo). La migración SQL deja RLS activado sin políticas públicas: solo la service role key del servidor accede.

---

## Estructura

```
mispricing-hunter/
├── app/
│   ├── page.tsx                     # landing pública (5 gangas, contador, planes)
│   ├── panel/page.tsx               # panel privado (requiere sesión o Basic Auth)
│   ├── login/page.tsx               # alta / inicio de sesión
│   ├── layout.tsx / globals.css
│   └── api/
│       ├── auth/signup|login|logout|me/route.ts
│       ├── webhooks/lemonsqueezy/route.ts  # webhook firmado (200/401)
│       ├── telegram/webhook/route.ts       # /start con enlace de suscripción
│       ├── cron/digest/route.ts            # digest diario al canal (3 gangas)
│       ├── dashboard/route.ts       # GET datos del panel
│       ├── history/route.ts         # GET histórico por modelo
│       ├── purchases/route.ts       # POST registrar compra
│       ├── purchases/[id]/route.ts  # PATCH vender / cancelar / reabrir
│       ├── scan/route.ts            # POST escaneo manual (panel)
│       └── cron/scan/route.ts       # GET cron (CRON_SECRET)
├── components/
│   ├── Dashboard.tsx
│   ├── AuthForm.tsx
│   ├── ModelBars.tsx
│   └── PriceChart.tsx
├── config/categories.yaml           # verticales por YAML: keywords, modelos, rango, zonas, z_threshold
├── src/scrapers/                    # Source { id, label, fetch, parse }: mercadolibre, wallapop, ebay, vinted, fbmarketplace + telemetría
├── tests/                           # node:test + fixtures HTML (MercadoLibre, eBay, Vinted)
├── lib/
│   ├── config.ts                    # variables de entorno con valores por defecto
│   ├── types.ts
│   ├── normalize.ts                 # precios, títulos, modelo, categoría
│   ├── zone.ts / quality.ts / dedupe.ts
│   ├── categories.ts                # parseo/carga del YAML de verticales y resolución de categoría
│   ├── scoring.ts                   # mediana, MAD, z robusto y ganga
│   ├── auth.ts / session.ts         # sesión Supabase o demo, cookie HMAC, Basic Auth
│   ├── plans.ts                     # planes y límite diario de alertas
│   ├── lemonsqueezy.ts              # firma HMAC y eventos del webhook
│   ├── public.ts                    # datos públicos de la landing y contador de aciertos
│   ├── distribution.ts              # digest diario, respuesta /start y contador
│   ├── digest.ts                    # ejecutor del digest al canal de Telegram
│   ├── pipeline.ts                  # orquestador del escaneo
│   ├── dashboard.ts                 # agregados del panel
│   ├── pnl.ts                       # ganancia realizada / esperada
│   ├── http.ts / rateLimit.ts / robots.ts
│   ├── telegram.ts
│   ├── seed.ts                      # datos demo deterministas
│   └── store/                       # memory.ts (demo) y supabase.ts (producción)
├── supabase/migrations/0001_init.sql
├── supabase/migrations/0002_calibration.sql
├── supabase/migrations/0003_subscriptions.sql
├── supabase/migrations/0004_categories.sql
├── vercel.json                      # crons: scan */10 min y digest diario 12:00 UTC
├── .env.example
├── GRAY.md
└── package.json
```

---

## Variables de entorno

Copia `.env.example` a `.env.local` (local) o configúralas en Vercel.

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `SUPABASE_URL` | No (demo) | URL del proyecto Supabase. Sin ella y sin la key, modo demo. |
| `SUPABASE_SERVICE_ROLE_KEY` | No (demo) | Service role key. Solo servidor; nunca `NEXT_PUBLIC_`. |
| `SUPABASE_ANON_KEY` | No (demo) | Necesaria para Supabase Auth (login/registro). Sin ella, el panel usa auth demo local. |
| `AUTH_SECRET` | Recomendada en producción | Secreto para firmar cookies de sesión del modo demo. |
| `DASHBOARD_USER` / `DASHBOARD_PASSWORD` | Opcional | HTTP Basic Auth del propietario para `/panel` y sus APIs (acceso alternativo). |
| `STRIPE_WEBHOOK_SECRET` | Para pagos | Signing secret del webhook (`whsec_…`); se valida `Stripe-Signature` (HMAC-SHA256) y se responde 401 a firma inválida. |
| `STRIPE_PAYMENT_LINK_PRO` / `STRIPE_PAYMENT_LINK_BUSINESS` | Para pagos | URLs de Payment Link de cada plan (o `STRIPE_PAYMENT_LINK` común). |
| `CRON_SECRET` | Sí en producción | Vercel lo envía como `Authorization: Bearer <CRON_SECRET>` al cron. |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Para alertas | Token de @BotFather y chat del propietario (el bot debe estar dentro). |
| `TELEGRAM_CHANNEL_ID` | Para el digest | Canal (por ejemplo `@mi_canal` o `-100…`) donde se publica el digest diario; si falta usa `TELEGRAM_CHAT_ID`. |
| `TELEGRAM_WEBHOOK_SECRET` | Recomendada en producción | Secreto del webhook de Telegram (`X-Telegram-Bot-Api-Secret-Token`); 401 si no coincide. |
| `APP_URL` | Para `/start` | URL pública usada en el enlace de suscripción cuando no hay checkout configurado. |
| `MEDIAN_WINDOW_DAYS` | No (`30`) | Ventana de la mediana. |
| `DEAL_Z_THRESHOLD` | No (`3.0`) | Umbral de z-score robusto global para marcar ganga; una categoría del YAML puede sobrescribirlo con `z_threshold`. Calibrado con `npm run evaluate`. |
| `DEAL_DISCOUNT_THRESHOLD` | No (`0.35`) | Descuento de referencia usado como etiqueta de verdad en la evaluación. |
| `CATEGORIES_FILE` | No (`config/categories.yaml`) | Ruta alternativa del YAML de verticales. |
| `SCRAPER_PROXY_URL` | No | Proxy HTTP opcional para las peticiones del scraper. |
| `MIN_SELLER_REPUTATION` | No (`70`) | Reputación mínima del vendedor. |
| `MIN_MODEL_OBSERVATIONS` | No (`3`) | Muestras mínimas del modelo. |
| `RESALE_FEE_PCT` | No (`0.13`) | Comisión estimada al revender. |
| `SCRAPER_SOURCES` | No | Lista separada por comas: `mercadolibre,wallapop,ebay,vinted` (y `fbmarketplace` si la activas). |
| `SCRAPE_QUERIES` | No | Búsquedas separadas por comas. |
| `MELI_SITE` | No (`MLM`) | `MLM`, `MLA`, `MCO`, `MLC`, `MLU`, `MPE`, `MLB`. |
| `EBAY_DOMAIN` | No (`ebay.com`) | `ebay.com`, `ebay.es`, `ebay.com.mx`, etc. |
| `WALLAPOP_LAT` / `WALLAPOP_LNG` / `WALLAPOP_RADIUS` | No | Centro y radio de búsqueda de Wallapop (por defecto Madrid, 50 km). |
| `ENABLE_FB_MARKETPLACE` | No (`false`) | Activa el intento de FB Marketplace (solo HTML público, sin login). |
| `RESPECT_ROBOTS` | No (`false`) | Si es `true`, bloquea URLs prohibidas por robots.txt. |
| `MELI_ACCESS_TOKEN` | Respaldo ML | Token de la API oficial de MercadoLibre. |
| `EBAY_ACCESS_TOKEN` o `EBAY_CLIENT_ID` + `EBAY_CLIENT_SECRET` | Respaldo eBay | Credenciales del Browse API. |
| `CACHE_TTL_MINUTES` | No (`10`) | TTL de la caché HTTP. |
| `DOMAIN_RATE_LIMIT_MS` | No (`2000`) | Intervalo mínimo entre peticiones al mismo dominio. |
| `HTTP_MAX_RETRIES` / `HTTP_TIMEOUT_MS` | No (`3` / `15000`) | Reintentos y timeout por petición. |
| `MAX_RESULTS_PER_SOURCE` | No (`30`) | Máximo de anuncios por fuente y búsqueda. |

---

## Activar Supabase (producción)

1. Crea un proyecto gratuito en <https://supabase.com>.
2. Abre **SQL Editor** y ejecuta en orden `supabase/migrations/0001_init.sql`, `supabase/migrations/0002_calibration.sql` y `supabase/migrations/0003_subscriptions.sql` (también sirve `supabase db push` si usas la CLI).
3. En **Project Settings → API** copia `Project URL` y `service_role` key.
4. Añade a `.env.local` o a Vercel:
   ```bash
   SUPABASE_URL=https://tu-proyecto.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=...
   ```
5. Reinicia (o vuelve a desplegar). El panel mostrará la insignia **Supabase** en lugar de **Modo demo**. Ya no se cargan datos semilla: los modelos necesitan al menos `MIN_MODEL_OBSERVATIONS` observaciones en 30 días para calcular mediana. Las primeras ejecuciones llenan el historial; a partir de ahí aparecen las gangas.

La migración incluye RLS activado sin políticas: la `anon key` no puede leer nada aunque se filtre; solo el servidor con la service role key accede.

---

## Activar Telegram

1. Habla con [@BotFather](https://t.me/BotFather), crea un bot con `/newbot` y copia el token.
2. Consigue el `chat_id`:
   - Chat privado: envía un mensaje al bot y abre `https://api.telegram.org/bot<TOKEN>/getUpdates`; busca `"chat":{"id":...}`.
   - Canal: añade el bot como administrador y usa el id del canal (`-100...`), o reenvía un mensaje del canal al bot y lee `getUpdates`.
3. Define `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID`.
4. Prueba con el botón **Escanear ahora** o con el cron. El resumen del escaneo indica cuántas alertas se enviaron o el motivo por el que se omitieron.

Formato de alerta: descuento, título, precio, mediana y muestras, margen estimado (bruto y con comisión), fuente, vendedor, reputación, ubicación y enlace directo.

---

## Deploy en Vercel

1. Sube el repositorio a GitHub (o usa `vercel` CLI con `VERCEL_TOKEN`).
2. En [vercel.com/new](https://vercel.com/new) importa el repo. Si `mispricing-hunter` está dentro de otro repo, define **Root Directory** = `mispricing-hunter`. Framework: Next.js (detectado automáticamente).
3. Ejecuta las migraciones SQL en Supabase SQL Editor en orden: `supabase/migrations/0001_init.sql`, `0002_calibration.sql`, `0003_subscriptions.sql` y `0004_categories.sql`.
4. En **Settings → Environment Variables** carga (producción):
   - **Datos y auth:** `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `AUTH_SECRET` (`openssl rand -hex 24`), `APP_URL` (tu dominio final).
   - **Panel (opcional):** `DASHBOARD_USER`, `DASHBOARD_PASSWORD` (acceso Basic Auth del propietario).
   - **Cron:** `CRON_SECRET` (`openssl rand -hex 24`).
   - **Telegram:** `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_CHANNEL_ID`, `TELEGRAM_WEBHOOK_SECRET` (`openssl rand -hex 24`).
   - **Pagos:** `STRIPE_WEBHOOK_SECRET`, `STRIPE_PAYMENT_LINK_PRO`, `STRIPE_PAYMENT_LINK_BUSINESS`.
   - **Scraping:** `SCRAPE_QUERIES`, opcional `MELI_ACCESS_TOKEN`, `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`, `EBAY_ACCESS_TOKEN`, `SCRAPER_PROXY_URL`.
   - **Verticales:** `CATEGORIES_FILE` solo si usas otra ruta; por defecto `config/categories.yaml` viaja en el bundle (`outputFileTracingIncludes`).
5. Deploy (`vercel --prod` o push a `main`). Sin `VERCEL_TOKEN`/login se puede crear un deploy temporal anónimo con `npx vercel deploy --temporary --yes --local-config <json sin crons>`: expira en ~1 hora, va en modo demo y no admite crons ni variables.
6. **Dominio:** Settings → Domains → añade tu dominio y apunta el DNS (A/CNAME) como indique Vercel. Actualiza `APP_URL` con ese dominio.
7. **Crons (`vercel.json`):**
   - `/api/cron/scan` cada 10 minutos (`*/10 * * * *`).
   - `/api/cron/digest` diario a las 12:00 UTC (`0 12 * * *`).
   - Vercel Cron envía `Authorization: Bearer <CRON_SECRET>` automáticamente si `CRON_SECRET` está definido.
   - **Plan Hobby:** Vercel limita los crons a una vez al día. Para cada 10 minutos usa Vercel Pro (~20 USD/mes) o una alternativa gratuita que llame cada 10 minutos con `curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://tu-dominio/api/cron/scan` (GitHub Actions programado o cron-job.org), dejando el cron diario de Vercel como respaldo.
8. **Webhook de Telegram:** `curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" -d "url=https://tu-dominio/api/telegram/webhook&secret_token=$TELEGRAM_WEBHOOK_SECRET"`.
9. **Webhook de Stripe:** apunta a `https://tu-dominio/api/webhooks/stripe` con los eventos `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` y `customer.subscription.deleted`.
10. **Verificación post-deploy:**
    ```bash
    curl -fsS https://tu-dominio/api/health
    curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://tu-dominio/api/cron/scan
    curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://tu-dominio/api/cron/digest
    ```
    Revisa que `/` devuelva 200, `/panel` redirija a `/login`, el resumen del scan marque las fuentes y el digest aparezca en el canal. El botón **Escanear ahora** del panel sirve para disparos manuales.

### Notas de operación

- Los marketplaces bloquean con frecuencia IPs de datacenter (Vercel, AWS): verás `HTTP 403`, verificación de cuenta o HTML sin anuncios en el resumen. Cada adaptador intenta el respaldo a API oficial si hay credenciales. Si ambos fallan, la fuente se omite y el escaneo continúa.
- Los selectores HTML cambian: si una fuente devuelve 0 anuncios durante varios días, revisa su adaptador en `src/scrapers/`.
- La caché HTTP evita repetir la misma búsqueda dentro de los 10 minutos.
- El panel exige sesión (Supabase Auth o auth demo local) o Basic Auth si defines `DASHBOARD_PASSWORD`. En producción configura `SUPABASE_ANON_KEY` y `AUTH_SECRET`.
- Planes y límites diarios de alertas en `lib/plans.ts`: Gratis `0 USD` (2 alertas/día), Pro `9 USD/mes` (25/día), Negocio `15 USD/mes` (100/día). El límite se aplica por suscriptor con `telegram_chat_id` activo y contador diario en `app_meta` (`alertUsage:<email>:<fecha>`).

### Pagos con Stripe

Lemon Squeezy dejó de aceptar cuentas nuevas (anuncio del 2026-11-16) y cierra el 2027-03-31; la pasarela es ahora **Stripe** (Payment Links + webhook). No hace falta el SDK de Stripe: la firma se verifica con `node:crypto`.

1. Crea los productos recurrentes `Pro` (9 USD/mes) y `Negocio` (15 USD/mes) y sus Payment Links en el panel de Stripe; guarda las URLs en `STRIPE_PAYMENT_LINK_PRO` y `STRIPE_PAYMENT_LINK_BUSINESS`.
2. Configura el webhook en Stripe apuntando a `https://<tu-dominio>/api/webhooks/stripe` con los eventos `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` y `customer.subscription.deleted`.
3. Copia el signing secret (`whsec_…`) a `STRIPE_WEBHOOK_SECRET`. El endpoint verifica `Stripe-Signature = t=<ts>,v1=hex(HMAC_SHA256("<ts>.<cuerpo>", secret))` con tolerancia de 5 minutos; responde `200` con firma válida y `401` con firma inválida.
4. El plan se deduce del importe del pago (900 = `pro`, 1500 = `business`) o de `metadata.plan`; el email llega en `checkout.session.completed` y los eventos de suscripción se asocian por el id de suscripción guardado.
5. Ejecuta las migraciones `0001`, `0002`, `0003` y `0004` en orden en Supabase SQL Editor.

### Categorías (verticales) por YAML

Las categorías se definen en `config/categories.yaml`; no hay lógica por categoría en el código:

```yaml
categories:
  - id: tech
    name: Tecnología
    enabled: true
    keywords: [iphone, macbook, playstation, rtx]
    models: [iphone, macbook]
    price_range: { min: 20, max: 8000 }
    zones: [MX, ES, US, GLOBAL]
    z_threshold: 3.0
```

- `lib/categories.ts` parsea el YAML (`yaml`, gratuito), carga el archivo activo y resuelve la categoría de cada anuncio por palabras clave/modelo, rango de precio y zona (las palabras clave vacías actúan como comodín).
- El scoring usa `z_threshold` de la categoría si existe; si es `null`, usa `DEAL_Z_THRESHOLD`.
- Para añadir una vertical nueva: agrega un bloque en `config/categories.yaml` y redespliega. No hace falta tocar código (test `gate F5` en `tests/categories.test.ts`).
- `next.config.ts` incluye `./config/**` en `outputFileTracingIncludes` para que el YAML viaje en las funciones de Vercel.
- La migración `0004_categories.sql` mueve los datos existentes a la primera categoría (`tech`).

### Distribución en Telegram

- **Canal y digest diario:** define `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID` y `CRON_SECRET`. Vercel ejecuta `GET /api/cron/digest` a las 12:00 UTC (`0 12 * * *`) y publica las 3 mejores gangas activas ordenadas por z-score robusto, con precio, mediana, descuento, margen estimado, fuente, zona y el contador público de aciertos.
- **Webhook `/start`:** registra el webhook con `setWebhook` de Telegram apuntando a `https://<tu-dominio>/api/telegram/webhook` y `secret_token` = `TELEGRAM_WEBHOOK_SECRET`. Cada `/start` responde al chat con el enlace de suscripción (checkout de Pro si está configurado o `APP_URL/#precios`) y el contador público de aciertos.
- **Contador público de aciertos:** se calcula desde compras cerradas (`status = sold`): operaciones cerradas, operaciones con ganancia y P&L realizado en USD. Se muestra en la landing, en el digest y en `/start`.

---

## API

| Método | Ruta | Auth | Uso |
| --- | --- | --- | --- |
| GET | `/` | Público | Landing: 5 gangas, contador de aciertos y planes |
| GET | `/login` | Público | Alta / inicio de sesión (redirige a `/panel` si hay sesión) |
| GET | `/panel` | Sesión o Basic Auth | Panel (redirige a `/login` sin sesión) |
| POST | `/api/auth/signup` | Público | Alta con email y contraseña (`201`) |
| POST | `/api/auth/login` | Público | Inicio de sesión (`200`) |
| POST | `/api/auth/logout` | Público | Cierra sesión |
| GET | `/api/auth/me` | Sesión | Usuario, plan y modo de auth (`401` sin sesión) |
| POST | `/api/webhooks/lemonsqueezy` | Firma `X-Signature` | Activa/actualiza suscripción (`200` firma válida, `401` inválida) |
| GET | `/api/dashboard` | Sesión o Basic Auth | Datos del panel |
| GET | `/api/history?model=...&currency=...` | Sesión o Basic Auth | Histórico diario + mediana |
| POST | `/api/purchases` | Sesión o Basic Auth | Registrar compra |
| PATCH | `/api/purchases/[id]` | Sesión o Basic Auth | `status` (`open`/`sold`/`cancelled`), `salePrice`, `extraCosts`, `notes` |
| POST | `/api/scan` | Sesión o Basic Auth | Escaneo manual |
| GET | `/api/cron/scan` | `Authorization: Bearer CRON_SECRET` | Escaneo programado |
| GET | `/api/cron/digest` | `Authorization: Bearer CRON_SECRET` | Digest diario con las 3 mejores gangas al canal |
| POST | `/api/telegram/webhook` | Secreto de Telegram (opcional) | `/start` responde con enlace de suscripción y contador; `401` con secreto inválido |

Ejemplo de compra:

```bash
curl -u admin:TU_PASSWORD -X POST http://localhost:3000/api/purchases \
  -H 'Content-Type: application/json' \
  -d '{"listingId":"ebay:123456789012","buyPrice":265,"extraCosts":15,"notes":"Envío asegurado"}'
```

---

## Modelo de datos

- `listings`: anuncio normalizado y puntuado (`median`, `sample_size`, `discount_pct`, `gross_margin`, `estimated_margin`, `is_deal`, `reputation_ok`, `status`, `alerted_at`).
- `price_points`: un punto por anuncio y día (`unique(listing_id, observed_day)`); alimenta medianas e histórico.
- `purchases`: compras, estado, precio de venta y notas; la ganancia se calcula en `lib/pnl.ts`.
- `scrape_cache`: respuestas HTTP cacheadas con caducidad.
- `app_meta`: `lastScanAt`, `lastScanSummary`, metadatos del seed.

---

## Legal y monetización

El análisis completo está en [GRAY.md](./GRAY.md): qué es scraping de datos públicos, dónde está la zona gris exactamente (ToS, derechos de autor, protección de datos, reventa), matriz de riesgo por fuente, plan de monetización (suscripción 5-15 USD/mes, canal premium, afiliados, venta de la herramienta) y checklist de cumplimiento. Resumen: esto **no es asesoría legal**; úsalo con tasa baja, sin evadir bloqueos, sin revender datos crudos ni datos personales, y empieza por las fuentes con API oficial (eBay Browse API, MercadoLibre API).

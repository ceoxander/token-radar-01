# PROGRESS.md — plan por fases, contratos y estado

Regla de trabajo: primero PLAN (5 líneas + tipos/contratos), después BUILD. Un commit por fase tras auditoría.

---

## FASE 0 — BASE

### Plan (5 líneas)
1. Añadir `tsx` (devDependency gratuita) y script `npm test` con `node:test`.
2. Crear `/api/health` público que devuelve `{ status: 'ok', mode, time, version }` sin tocar el middleware.
3. Añadir tests base de normalización y scoring para que el runner arranque en verde.
4. Ejecutar `npm install`, `npm run build`, `npm test` y `curl /api/health`.
5. Auditar el diff, registrar el gate en `TELEMETRY.md` y hacer el commit inicial.

### Contratos / tipos
```ts
// lib/types.ts
export interface HealthResponse {
  status: 'ok';
  mode: StoreMode;   // 'demo' | 'supabase'
  time: string;      // ISO-8601
  version: string;   // package.json version
}
```
Ruta: `GET /api/health` → 200 `application/json`; sin auth; `dynamic = 'force-dynamic'`.

### Estado
- [x] Plan escrito
- [x] Build (`npm run build` OK)
- [x] Gate (`npm test` 7/7, `/api/health` 200 `{status:"ok",mode:"demo",version:"1.0.0"}`)
- [x] Auditoría (revisados health route, middleware, package.json y tests; `/api/health` queda fuera de `isProtected`)
- [x] Commit inicial

---

## FASE 1 — FUENTES

### Plan (5 líneas)
1. Crear `src/scrapers/` con `Source { id, label, fetch, parse }` y mover ahí los 4 adaptadores.
2. `fetch` devuelve payload (`html`/`api`/`blocked`, latencia, notas) y `parse` es puro y testeable.
3. Fixtures HTML reales en `tests/fixtures` para MercadoLibre y eBay; tests de parseo y de fallo si cambia un selector.
4. Pipeline: idempotencia por id externo + punto diario, estado `degraded` por fuente (meta + panel), log por ejecución en `TELEMETRY.md`.
5. Proxy opcional por env (`SCRAPER_PROXY_URL`) con `undici` (gratuita); backoff con jitter ya existente; auditoría y commit.

### Contratos / tipos
```ts
// src/scrapers/types.ts
export interface SourceContext { query: string; maxResults: number; }
export interface SourcePayload {
  via: 'html' | 'api' | 'json-embed' | 'blocked';
  body: string;
  notes: string[];
  blocked: boolean;
  latencyMs: number;
}
export interface Source {
  id: SourceId;
  label: string;
  fetch(context: SourceContext): Promise<SourcePayload>;
  parse(payload: SourcePayload, context: SourceContext): RawListing[];
}
// app_meta: `sourceStatus:<id>` -> JSON { status: 'ok'|'degraded', items, at, latencyMs, message }
```

### Estado
- [x] Plan escrito
- [x] Build (`npm run build` OK)
- [x] Gate (16/16 tests; fixtures ML/eBay; selector roto → 0; idempotencia OK; fuente degradada visible)
- [x] Auditoría (revisados src/scrapers/*, pipeline, http, dashboard, tests y fixtures; sin restos de lib/sources)
- [x] Commit

---

## FASE 2 — CALIBRACIÓN

### Plan (5 líneas)
1. Añadir `zone`, `mad` y `robust_z` a tipos, almacenes y migración `0002`; agrupar mediana/MAD por modelo + moneda + zona.
2. Cambiar la regla de ganga a z-score robusto (`DEAL_Z_THRESHOLD`, por defecto calibrado) manteniendo reputación y muestras mínimas.
3. Dedupe por id externo + similitud de título/precio; filtro de accesorios, "para partes", lotes y envío no incluido.
4. Seed demo con ≥5 modelos, 30 días de historial y zonas; script `scripts/evaluate-calibration.ts` con precisión, FP y cobertura.
5. Script escribe cada corrida en `TELEMETRY.md`; calibrar umbral con los datos hasta precisión ≥ 0.5; auditoría y commit.

### Contratos / tipos
```ts
// lib/scoring.ts
export interface RobustStats { median: number; mad: number; scale: number; sampleSize: number; }
export function robustStats(prices: number[]): RobustStats | null;
export function robustZScore(median: number, mad: number, price: number): number;
// Listing añade: zone: string; mad: number | null; robustZ: number | null;
// PricePoint añade: zone: string;
// EvaluationReport { threshold, precision, falsePositives, falsePositiveRate, coverage, positives, flagged, truePositives, samples }
```

### Estado
- [x] Plan escrito
- [x] Build (`npm run build` OK)
- [x] Gate (precisión 1.000 ≥ 0.5; FP 0; cobertura 1.000; 21/21 tests; `npm run evaluate` exit 0)
- [x] Auditoría (revisados scoring, zone, quality, dedupe, seed, pipeline, stores, migración 0002, script y tests; dedupe solo dentro de misma fuente/modelo/zona y ±2% de precio)
- [x] Commit

---

## FASE 3 — PRODUCTO

### Plan (5 líneas)
1. Landing pública en `/` con copy en español, demo de 5 gangas del almacén activo, contador de aciertos y CTA de suscripción.
2. Mover el panel a `/panel`; auth con Supabase (email+contraseña) y fallback local de modo demo cuando no hay credenciales.
3. Tabla `subscriptions` + límites de alertas por plan (`free`, `pro`, `business`).
4. Webhook Lemon Squeezy con verificación HMAC SHA-256 (`X-Signature`), 200 válido / 401 inválido; checkout URL por env.
5. Gate: alta local completa, webhook válido 200 e inválido 401, build y auditoría; commit.

### Contratos / tipos
```ts
// lib/plans.ts
export type PlanId = 'free' | 'pro' | 'business';
export const PLAN_LIMITS: Record<PlanId, { alertsPerDay: number; label: string; priceUsd: number }>;
// lib/auth.ts: AuthUser { id: string; email: string; plan: PlanId }
// POST /api/webhooks/lemonsqueezy  header X-Signature = hex(HMAC_SHA256(rawBody, secret))
//   eventos: order_created, subscription_created, subscription_updated, subscription_cancelled
// /api/auth/signup, /api/auth/login, /api/auth/logout, GET /api/auth/me
```

### Estado
- [x] Plan escrito
- [x] Build (`npm run build` OK; 27/27 tests)
- [x] Gate (alta local 201+sesión; `/panel` 200 con cookie y 307→`/login` sin ella; `/api/dashboard` 401 sin auth; webhook firma válida 200 y plan Pro activado, firma inválida/ausente 401; landing `/` 200 con 5 gangas y planes; Basic Auth propietario 200)
- [x] Auditoría (revisados middleware eliminado, guards en rutas privadas, `lib/auth.ts` sin filtrar service key, landing sin vendedor/ubicación, webhook valida firma antes de parsear, cuotas por plan en pipeline)
- [x] Commit

---

## FASE 4 — DISTRIBUCIÓN

### Plan (5 líneas)
1. Digest diario con las 3 mejores gangas (orden por z robusto y margen) y post automático al canal de Telegram.
2. Webhook de Telegram `/api/telegram/webhook`: `/start` responde con enlace de suscripción y contador público de aciertos.
3. Cron `/api/cron/digest` con `CRON_SECRET` y horario diario en `vercel.json`.
4. Endpoint/plantilla de prueba para canal de prueba; contador público reutilizable en landing.
5. Tests de formato y del handler `/start`; intento real marcado bloqueado si no hay token; auditoría y commit.

### Contratos / tipos
```ts
// lib/distribution.ts
export function buildDailyDigest(deals: Listing[], stats: PublicHitStats, limit?: number): string;
export function buildStartReply(link: string, stats: PublicHitStats): string;
export interface PublicHitStats { soldCount: number; realizedPnl: number; dealsAlerted: number; }
// POST /api/telegram/webhook  Telegram Update { message: { chat: { id }, text } }
// GET  /api/cron/digest
```

### Estado
- [x] Plan escrito
- [x] Build (`npm run build` OK; 33/33 tests)
- [x] Gate (degradado por B-001: envío HTTP verificado contra receptor local de la API de Telegram con `TELEGRAM_API_BASE`; digest 200 con `CRON_SECRET` y 401 sin token, 3 gangas top capturadas en `chat_id=@misprice_test`; webhook `/start` 200 con enlace de suscripción y 401 con secreto inválido; contador público en landing, digest y `/start`)
- [x] Auditoría (revisados parseo de `/start`, secreto del webhook, auth de cron, fallback de chat `TELEGRAM_CHANNEL_ID||TELEGRAM_CHAT_ID`, digest sin datos sensibles y `TELEGRAM_API_BASE` documentado solo para pruebas)
- [x] Commit

---

## FASE 5 — VERTICALES

### Plan (5 líneas)
1. `config/categories.yaml` con categorías (id, nombre, keywords, modelos, rango de precio, zonas, umbral z, activa).
2. `lib/categories.ts` carga el YAML (paquete `yaml`, gratuito) y resuelve la categoría de cada anuncio por título/modelo/precio/zona.
3. Scoring usa el umbral z de la categoría si existe; migración `0003` mueve los datos actuales a la primera categoría (`tech`).
4. Incluir `config/**` en el trazado de Vercel (`outputFileTracingIncludes`).
5. Test de "añadir categoría nueva sin tocar código" con YAML en memoria; auditoría y commit.

### Contratos / tipos
```ts
// config/categories.yaml
// - id: tech | name | keywords: [] | models: [] | price_range: { min, max } | zones: [] | z_threshold | enabled
// lib/categories.ts
export interface CategoryConfig { id: string; name: string; keywords: string[]; models: string[]; priceMin: number; priceMax: number; zones: string[]; zThreshold: number | null; enabled: boolean; }
export function parseCategories(yamlText: string): CategoryConfig[];
export function resolveCategory(input: { title: string; modelKey: string; price: number; zone: string }, categories?: CategoryConfig[]): CategoryConfig | null;
```

### Estado
- [x] Plan escrito
- [x] Build (`npm run build` OK; 38/38 tests)
- [x] Gate (categoría nueva `camaras` añadida solo en YAML temporal con `CATEGORIES_FILE`: `resolveCategory` la elige para "Leica Q2" con z=2.5 y `tech` sigue para iPhone; datos semilla migrados a `tech`; `npm run evaluate` sigue con precisión 1.000)
- [x] Auditoría (revisados parseo tolerante, prioridad de zona/rango, prioridad del YAML sobre la categoría del adaptador, `z_threshold` aplicado en pipeline y seed, migración 0004 y trazado de `config/**`; corregido bug de `GLOBAL` como comodín de zona)
- [x] Commit

---

## FASE 6 — DESPLIEGUE

### Plan (5 líneas)
1. `vercel.json` con crons cada 10 minutos (`*/10 * * * *`) para scan y digest diario.
2. Revisar checklist de variables de producción y documentar comando de deploy/dominio en README.
3. Verificar build de producción y endpoints locales (`/api/health`, landing, panel, cron con secreto).
4. Intentar deploy con Vercel CLI/token si existe; si no, dejarlo como bloqueo degradado con instrucciones exactas.
5. Prueba de envío real a canal de Telegram si hay token; si no, degradado; auditoría y commit final.

### Contratos / tipos
Sin tipos nuevos. Config: `vercel.json` crons `*/10 * * * *` (scan) y `0 13 * * *` (digest).

### Estado
- [x] Plan escrito
- [x] Build (`npm run build` OK en local y en el build de Vercel; 38/38 tests)
- [⚠️] Gate (parcial: URL temporal anónima `https://rushing-kazoo-eb5xfw2.tmp.now` respondió 200 en `/` con 5 gangas demo, `/api/health` 200 demo, `/login` 200 y `/panel` 307; verificado también `/api/cron/scan` 200 con `CRON_SECRET` y 401 sin token en local. Bloqueado B-004/B-005: deploy anónimo no admite crons, expira en ~1 h y no hay `VERCEL_TOKEN` ni Telegram real para la primera alerta)
- [x] Auditoría (revisados `vercel.json` con `*/10` y `0 12`, límite de crons de Vercel Hobby documentado con alternativa gratuita, checklist de variables, migraciones 0001-0004, pasos setWebhook/Lemon y verificación de la URL temporal)
- [x] Commit

---

## FASE 7 — CI, CRON GRATUITO, SMOKE Y METADATOS

### Plan (5 líneas)
1. CI en `.github/workflows/ci.yml`: `npm ci`, `typecheck`, `test` y `build` en push y pull request.
2. Cron gratuito en `.github/workflows/cron.yml`: scan cada 10 min y digest a las 12:00 UTC con `CRON_SECRET` desde secrets, `workflow_dispatch` y `concurrency` por job.
3. `scripts/smoke.mjs`: comprueba `/`, `/api/health` y `/panel`; sale con código 1 si algo falla.
4. `app/robots.ts`, `app/sitemap.ts` y metadatos completos en `app/layout.tsx`; `/panel` y `/login` con `noindex, nofollow` y bloqueados en robots.
5. Correr typecheck, tests, build y smoke; auditoría, commit y actualizar este archivo.

### Contratos / tipos
```ts
// lib/site.ts
export function getSiteUrl(): string; // APP_URL | NEXT_PUBLIC_APP_URL | http://localhost:3000
// app/robots.ts  -> /robots.txt: allow '/', disallow ['/panel','/login','/api/'], sitemap
// app/sitemap.ts -> /sitemap.xml: solo '/'
// scripts/smoke.mjs [URL_BASE] -> exit 0 si /, /api/health y /panel responden; exit 1 si falla
// .github/workflows/cron.yml -> secretos APP_URL y CRON_SECRET; Authorization: Bearer CRON_SECRET
```

### Estado
- [x] Plan escrito
- [x] Build (`npm run build` OK; `/robots.txt` y `/sitemap.xml` prerenderizados; 38/38 tests)
- [x] Gate (typecheck OK; tests 38/38; build OK; `node scripts/smoke.mjs http://localhost:3100` 3/3 con `/` 200, `/api/health` 200 demo, `/panel` 307→`/login`; smoke contra puerto cerrado sale con exit 1; `/login` responde `noindex, nofollow`; landing con canonical, Open Graph y Twitter)
- [x] Auditoría (revisados workflows sin credenciales embebidas, `concurrency` por job sin cancelar en curso, `curl` falla si el HTTP no es 2xx; robots/sitemap usan `getSiteUrl`; sin tocar tokens ni variables de entorno)
- [x] Commit

**Ubicación de los workflows (actualizada):** `ci.yml` y `cron.yml` viven en la raíz del repo padre, `.github/workflows/`. Los dos usan `defaults.run.working-directory: mispricing-hunter` y la caché de npm apunta a `mispricing-hunter/package-lock.json`. `ci.yml` solo se dispara con cambios en `mispricing-hunter/**` o en el propio workflow. `cron.yml` solo tiene `schedule` y `workflow_dispatch`.

**Secretos de GitHub Actions:** `cron.yml` necesita los secretos de repositorio `APP_URL` y `CRON_SECRET` en Settings → Secrets and variables → Actions. Si falta alguno, el job falla con un error explícito. La lista exacta, el uso de cada uno y cómo generar `CRON_SECRET` están en `CREDENCIALES.md`. No hay valores reales en el repo.

**Validación de la corrección:** YAML validado con el paquete `yaml` ya instalado (no hay PyYAML ni `js-yaml` en la máquina); `npm run typecheck` OK, `npm test` 38/38, `npm run build` OK y `node scripts/smoke.mjs http://localhost:3100` 3/3 con exit 0.

**Publicación (2027-01-01):**
- Remoto: `origin` ya existía → `https://github.com/ceoxander/token-radar-01` (no se creó repo nuevo). Rama publicada: `submission` → `origin/submission`; push aceptado sin forzar.
- Commits de publicación: `1ba30a0` (ignorar datos locales: `data/`, `.wallets/`, `reports/`), `62809ed` (trackear `index.html`, `script.js`, `style.css` y `tools/`), `7d6ad56` (`submission` añadida a `on.push.branches` de `ci.yml`), `f478598` (anclar `/package-lock.json` en `.gitignore` y versionar el lockfile de `mispricing-hunter`).
- Primer run de CI (push `62809ed`): falló en 8 s. Causa: `Some specified paths were not resolved, unable to cache dependencies` — el `.gitignore` raíz ignoraba `package-lock.json` en cualquier carpeta, así que el lockfile de `mispricing-hunter` no estaba en git. Corregido en `f478598`.
- Segundo run de CI (`53109184130`, push `f478598`): verde en 43 s — `npm ci`, typecheck, tests (38/38) y build OK.
- Secretos: `CRON_SECRET` (64 hex) y `APP_URL` (URL temporal; ver `CREDENCIALES.md`) configurados en el repo; `gh secret list` los muestra.
- **Cron no verificado**: `gh workflow run cron.yml` responde 404 (`workflow cron.yml not found on the default branch`). `workflow_dispatch` y `schedule` solo funcionan para workflows presentes en la rama por defecto (`main`), y `cron.yml` existe solo en `submission`. Hace falta mergear `submission` a `main` (pendiente de decisión) para poder lanzar y programar el cron.

**Merge a main y estado del cron (2027-01-01, cierre de Fase 7):**
- La rama local `main` estaba desactualizada (`6efccae`, historial distinto de `origin/main`); se sincronizó con `origin/main` (`971e104`) y después se hizo merge fast-forward de `submission` (`e884f53`). Push `origin main` aceptado sin forzar (`971e104..e884f53`). `submission` no se borró.
- `main` ya contiene `.github/workflows/` (`ci.yml` y `cron.yml`). `gh workflow list` muestra ambos activos en la rama por defecto: `CI` y `Cron (scan y digest)`.
- Schedule activo en `cron.yml` (sin cambios): `*/10 * * * *` para `scan` y `0 12 * * *` para `digest` (12:00 UTC).
- El repo mezclaba el proyecto viejo **token-radar** (`dashboard/`, `lib/`, `main.ts`, `vendor/`, `screenshots/`, `.makefun/`) con el MVP de `mispricing-hunter/` y la landing de la raíz. Limpieza hecha en commit aparte `c90a2cb` (11 ficheros borrados); `submission` realineada con `main` en el mismo hash.
- **Cron no verificado**: la URL temporal `https://rushing-kazoo-eb5xfw2.tmp.now` caducó (`/api/health` → HTTP 307 a `https://vercel.com/deployment-expired`). No se lanzó el run de `cron.yml`; `APP_URL` es temporal y hay que sustituirla tras el deploy real. Detalle en `BLOCKERS.md` (B-004) y `CREDENCIALES.md`.

**Deploy de producción y cron verificado (2027-01-01):**
- Vercel CLI 69.12.0 instalada; sesión iniciada como `youngxandr-4005` (cuenta con plan Hobby). Proyecto `mispricing-hunter` enlazado en el equipo `xander-acba`.
- Primer deploy falló: el plan Hobby solo admite crons diarios y `vercel.json` pedía `*/10 * * * *`. Mitigación aplicada: en `vercel.json` queda solo el digest diario (`0 12 * * *`); el escaneo cada 10 minutos lo hace GitHub Actions (`cron.yml`, sin cambios en `schedule`).
- Deploy de producción OK: `https://mispricing-hunter.vercel.app` (`/api/health` → 200 `mode=demo`; `/` 200; `/panel` 307 → `/login`).
- Variables de Vercel (producción): `APP_URL=https://mispricing-hunter.vercel.app`, `CRON_SECRET` (nuevo, 64 hex) y `AUTH_SECRET` (24 bytes hex). Secretos de GitHub actualizados: `APP_URL` y `CRON_SECRET`. Redesplegado después de cargar las variables.
- `cron.yml` fallaba con `working directory .../mispricing-hunter no such file or directory`: el job no hace checkout y el `defaults.run.working-directory` apuntaba a la carpeta del subproyecto. Corregido en `bab2203` (se quitó el `working-directory`; `schedule` intacto).
- Runs verificados: `scan` `53137552585` verde (HTTP 200; modo demo; 50 anuncios; 15 gangas; fuentes reales bloqueadas, ver B-002) y `digest` `53137627891` verde (HTTP 200; envío omitido: Telegram no configurado, ver B-005).
- Pendiente: conectar el repo de GitHub al proyecto de Vercel (`vercel git connect` falló por falta de Login Connection) para auto-deploy en cada push; dominio propio opcional.

**Supabase creado y credenciales parciales cargadas (2027-01-01):**
- Proyecto Supabase nuevo: `https://ujmwgvppkscduppcjftm.supabase.co`. Verificado con `curl`: `/auth/v1/health` → 200; `/rest/v1/listings` → 404 `PGRST205` (aún no hay tablas, como se espera).
- `lib/config.ts` acepta también los nombres del panel de Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`) como alternativa a `SUPABASE_URL` y `SUPABASE_ANON_KEY`; quita la barra final de la URL. Los helpers de `@supabase/ssr` ya existían en `lib/auth.ts`; no se añadieron archivos nuevos.
- Cargadas en `.env.local` (ignorado) y en Vercel producción: `SUPABASE_URL` y `SUPABASE_ANON_KEY` (publishable key). Redesplegado: `/api/health` → 200 `mode=demo`.
- El modo sigue en `demo` porque falta `SUPABASE_SERVICE_ROLE_KEY` (sin ella `getConfig().mode` es `demo`) y las migraciones `0001`–`0004` no se han ejecutado (no hay forma de ejecutar DDL con la publishable key).
- Siguiente: aplicar migraciones y cargar `SUPABASE_SERVICE_ROLE_KEY` para activar Supabase Auth y datos reales (B-001).

**Supabase activo: migraciones y service role key (2027-01-01):**
- El usuario ejecutó en el SQL Editor, en orden, `0001_init.sql` a `0004_categories.sql`. Verificado por REST (service role): existen `listings`, `price_points`, `purchases`, `subscriptions` y las columnas `zone` y `robust_z`. Ya no hay `PGRST205`.
- `SUPABASE_SERVICE_ROLE_KEY` (secret key `sb_secret_…`) añadida por el usuario a `.env.local`; cargada en Vercel producción con `vercel env add` y redesplegado (deployment `mispricing-hunter-pzxcy7aww`).
- Verificación en producción: `/api/health` → 200 `mode=supabase`; `/` 200; `/login` 200; `/panel` 307 sin sesión y 200 con sesión; `/api/dashboard` 401 sin sesión y 200 con sesión.
- Login real validado: usuario de prueba creado con la Admin API de Supabase (`email_confirm: true`), `POST /api/auth/login` → 200 con `plan: free`; cookie de sesión de `@supabase/ssr` aceptada por `/api/dashboard` (`mode: supabase`). Usuario de prueba eliminado después.
- Cron `scan` en `mode=supabase` (run `53142468731`, verde): las tres fuentes siguen bloqueadas (B-002), así que `listings` queda vacío y el panel muestra 0 anuncios hasta que haya datos reales o semilla (fuera de alcance).
- Pendiente: Telegram (B-005) y Lemon Squeezy (B-001).

**Telegram real y cierre de B-005 (2027-01-01):**
- El usuario añadió `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` a `.env.local`; sin `TELEGRAM_CHANNEL_ID`, así que el destino es `TELEGRAM_CHAT_ID`. Cargadas en Vercel producción con `vercel env add` (tipo Secret) junto con `TELEGRAM_WEBHOOK_SECRET` nuevo (`openssl rand -hex 16`, también en `.env.local`).
- Deploy de producción `mispricing-hunter-fh1ntckn7-xander-acba.vercel.app` en Ready. `GET /api/telegram/webhook` → `webhookSecretConfigured: true`; `POST` sin header → 401; `POST` firmado con `/start` → 200 `replied: true` (mensaje enviado al chat configurado). El usuario confirmó el envío de `/start` al bot.
- `setWebhook` OK con `url=https://mispricing-hunter.vercel.app/api/telegram/webhook`, `secret_token` y `allowed_updates: ["message"]`. `getWebhookInfo` confirma la URL y `pending_update_count: 0`. Bot: `@misprices_hunter_bot`.
- Digest ejecutado con `CRON_SECRET` vía `cron.yml` (run `53147351922`, verde): HTTP 200 con `sent: false`, `skipped: "Sin gangas activas para el digest"` porque `listings` está vacío (B-002). No hay post de gangas todavía; el envío real del digest se confirmará cuando haya datos.
- B-005 cerrado en `BLOCKERS.md`; variables nuevas documentadas en `CREDENCIALES.md` sin valores.
- Pendiente: Lemon Squeezy (B-001) y fuentes reales (B-002).

**Vinted como fuente real (2027-01-01):**
- Nuevo adaptador `src/scrapers/vinted.ts`: parsea el HTML público de `www.vinted.es/catalog?search_text=…` con Cheerio (`/items/<id>-slug`, precio `--price-text`, estado en el título accesible, imagen). Zona `ES`, moneda `EUR`.
- `lib/http.ts` usa siempre `undiciFetch` con un `Agent` propio (o `ProxyAgent` si hay `SCRAPER_PROXY_URL`): al importar `cheerio` antes que `undici`, el dispatcher global cambiaba y Vinted/Cloudflare devolvía 403.
- La reputación del vendedor no está en el catálogo: `fetchVintedSellerRating` lee `valoración total de X sobre Y` en la página del anuncio. El pipeline la consulta solo para candidatos Vinted con z ≥ umbral (máx. 5 por escaneo) y vuelve a puntuar.
- `SourceId` incluye `vinted`; etiquetas en panel/scoring y `SCRAPER_SOURCES` por defecto `mercadolibre,wallapop,ebay,vinted`; fixture real `tests/fixtures/vinted-search.html` y 3 tests nuevos.
- Verificación local (modo demo, `SCRAPER_SOURCES=vinted`): 4 búsquedas → 120 anuncios, 106 guardados; en el segundo escaneo aparecen z-scores reales (`playstation 5` z=1.49, `iphone 13` z=1.42) sin superar el umbral. ML/eBay/Wallapop siguen bloqueados (B-002).
- `npm run typecheck` OK; `npm test` 41/41.

**Pagos con Stripe, más búsquedas de Vinted y primera ganga real (2027-01-01):**
- Lemon Squeezy dejó de aceptar cuentas nuevas el 2026-11-16 y cierra el 2027-03-31. Se migró el cobro a Stripe: `lib/stripe.ts` (verificación `Stripe-Signature` y traducción de `checkout.session.completed` y `customer.subscription.*`), `app/api/webhooks/stripe/route.ts` (200/401/503; asocia eventos por email o por id de suscripción) y `checkoutUrlForPlan` con `STRIPE_PAYMENT_LINK_PRO` / `STRIPE_PAYMENT_LINK_BUSINESS`. Se eliminó `lib/lemonsqueezy.ts` y su ruta; textos de landing y registro actualizados. Pendiente solo de credenciales de Stripe (B-001).
- Búsquedas de Vinted por defecto de 4 a 12 (`iphone 13 128gb`, `iphone 14 128gb`, `macbook air m1`, `macbook air m2`, `ipad air`, `playstation 5`, `nintendo switch oled`, `steam deck`, `rtx 3060`, `rtx 4070`, `airpods pro`, `galaxy s23`).
- El escaneo con 12 búsquedas tardaba 59 s (límite 60 s) porque consultaba los precios modelo a modelo; `lib/pipeline.ts` ahora carga todos los puntos de precio recientes una vez (`getRecentPricePoints`) y el escaneo baja a ~40 s.
- Prueba en producción (runs `53196302630` y `53197011814`): Vinted `fetched:360`, `saved:332`, `listingsScanned:364`; 364 anuncios reales en Supabase.
- **Primera ganga real:** `MacBook Air M2`, 500 € frente a mediana 650 € (n=3), z=4.05, vendedor con reputación 80/100 (Vinted ES). Alerta de Telegram enviada (`deals:1`, `newAlerts:1`, `telegram.sent:1`). Digest real ejecutado (run `53197213272`): `{"sent":true,"count":1}`. La landing muestra la ganga real desde Supabase en vez de la demo.
- `npm run typecheck` OK; `npm test` 41/41; `npm run build` OK.

**Segunda ganga real y filtro de accesorios baratos (2027-01-02):**
- Escaneo local encontró 2 gangas nuevas: `MacBook Air M1 2020 8Go 256Go` a 245 € (mediana 399 €, z=4.00, vendedor 100/100) y `Ipad Air` a 15 € (mediana 27,5 €). Alertas de Telegram enviadas para las dos.
- El `Ipad Air` a 15 € es un falso positivo: hay 3 anuncios "iPad Air" a 15-30 € que son fundas o piezas, y contaminaban la mediana. Se añadió a `config/categories.yaml` un mapa `min_prices` por palabra clave del título (ej. `ipad: 60`, `macbook: 150`) y `modelPriceFloor` en `lib/categories.ts`; `checkQuality(title, price)` descarta el título si el precio está por debajo del piso (motivo `precio bajo para <palabra> (posible accesorio)`). Las 3 filas de "iPad Air" quedaron `discarded`.
- Las consultas de reputación de vendedores de Vinted (hasta 5 por escaneo) ahora van en paralelo con `Promise.all`; el escaneo local baja de ~82 s a ~45 s y el de producción estaba en 59 s de un límite de 60 s.
- Prueba local en modo Supabase: `listingsScanned:493`, `deals:2` (MacBook Air M2 500 € y MacBook Air M1 245 €), sin alertas nuevas. `npm run typecheck` OK; `npm test` 43/43; `npm run build` OK. Deploy `mispricing-hunter-okj02vs6a-xander-acba.vercel.app` en producción; smoke 3/3 y la landing muestra las dos gangas.
- Nota: el cron de GitHub Actions no se ejecuta cada 10 minutos en la práctica (últimos runs programados: 16:55Z, 19:39Z, 22:38Z, 02:56Z; ~3 h entre ellos). Es throttling de GitHub, no del código.

---

## Reporte de gates
Ver `TELEMETRY.md`.

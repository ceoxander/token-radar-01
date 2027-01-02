// Pipeline de escaneo: recolecta anuncios, filtra calidad, deduplica, normaliza,
// puntúa con mediana + MAD por modelo/zona (z robusto), guarda y alerta.

import { getConfig, telegramConfigured } from './config';
import { zThresholdForCategory } from './categories';
import { dedupeListings } from './dedupe';
import { checkQuality } from './quality';
import {
  applyScore,
  medianAndMadForModel,
  normalizeRawListing,
  round2,
  scoreOptionsFromConfig,
  SOURCE_LABELS,
  type ModelStatsResult,
} from './scoring';
import { getSources } from '../src/scrapers';
import { fetchVintedSellerRating } from '../src/scrapers/vinted';
import { appendTelemetryRows, buildRow, SCRAPER_TABLE_HEADER } from '../src/scrapers/telemetry';
import { alertsRemaining } from './plans';
import { getStore } from './store';
import { formatDealAlert, sendTelegramMessage } from './telegram';
import type {
  Listing,
  PricePoint,
  RawListing,
  ScanSummary,
  ScraperRunLog,
  SourceStatus,
} from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ALERTS_PER_SCAN = 10;
const MAX_VINTED_PROFILES_PER_SCAN = 5;
const MAX_RUNS_STORED = 100;

function isUsableRaw(raw: RawListing): boolean {
  return (
    Boolean(raw.sourceId) &&
    Boolean(raw.title && raw.title.trim().length >= 2) &&
    Boolean(raw.url) &&
    Number.isFinite(raw.price) &&
    raw.price > 0
  );
}

function optsWithCategoryZ(
  listing: Listing,
  opts: ReturnType<typeof scoreOptionsFromConfig>,
): ReturnType<typeof scoreOptionsFromConfig> {
  const z = zThresholdForCategory(listing.category);
  return z === null ? opts : { ...opts, dealZThreshold: z };
}

function parseRunLog(value: string | undefined): ScraperRunLog[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as ScraperRunLog[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function runRowToMarkdown(row: ScraperRunLog): string {
  return buildRow([
    row.at,
    row.source,
    row.query,
    row.via,
    row.items,
    row.latencyMs,
    row.status,
    row.note ?? '—',
  ]);
}

/** Ejecuta un escaneo completo. Devuelve el resumen y lo guarda en app_meta. */
export async function runPipeline(trigger: 'cron' | 'manual'): Promise<ScanSummary> {
  const cfg = getConfig();
  const store = getStore();
  const startedAt = new Date().toISOString();
  await store.ensureReady();

  const now = new Date();
  const nowIso = now.toISOString();
  const sinceIso = new Date(now.getTime() - cfg.medianWindowDays * DAY_MS).toISOString();
  const opts = scoreOptionsFromConfig(cfg);
  const sourceSummaries: ScanSummary['sources'] = [];
  const priorMeta = await store.getMeta();
  const allRuns: ScraperRunLog[] = [];

  // ---------------------------------------------------------------------
  // 1. Recolectar anuncios crudos de cada fuente activa.
  // ---------------------------------------------------------------------
  if (store.mode === 'demo') {
    const seeded = await store.getListings({ limit: 1000, includeBought: true });
    sourceSummaries.push({
      source: 'demo',
      ok: true,
      via: 'seed',
      fetched: seeded.length,
      saved: 0,
      message: `Datos semilla deterministas (${seeded.length} anuncios)`,
    });
    const demoStatus: SourceStatus = {
      source: 'demo',
      status: 'ok',
      items: seeded.length,
      latencyMs: 0,
      at: nowIso,
      via: 'seed',
      message: null,
    };
    await store.setMeta('sourceStatus:demo', JSON.stringify(demoStatus));
  }

  const sources = getSources(cfg);
  const fetchedRaw: RawListing[] = [];

  for (const source of sources) {
    let fetched = 0;
    let via: string | undefined;
    let blocked = false;
    const messages: string[] = [];
    const sourceStarted = Date.now();

    for (const query of cfg.scrapeQueries) {
      const context = { query, maxResults: cfg.maxResultsPerSource };
      const attemptStarted = Date.now();
      let payload;
      try {
        payload = await source.fetch(context);
      } catch (error) {
        payload = {
          via: 'blocked' as const,
          body: '',
          notes: [error instanceof Error ? error.message : 'Error de red'],
          blocked: false,
          latencyMs: Date.now() - attemptStarted,
        };
      }

      let parsed: RawListing[] = [];
      try {
        parsed = source.parse(payload, context);
      } catch (error) {
        payload.notes.push(`parse: ${error instanceof Error ? error.message : 'error'}`);
      }
      const usable = parsed.filter(isUsableRaw);
      const items = usable.length;

      if (items > 0) {
        via = payload.via;
        fetched += items;
        fetchedRaw.push(...usable);
      }
      if (payload.notes.length > 0) messages.push(...payload.notes);

      const run: ScraperRunLog = {
        at: new Date().toISOString(),
        source: source.id,
        query,
        via: payload.via,
        items,
        latencyMs: Date.now() - attemptStarted,
        status: items > 0 ? 'ok' : payload.blocked ? 'blocked' : 'degraded',
        note: payload.notes.length > 0 ? payload.notes.join(' | ') : undefined,
      };
      allRuns.push(run);

      if (payload.blocked) {
        blocked = true;
        break;
      }
    }

    const latencyMs = Date.now() - sourceStarted;
    const status: SourceStatus['status'] = fetched > 0 ? 'ok' : blocked ? 'blocked' : 'degraded';
    const sourceStatus: SourceStatus = {
      source: source.id,
      status,
      items: fetched,
      latencyMs,
      at: new Date().toISOString(),
      via,
      message: messages.length > 0 ? Array.from(new Set(messages)).join(' | ') : null,
    };
    await store.setMeta(`sourceStatus:${source.id}`, JSON.stringify(sourceStatus));

    sourceSummaries.push({
      source: source.id,
      ok: fetched > 0,
      via,
      fetched,
      saved: 0,
      message:
        (blocksRemaining(blocked, sourceStatus.message ?? null) ?? undefined) ||
        (status === 'degraded' && fetched === 0 ? 'La fuente devolvió 0 anuncios (degraded)' : undefined),
    });
  }

  // ---------------------------------------------------------------------
  // 2. Normalizar, filtrar calidad y deduplicar los anuncios nuevos.
  // ---------------------------------------------------------------------
  const before = await store.getListings({ limit: 2000, includeBought: true });
  const beforeById = new Map(before.map((listing) => [listing.id, listing]));

  const dedupedRaw = new Map<string, RawListing>();
  let qualitySkipped = 0;
  for (const raw of fetchedRaw) {
    const quality = checkQuality(raw.title, raw.price);
    if (!quality.allowed) {
      qualitySkipped += 1;
      continue;
    }
    const id = `${raw.source}:${raw.sourceId}`;
    const current = dedupedRaw.get(id);
    if (!current || raw.price < current.price) dedupedRaw.set(id, raw);
  }

  const normalizedCandidates: Listing[] = [];
  for (const raw of dedupedRaw.values()) {
    const id = `${raw.source}:${raw.sourceId}`;
    normalizedCandidates.push(normalizeRawListing(raw, now, beforeById.get(id) ?? null));
  }

  // Dedupe por id externo (ya resuelto en el mapa) y por similitud de título + precio.
  const { kept: uniqueListings, duplicates } = dedupeListings(normalizedCandidates, before);
  await store.setMeta(
    'lastQualityFilter',
    JSON.stringify({
      at: nowIso,
      qualitySkipped,
      duplicatesSkipped: duplicates.length,
    }),
  );

  // ---------------------------------------------------------------------
  // 3. Puntuar anuncios nuevos con mediana + MAD de su modelo, moneda y zona.
  // ---------------------------------------------------------------------
  // Carga única de todos los puntos de precio recientes: evita una consulta por
  // modelo (con muchas búsquedas eran cientos de viajes a la base de datos).
  const statsCache = new Map<string, ModelStatsResult | null>();
  let recentPointsByModel: Map<string, PricePoint[]> | null = null;
  const loadRecentPoints = async (): Promise<Map<string, PricePoint[]>> => {
    if (recentPointsByModel) return recentPointsByModel;
    const map = new Map<string, PricePoint[]>();
    const all = await store.getRecentPricePoints(sinceIso);
    for (const point of all) {
      const key = `${point.modelKey}|${point.currency}|${point.zone}`;
      const bucket = map.get(key);
      if (bucket) bucket.push(point);
      else map.set(key, [point]);
    }
    recentPointsByModel = map;
    return map;
  };
  const getStats = async (modelKey: string, currency: string, zone: string): Promise<ModelStatsResult | null> => {
    const key = `${modelKey}|${currency}|${zone}`;
    if (statsCache.has(key)) return statsCache.get(key) ?? null;
    const points = zone
      ? ((await loadRecentPoints()).get(key) ?? [])
      : await store.getModelPricePoints(modelKey, currency, sinceIso, zone);
    const result = medianAndMadForModel(points, modelKey, currency, zone, sinceIso);
    statsCache.set(key, result);
    return result;
  };

  const newListings: Listing[] = [];
  for (const listing of uniqueListings) {
    const stats = await getStats(listing.modelKey, listing.currency, listing.zone);
    newListings.push(applyScore(listing, stats, optsWithCategoryZ(listing, opts)));
  }

  const savedBySource = new Map<string, number>();
  for (const listing of newListings) {
    savedBySource.set(listing.source, (savedBySource.get(listing.source) ?? 0) + 1);
  }
  for (const entry of sourceSummaries) {
    entry.saved = savedBySource.get(entry.source) ?? 0;
  }
  if (newListings.length > 0) {
    await store.upsertListings(newListings);
  }

  // ---------------------------------------------------------------------
  // 4. Re-puntuar todos los activos (incluye seed demo y escaneos previos).
  // ---------------------------------------------------------------------
  const afterUpsert = await store.getListings({ limit: 2000, includeBought: true });
  const active = afterUpsert.filter((listing) => listing.status === 'active');
  const allowedActive: Listing[] = [];
  const discarded: Listing[] = [];
  for (const listing of active) {
    if (!checkQuality(listing.title, listing.price).allowed) {
      discarded.push({ ...listing, isDeal: false, status: 'discarded' });
    } else {
      allowedActive.push(listing);
    }
  }
  if (discarded.length > 0) {
    await store.upsertListings(discarded);
  }

  const scoredActive: Listing[] = [];
  for (const listing of allowedActive) {
    const stats = await getStats(listing.modelKey, listing.currency, listing.zone);
    scoredActive.push(applyScore(listing, stats, optsWithCategoryZ(listing, opts)));
  }
  // Vinted no muestra la reputación en el catálogo: se consulta en la página
  // del anuncio solo para los candidatos claros (z >= umbral) y se vuelve a puntuar.
  const vintedCandidates = scoredActive
    .filter(
      (listing) =>
        listing.source === 'vinted' &&
        listing.sellerReputation === null &&
        listing.robustZ !== null &&
        listing.robustZ >= optsWithCategoryZ(listing, opts).dealZThreshold,
    )
    .sort((a, b) => (b.robustZ ?? 0) - (a.robustZ ?? 0))
    .slice(0, MAX_VINTED_PROFILES_PER_SCAN);

  // Las consultas se hacen en paralelo (máximo 5) para no acercarnos al límite
  // de 60 s de la función; el orden de aplicación no cambia.
  const vintedRatings = await Promise.all(
    vintedCandidates.map((candidate) => fetchVintedSellerRating(candidate.url)),
  );
  for (let i = 0; i < vintedCandidates.length; i += 1) {
    const rating = vintedRatings[i];
    if (rating === null) continue;
    const candidate = vintedCandidates[i];
    const index = scoredActive.findIndex((item) => item.id === candidate.id);
    if (index < 0) continue;
    const enriched = { ...scoredActive[index], sellerReputation: rating };
    const stats = await getStats(enriched.modelKey, enriched.currency, enriched.zone);
    scoredActive[index] = applyScore(enriched, stats, optsWithCategoryZ(enriched, opts));
  }

  // Solo escribe las filas cuyo puntaje cambió o que son nuevas.
  const changed = scoredActive.filter((listing) => {
    const previous = beforeById.get(listing.id);
    if (!previous) return true;
    return (
      previous.isDeal !== listing.isDeal ||
      previous.median !== listing.median ||
      previous.mad !== listing.mad ||
      previous.robustZ !== listing.robustZ ||
      previous.discountPct !== listing.discountPct ||
      previous.estimatedMargin !== listing.estimatedMargin ||
      previous.sellerReputation !== listing.sellerReputation ||
      previous.price !== listing.price ||
      previous.lastSeenAt !== listing.lastSeenAt ||
      previous.sampleSize !== listing.sampleSize
    );
  });
  if (changed.length > 0) {
    await store.upsertListings(changed);
  }

  // ---------------------------------------------------------------------
  // 5. Guardar un punto de precio por anuncio y día (el almacén deduplica).
  // ---------------------------------------------------------------------
  const pricePoints: PricePoint[] = scoredActive.map((listing) => ({
    listingId: listing.id,
    modelKey: listing.modelKey,
    source: listing.source,
    zone: listing.zone,
    price: listing.price,
    currency: listing.currency,
    observedAt: nowIso,
  }));
  await store.addPricePoints(pricePoints);

  // ---------------------------------------------------------------------
  // 6. Alertas de Telegram para gangas nuevas (una vez por anuncio).
  // ---------------------------------------------------------------------
  const freshDeals = scoredActive
    .filter((listing) => listing.isDeal && !listing.alertedAt)
    .sort(
      (a, b) =>
        (b.robustZ ?? 0) - (a.robustZ ?? 0) || (b.discountPct ?? 0) - (a.discountPct ?? 0),
    );

  let sent = 0;
  let failed = 0;
  let skipped: string | undefined;

  if (freshDeals.length > 0) {
    if (store.mode === 'demo') {
      skipped = 'Modo demo: no se envían alertas de Telegram con datos sintéticos';
    } else {
      // Suscriptores activos con chat de Telegram: cada uno recibe hasta el límite diario de su plan.
      const subscriptions = await store.listSubscriptions();
      const recipients = subscriptions.filter((sub) => sub.status === 'active' && Boolean(sub.telegramChatId));

      if (recipients.length > 0 && cfg.telegramBotToken) {
        const dayKey = nowIso.slice(0, 10);
        const delivered = new Set<string>();
        for (const recipient of recipients) {
          const usageKey = `alertUsage:${recipient.email}:${dayKey}`;
          const metaNow = await store.getMeta();
          const used = Number(metaNow[usageKey] ?? 0) || 0;
          const remaining = alertsRemaining(recipient.plan, used);
          if (remaining <= 0) continue;
          let usedNow = used;
          for (const deal of freshDeals.slice(0, remaining)) {
            const result = await sendTelegramMessage(
              formatDealAlert(deal, cfg.resaleFeePct),
              recipient.telegramChatId ?? undefined,
            );
            if (result.ok) {
              sent += 1;
              usedNow += 1;
              delivered.add(deal.id);
            } else {
              failed += 1;
            }
          }
          await store.setMeta(usageKey, String(usedNow));
        }
        if (delivered.size > 0) {
          await store.markAlerted(Array.from(delivered), new Date().toISOString());
        }
        if (sent === 0 && failed > 0) skipped = 'Fallo al enviar alertas a los suscriptores';
      } else if (!telegramConfigured()) {
        skipped = 'Telegram no configurado: define TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID';
      } else {
        // Sin suscriptores: el canal del propietario recibe hasta MAX_ALERTS_PER_SCAN por escaneo.
        for (const deal of freshDeals.slice(0, MAX_ALERTS_PER_SCAN)) {
          const result = await sendTelegramMessage(formatDealAlert(deal, cfg.resaleFeePct));
          if (result.ok) {
            sent += 1;
            await store.markAlerted([deal.id], new Date().toISOString());
          } else {
            failed += 1;
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------
  // 7. Telemetría: filas en TELEMETRY.md + últimas ejecuciones en app_meta.
  // ---------------------------------------------------------------------
  const storedRuns = parseRunLog(priorMeta.scraperRuns);
  const recentRuns = [...storedRuns, ...allRuns].slice(-MAX_RUNS_STORED);
  await store.setMeta('scraperRuns', JSON.stringify(recentRuns));
  appendTelemetryRows('SCRAPER_TELEMETRY', SCRAPER_TABLE_HEADER, allRuns.map(runRowToMarkdown));

  const finishedAt = new Date().toISOString();
  const summary: ScanSummary = {
    trigger,
    startedAt,
    finishedAt,
    mode: store.mode,
    sources: sourceSummaries,
    listingsScanned: scoredActive.length,
    deals: scoredActive.filter((listing) => listing.isDeal).length,
    newAlerts: freshDeals.length,
    telegram: { sent, failed, skipped },
  };

  await store.setMeta('lastScanAt', finishedAt);
  await store.setMeta('lastScanSummary', JSON.stringify(summary));
  return summary;
}

function blocksRemaining(blocked: boolean, message: string | null): string | null {
  if (!blocked) return message;
  const base = message || 'Fuente bloqueada';
  return `${base} (se omiten las búsquedas restantes)`;
}

/** Texto corto de una fuente para logs. */
export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

/** Redondeo usado en resúmenes del panel. */
export function summaryAverage(values: number[]): number | null {
  if (values.length === 0) return null;
  return round2(values.reduce((sum, value) => sum + value, 0) / values.length);
}

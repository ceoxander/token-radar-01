// Pipeline de escaneo: recolecta anuncios, normaliza, puntúa, guarda y alerta.
// Cada fuente se ejecuta a través de Source { fetch, parse } y deja estado + telemetría.

import { getConfig, telegramConfigured } from './config';
import {
  applyScore,
  medianForModel,
  normalizeRawListing,
  round2,
  scoreOptionsFromConfig,
  SOURCE_LABELS,
} from './scoring';
import { getSources } from '../src/scrapers';
import { appendTelemetryRows, buildRow, SCRAPER_TABLE_HEADER } from '../src/scrapers/telemetry';
import { getStore } from './store';
import { formatDealAlert, sendTelegramMessage } from './telegram';
import type {
  Listing,
  ModelPriceResult,
  PricePoint,
  RawListing,
  ScanSummary,
  ScraperRunLog,
  SourceStatus,
} from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ALERTS_PER_SCAN = 10;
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
    const demoCount = seeded.length;
    sourceSummaries.push({
      source: 'demo',
      ok: true,
      via: 'seed',
      fetched: demoCount,
      saved: 0,
      message: `Datos semilla deterministas (${demoCount} anuncios)`,
    });
    const demoStatus: SourceStatus = {
      source: 'demo',
      status: 'ok',
      items: demoCount,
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
    let ok = false;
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
        ok = true;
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
  // 2. Normalizar los anuncios nuevos y puntuarlos con la mediana previa.
  // ---------------------------------------------------------------------
  const before = await store.getListings({ limit: 2000, includeBought: true });
  const beforeById = new Map(before.map((listing) => [listing.id, listing]));

  const dedupedRaw = new Map<string, RawListing>();
  for (const raw of fetchedRaw) {
    const id = `${raw.source}:${raw.sourceId}`;
    const current = dedupedRaw.get(id);
    if (!current || raw.price < current.price) dedupedRaw.set(id, raw);
  }

  const medianCache = new Map<string, ModelPriceResult | null>();
  const getMedian = async (modelKey: string, currency: string): Promise<ModelPriceResult | null> => {
    const key = `${modelKey}|${currency}`;
    if (medianCache.has(key)) return medianCache.get(key) ?? null;
    const points = await store.getModelPricePoints(modelKey, currency, sinceIso);
    const result = medianForModel(points, modelKey, currency, sinceIso);
    medianCache.set(key, result);
    return result;
  };

  const newListings: Listing[] = [];
  for (const raw of dedupedRaw.values()) {
    const id = `${raw.source}:${raw.sourceId}`;
    const normalized = normalizeRawListing(raw, now, beforeById.get(id) ?? null);
    const medianResult = await getMedian(normalized.modelKey, normalized.currency);
    newListings.push(
      applyScore(normalized, medianResult?.median ?? null, medianResult?.sampleSize ?? 0, opts),
    );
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
  // 3. Re-puntuar todos los anuncios activos (incluye seed demo y escaneos previos).
  // ---------------------------------------------------------------------
  const afterUpsert = await store.getListings({ limit: 2000, includeBought: true });
  const active = afterUpsert.filter((listing) => listing.status === 'active');
  const scoredActive: Listing[] = [];
  for (const listing of active) {
    const medianResult = await getMedian(listing.modelKey, listing.currency);
    scoredActive.push(
      applyScore(listing, medianResult?.median ?? null, medianResult?.sampleSize ?? 0, opts),
    );
  }
  // Solo escribe las filas cuyo puntaje cambió o que son nuevas.
  const changed = scoredActive.filter((listing) => {
    const previous = beforeById.get(listing.id);
    if (!previous) return true;
    return (
      previous.isDeal !== listing.isDeal ||
      previous.median !== listing.median ||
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
  // 4. Guardar un punto de precio por anuncio y día (el almacén deduplica).
  // ---------------------------------------------------------------------
  const pricePoints: PricePoint[] = scoredActive.map((listing) => ({
    listingId: listing.id,
    modelKey: listing.modelKey,
    source: listing.source,
    price: listing.price,
    currency: listing.currency,
    observedAt: nowIso,
  }));
  await store.addPricePoints(pricePoints);

  // ---------------------------------------------------------------------
  // 5. Alertas de Telegram para gangas nuevas (una vez por anuncio).
  // ---------------------------------------------------------------------
  const freshDeals = scoredActive
    .filter((listing) => listing.isDeal && !listing.alertedAt)
    .sort((a, b) => (b.discountPct ?? 0) - (a.discountPct ?? 0));

  let sent = 0;
  let failed = 0;
  let skipped: string | undefined;

  if (freshDeals.length > 0) {
    if (store.mode === 'demo') {
      skipped = 'Modo demo: no se envían alertas de Telegram con datos sintéticos';
    } else if (!telegramConfigured()) {
      skipped = 'Telegram no configurado: define TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID';
    } else {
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

  // ---------------------------------------------------------------------
  // 6. Telemetría: filas en TELEMETRY.md + últimas ejecuciones en app_meta.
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

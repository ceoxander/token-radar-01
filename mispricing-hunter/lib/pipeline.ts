// Pipeline de escaneo: recolecta anuncios, normaliza, puntúa, guarda y alerta.

import { getConfig, telegramConfigured } from './config';
import {
  applyScore,
  medianForModel,
  normalizeRawListing,
  round2,
  scoreOptionsFromConfig,
  SOURCE_LABELS,
} from './scoring';
import { getAdapters } from './sources';
import { getStore } from './store';
import { formatDealAlert, sendTelegramMessage } from './telegram';
import type {
  Listing,
  ModelPriceResult,
  PricePoint,
  RawListing,
  ScanSummary,
} from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ALERTS_PER_SCAN = 10;

function isUsableRaw(raw: RawListing): boolean {
  return (
    Boolean(raw.sourceId) &&
    Boolean(raw.title && raw.title.trim().length >= 2) &&
    Boolean(raw.url) &&
    Number.isFinite(raw.price) &&
    raw.price > 0
  );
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

  // ---------------------------------------------------------------------
  // 1. Recolectar anuncios crudos de cada fuente activa.
  // ---------------------------------------------------------------------
  if (store.mode === 'demo') {
    const seeded = await store.getListings({ limit: 1000, includeBought: true });
    const demoCount = seeded.filter((listing) => listing.source !== 'demo').length;
    sourceSummaries.push({
      source: 'demo',
      ok: true,
      via: 'seed',
      fetched: seeded.length,
      saved: 0,
      message: `Datos semilla deterministas (${demoCount} anuncios)`,
    });
  }

  const adapters = getAdapters(cfg);
  const fetchedRaw: RawListing[] = [];

  for (const adapter of adapters) {
    let fetched = 0;
    let ok = false;
    let via: string | undefined;
    let blocked = false;
    const messages: string[] = [];

    for (const query of cfg.scrapeQueries) {
      try {
        const result = await adapter.fetchListings({ query, maxResults: cfg.maxResultsPerSource });
        via = result.via ?? via;
        if (result.ok) {
          ok = true;
          fetched += result.listings.length;
          for (const raw of result.listings) {
            if (isUsableRaw(raw)) fetchedRaw.push(raw);
          }
        } else if (result.message) {
          messages.push(messages.length === 0 ? result.message : `${result.message}`);
        }
        if (result.blocked) {
          blocked = true;
          break;
        }
      } catch (error) {
        messages.push(error instanceof Error ? error.message : 'Error desconocido');
      }
    }

    sourceSummaries.push({
      source: adapter.id,
      ok,
      via,
      fetched,
      saved: 0,
      message: messages.length ? Array.from(new Set(messages)).join(' | ') : undefined,
    });
    if (blocked) {
      // La fuente bloqueó la petición: no gastamos más peticiones en esta ejecución.
      const entry = sourceSummaries[sourceSummaries.length - 1];
      entry.message = `${entry.message ?? 'Bloqueada'} (se omiten las búsquedas restantes)`.trim();
    }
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
  // 3. Re-puntuar todos los anuncios activos (incluye los del seed demo y escaneos previos).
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

/** Texto corto de una fuente para logs. */
export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

/** Redondeo usado en resúmenes del panel. */
export function summaryAverage(values: number[]): number | null {
  if (values.length === 0) return null;
  return round2(values.reduce((sum, value) => sum + value, 0) / values.length);
}

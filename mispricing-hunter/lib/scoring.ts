// Motor de puntuación: mediana por modelo y marca de "ganga".

import { getConfig, type AppConfig } from './config';
import type { Listing, ModelStat, PricePoint, RawListing, SourceId } from './types';
import { buildModelKey, inferCategory } from './normalize';

/** Mediana de una lista de números. Devuelve null si la lista está vacía. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface ScoreOptions {
  dealDiscountThreshold: number;
  minSellerReputation: number;
  minModelObservations: number;
  resaleFeePct: number;
}

export function scoreOptionsFromConfig(cfg: AppConfig = getConfig()): ScoreOptions {
  return {
    dealDiscountThreshold: cfg.dealDiscountThreshold,
    minSellerReputation: cfg.minSellerReputation,
    minModelObservations: cfg.minModelObservations,
    resaleFeePct: cfg.resaleFeePct,
  };
}

/** Calcula mediana y número de muestras para un modelo y moneda. */
export function medianForModel(
  points: PricePoint[],
  modelKey: string,
  currency: string,
  sinceIso: string,
): { median: number; sampleSize: number } | null {
  const since = new Date(sinceIso).getTime();
  const prices = points
    .filter(
      (point) =>
        point.modelKey === modelKey &&
        point.currency === currency &&
        new Date(point.observedAt).getTime() >= since &&
        Number.isFinite(point.price) &&
        point.price > 0,
    )
    .map((point) => point.price);
  const value = median(prices);
  if (value === null) return null;
  return { median: round2(value), sampleSize: prices.length };
}

/**
 * Puntúa un anuncio frente a la mediana de su modelo.
 * "ganga" exige descuento >= umbral, muestras suficientes y reputación aceptable.
 */
export function applyScore(
  listing: Listing,
  medianValue: number | null,
  sampleSize: number,
  opts: ScoreOptions,
): Listing {
  const hasMedian = medianValue !== null && medianValue > 0 && sampleSize >= opts.minModelObservations;
  const reputationOk =
    listing.sellerReputation !== null && listing.sellerReputation >= opts.minSellerReputation;

  if (!hasMedian || medianValue === null) {
    return {
      ...listing,
      median: medianValue,
      sampleSize,
      discountPct: null,
      grossMargin: null,
      estimatedMargin: null,
      isDeal: false,
      reputationOk,
    };
  }

  const discountPct = (medianValue - listing.price) / medianValue;
  const grossMargin = round2(medianValue - listing.price);
  const estimatedMargin = round2(medianValue * (1 - opts.resaleFeePct) - listing.price);
  const isDeal = discountPct >= opts.dealDiscountThreshold && reputationOk;

  return {
    ...listing,
    median: medianValue,
    sampleSize,
    discountPct: round2(discountPct),
    grossMargin,
    estimatedMargin,
    isDeal,
    reputationOk,
  };
}

/** Convierte un anuncio crudo en anuncio normalizado (sin puntuar aún). */
export function normalizeRawListing(
  raw: RawListing,
  now: Date,
  existing?: Listing | null,
): Listing {
  const observedAt = now.toISOString();
  const modelKey = buildModelKey(raw.title);
  return {
    id: `${raw.source}:${raw.sourceId}`,
    source: raw.source,
    sourceId: raw.sourceId,
    url: raw.url,
    title: raw.title.trim(),
    modelKey,
    category: raw.category?.trim() || inferCategory(raw.title),
    location: raw.location?.trim() || null,
    sellerName: raw.sellerName?.trim() || null,
    sellerReputation:
      raw.sellerReputation === null || raw.sellerReputation === undefined
        ? null
        : round2(Math.max(0, Math.min(100, raw.sellerReputation))),
    sellerReviews: raw.sellerReviews ?? null,
    imageUrl: raw.imageUrl ?? null,
    condition: raw.condition ?? null,
    price: round2(raw.price),
    currency: raw.currency || 'USD',
    observedAt,
    firstSeenAt: existing?.firstSeenAt ?? observedAt,
    lastSeenAt: observedAt,
    median: existing?.median ?? null,
    sampleSize: existing?.sampleSize ?? 0,
    discountPct: existing?.discountPct ?? null,
    grossMargin: existing?.grossMargin ?? null,
    estimatedMargin: existing?.estimatedMargin ?? null,
    isDeal: existing?.isDeal ?? false,
    reputationOk: existing?.reputationOk ?? false,
    status: existing?.status === 'bought' ? 'bought' : 'active',
    alertedAt: existing?.alertedAt ?? null,
  };
}

/** Agrupa la evolución diaria de precios de un modelo para el gráfico del panel. */
export function computeModelStats(
  points: PricePoint[],
  listings: Listing[],
  windowDays: number,
  now: Date = new Date(),
): ModelStat[] {
  const since = now.getTime() - windowDays * 24 * 60 * 60 * 1000;
  const buckets = new Map<string, { modelKey: string; currency: string; prices: number[] }>();

  for (const point of points) {
    if (new Date(point.observedAt).getTime() < since) continue;
    if (!Number.isFinite(point.price) || point.price <= 0) continue;
    const key = `${point.modelKey}|${point.currency}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.prices.push(point.price);
    else buckets.set(key, { modelKey: point.modelKey, currency: point.currency, prices: [point.price] });
  }

  // Incluye modelos con anuncios activos aunque todavía no tengan historial.
  for (const listing of listings) {
    if (listing.status !== 'active') continue;
    const key = `${listing.modelKey}|${listing.currency}`;
    if (!buckets.has(key)) {
      buckets.set(key, { modelKey: listing.modelKey, currency: listing.currency, prices: [] });
    }
  }

  const stats: ModelStat[] = [];
  for (const bucket of buckets.values()) {
    const sorted = [...bucket.prices].sort((a, b) => a - b);
    const med = median(sorted) ?? 0;
    const avg = sorted.length ? sorted.reduce((sum, value) => sum + value, 0) / sorted.length : 0;
    const active = listings.filter(
      (item) => item.modelKey === bucket.modelKey && item.currency === bucket.currency && item.status === 'active',
    );
    const category = active[0]?.category ?? 'otros';
    stats.push({
      modelKey: bucket.modelKey,
      category,
      currency: bucket.currency,
      median: round2(med),
      avg: round2(avg),
      min: sorted.length ? round2(sorted[0]) : 0,
      max: sorted.length ? round2(sorted[sorted.length - 1]) : 0,
      sampleSize: sorted.length,
      deals: active.filter((item) => item.isDeal).length,
      listings: active.length,
    });
  }

  return stats.sort((a, b) => b.deals - a.deals || b.median - a.median || a.modelKey.localeCompare(b.modelKey));
}

export const SOURCE_LABELS: Record<SourceId | string, string> = {
  mercadolibre: 'MercadoLibre',
  wallapop: 'Wallapop',
  ebay: 'eBay',
  fbmarketplace: 'FB Marketplace',
  demo: 'Demo',
  manual: 'Manual',
};

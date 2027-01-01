// Motor de puntuación: mediana y MAD por modelo + moneda + zona, z-score robusto y "ganga".
// Regla: ganga si el precio está por debajo de la mediana con z robusto >= umbral,
// con muestras suficientes, reputación aceptable y el anuncio pasa el filtro de calidad.

import { getConfig, type AppConfig } from './config';
import { resolveCategory } from './categories';
import { buildModelKey, inferCategory } from './normalize';
import { normalizeZone } from './zone';
import type { Listing, ModelStat, PricePoint, RawListing, SourceId } from './types';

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

export function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/** Estadísticos robustos: mediana, MAD y escala usada por el z-score. */
export interface RobustStats {
  median: number;
  mad: number;
  scale: number;
  sampleSize: number;
}

export interface ModelStatsResult {
  median: number;
  mad: number;
  sampleSize: number;
}

export interface ScoreOptions {
  /** Umbral de z-score robusto para marcar ganga. */
  dealZThreshold: number;
  /** Descuento mínimo de referencia (usado como etiqueta de verdad en la evaluación). */
  dealDiscountThreshold: number;
  minSellerReputation: number;
  minModelObservations: number;
  resaleFeePct: number;
}

export interface ScoreStats {
  median: number | null;
  mad: number | null;
  sampleSize: number;
}

export function scoreOptionsFromConfig(cfg: AppConfig = getConfig()): ScoreOptions {
  return {
    dealZThreshold: cfg.dealZThreshold,
    dealDiscountThreshold: cfg.dealDiscountThreshold,
    minSellerReputation: cfg.minSellerReputation,
    minModelObservations: cfg.minModelObservations,
    resaleFeePct: cfg.resaleFeePct,
  };
}

/** Mediana y MAD de una lista de precios. La escala es MAD o, si es 0, un 5% de la mediana. */
export function robustStats(prices: number[]): RobustStats | null {
  const clean = prices.filter((price) => Number.isFinite(price) && price > 0);
  if (clean.length === 0) return null;
  const med = median(clean) as number;
  const deviations = clean.map((price) => Math.abs(price - med));
  const mad = median(deviations) ?? 0;
  const scale = mad > 0 ? mad : Math.max(med * 0.05, 1e-6);
  return {
    median: round2(med),
    mad: round2(mad),
    scale: round2(scale),
    sampleSize: clean.length,
  };
}

/**
 * Z-score robusto: 0.6745 * (mediana - precio) / escala.
 * Positivo = precio por debajo de la mediana. Usa 5% de la mediana como escala si MAD = 0.
 */
export function robustZScore(medianValue: number, mad: number, price: number): number {
  if (!Number.isFinite(medianValue) || medianValue <= 0 || !Number.isFinite(price)) return 0;
  const scale = Number.isFinite(mad) && mad > 0 ? mad : Math.max(medianValue * 0.05, 1e-6);
  return round4((0.6745 * (medianValue - price)) / scale);
}

function filterModelPoints(
  points: PricePoint[],
  modelKey: string,
  currency: string,
  sinceIso: string,
  zone?: string | null,
): number[] {
  const since = new Date(sinceIso).getTime();
  const prices: number[] = [];
  for (const point of points) {
    if (point.modelKey !== modelKey || point.currency !== currency) continue;
    if (zone && point.zone !== zone) continue;
    if (!Number.isFinite(point.price) || point.price <= 0) continue;
    if (new Date(point.observedAt).getTime() < since) continue;
    prices.push(point.price);
  }
  return prices;
}

/** Mediana y MAD por modelo + moneda + zona en la ventana indicada. */
export function medianAndMadForModel(
  points: PricePoint[],
  modelKey: string,
  currency: string,
  zone: string,
  sinceIso: string,
): ModelStatsResult | null {
  const stats = robustStats(filterModelPoints(points, modelKey, currency, sinceIso, zone));
  if (!stats) return null;
  return { median: stats.median, mad: stats.mad, sampleSize: stats.sampleSize };
}

/** Mediana agregada de un modelo y moneda (todas las zonas); se usa para el histórico y la API. */
export function medianForModel(
  points: PricePoint[],
  modelKey: string,
  currency: string,
  sinceIso: string,
): { median: number; sampleSize: number } | null {
  const stats = robustStats(filterModelPoints(points, modelKey, currency, sinceIso));
  if (!stats) return null;
  return { median: stats.median, sampleSize: stats.sampleSize };
}

/**
 * Puntúa un anuncio frente a la mediana y MAD de su modelo + zona.
 * "ganga" exige z robusto >= umbral, muestras suficientes y reputación aceptable.
 */
export function applyScore(listing: Listing, stats: ScoreStats | null, opts: ScoreOptions): Listing {
  const medianValue = stats?.median ?? null;
  const mad = stats?.mad ?? null;
  const sampleSize = stats?.sampleSize ?? 0;
  const reputationOk =
    listing.sellerReputation !== null && listing.sellerReputation >= opts.minSellerReputation;

  const hasMedian =
    medianValue !== null && medianValue > 0 && sampleSize >= opts.minModelObservations;

  if (!hasMedian || medianValue === null) {
    return {
      ...listing,
      median: medianValue,
      mad,
      sampleSize,
      robustZ: null,
      discountPct: null,
      grossMargin: null,
      estimatedMargin: null,
      isDeal: false,
      reputationOk,
    };
  }

  const robustZ = robustZScore(medianValue, mad ?? 0, listing.price);
  const discountPct = (medianValue - listing.price) / medianValue;
  const grossMargin = round2(medianValue - listing.price);
  const estimatedMargin = round2(medianValue * (1 - opts.resaleFeePct) - listing.price);
  const isDeal = robustZ >= opts.dealZThreshold && reputationOk;

  return {
    ...listing,
    median: medianValue,
    mad,
    sampleSize,
    robustZ,
    discountPct: round2(discountPct),
    grossMargin,
    estimatedMargin,
    isDeal,
    reputationOk,
  };
}

/** Convierte un anuncio crudo en anuncio normalizado (sin puntuar aún). */
export function normalizeRawListing(raw: RawListing, now: Date, existing?: Listing | null): Listing {
  const observedAt = now.toISOString();
  const modelKey = buildModelKey(raw.title);
  const zone = normalizeZone(raw.location);
  const resolved = resolveCategory({ title: raw.title, modelKey, price: raw.price, zone });
  return {
    id: `${raw.source}:${raw.sourceId}`,
    source: raw.source,
    sourceId: raw.sourceId,
    url: raw.url,
    title: raw.title.trim(),
    modelKey,
    // La categoría del YAML (vertical) tiene prioridad; si no hay coincidencia, se usa la del adaptador o la heurística.
    category: resolved?.id || raw.category?.trim() || inferCategory(raw.title),
    zone,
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
    mad: existing?.mad ?? null,
    sampleSize: existing?.sampleSize ?? 0,
    robustZ: existing?.robustZ ?? null,
    discountPct: existing?.discountPct ?? null,
    grossMargin: existing?.grossMargin ?? null,
    estimatedMargin: existing?.estimatedMargin ?? null,
    isDeal: existing?.isDeal ?? false,
    reputationOk: existing?.reputationOk ?? false,
    status: existing?.status === 'bought' ? 'bought' : 'active',
    alertedAt: existing?.alertedAt ?? null,
  };
}

/** Agrupa la evolución y la mediana de precios por modelo para las barras y el panel. */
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
  vinted: 'Vinted',
  demo: 'Demo',
  manual: 'Manual',
};

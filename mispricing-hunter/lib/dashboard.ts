// Datos agregados del panel: anuncios, modelos, compras, resumen y objetivo de P&L.
// Los componentes de servidor y las rutas API usan estas funciones.

import { getConfig, telegramConfigured } from './config';
import {
  computeModelStats,
  medianForModel,
  round2,
} from './scoring';
import { getStore } from './store';
import type {
  DashboardData,
  DashboardSummary,
  PriceHistoryPoint,
  PriceHistoryResponse,
  SourceStatus,
} from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Extrae los estados de fuente guardados en app_meta (`sourceStatus:<id>`). */
export function extractSourceStatus(meta: Record<string, string>): Record<string, SourceStatus> {
  const result: Record<string, SourceStatus> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (!key.startsWith('sourceStatus:')) continue;
    try {
      const parsed = JSON.parse(value) as SourceStatus;
      result[parsed.source ?? key.slice('sourceStatus:'.length)] = parsed;
    } catch {
      // Valor corrupto: se ignora esta entrada.
    }
  }
  return result;
}

export async function getDashboardData(): Promise<DashboardData> {
  const cfg = getConfig();
  const store = getStore();
  await store.ensureReady();

  const now = new Date();
  const sinceIso = new Date(now.getTime() - cfg.medianWindowDays * DAY_MS).toISOString();

  const [listings, purchases, meta, points] = await Promise.all([
    store.getListings({ limit: 500, includeBought: true }),
    store.listPurchases(),
    store.getMeta(),
    store.getRecentPricePoints(sinceIso),
  ]);

  const models = computeModelStats(points, listings, cfg.medianWindowDays, now).slice(0, 24);
  const active = listings.filter((listing) => listing.status === 'active');
  const deals = active.filter((listing) => listing.isDeal);
  const avgDealDiscount =
    deals.length > 0
      ? round2(deals.reduce((sum, listing) => sum + (listing.discountPct ?? 0), 0) / deals.length)
      : null;
  const potentialMargin = round2(
    deals.reduce((sum, listing) => sum + (listing.estimatedMargin ?? 0), 0),
  );
  const sold = purchases.filter((purchase) => purchase.status === 'sold');

  const summary: DashboardSummary = {
    activeListings: active.length,
    activeDeals: deals.length,
    avgDealDiscount,
    potentialMargin,
    openPurchases: purchases.filter((purchase) => purchase.status === 'open').length,
    realizedPnl: round2(sold.reduce((sum, purchase) => sum + (purchase.netProfit ?? 0), 0)),
    soldCount: sold.length,
  };

  return {
    mode: store.mode,
    now: now.toISOString(),
    listings,
    models,
    purchases,
    summary,
    meta,
    sourceStatus: extractSourceStatus(meta),
    config: {
      resaleFeePct: cfg.resaleFeePct,
      dealDiscountThreshold: cfg.dealDiscountThreshold,
      dealZThreshold: cfg.dealZThreshold,
      minSellerReputation: cfg.minSellerReputation,
      medianWindowDays: cfg.medianWindowDays,
      defaultCurrency: 'USD',
    },
    telegramConfigured: telegramConfigured(),
  };
}

export async function getPriceHistory(
  modelKey: string,
  currencyHint?: string,
): Promise<PriceHistoryResponse> {
  const cfg = getConfig();
  const store = getStore();
  await store.ensureReady();

  const now = new Date();
  const sinceIso = new Date(now.getTime() - cfg.medianWindowDays * DAY_MS).toISOString();
  const allPoints = await store.getRecentPricePoints(sinceIso);
  const modelPoints = allPoints.filter((point) => point.modelKey === modelKey);

  // Elige la moneda con más muestras si no se especifica.
  let currency = currencyHint ?? '';
  if (!currency) {
    const counts = new Map<string, number>();
    for (const point of modelPoints) {
      counts.set(point.currency, (counts.get(point.currency) ?? 0) + 1);
    }
    currency =
      Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'USD';
  }

  const currencyPoints = modelPoints.filter((point) => point.currency === currency);
  const medianResult = medianForModel(currencyPoints, modelKey, currency, sinceIso);

  // Agrupa por día: precio medio, mínimo, máximo y número de muestras.
  const days = new Map<string, { sum: number; min: number; max: number; count: number }>();
  for (const point of currencyPoints) {
    const day = point.observedAt.slice(0, 10);
    const bucket = days.get(day);
    if (bucket) {
      bucket.sum += point.price;
      bucket.min = Math.min(bucket.min, point.price);
      bucket.max = Math.max(bucket.max, point.price);
      bucket.count += 1;
    } else {
      days.set(day, { sum: point.price, min: point.price, max: point.price, count: 1 });
    }
  }

  const points: PriceHistoryPoint[] = Array.from(days.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([day, bucket]) => ({
      day,
      avgPrice: round2(bucket.sum / bucket.count),
      minPrice: round2(bucket.min),
      maxPrice: round2(bucket.max),
      count: bucket.count,
    }));

  return {
    modelKey,
    currency,
    median: medianResult?.median ?? null,
    sampleSize: medianResult?.sampleSize ?? 0,
    points,
  };
}

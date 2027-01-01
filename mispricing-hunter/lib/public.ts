// Datos públicos de la landing: 5 mejores gangas activas, contador de aciertos y planes.
// No expone datos personales (vendedor, ubicación exacta) ni información del panel.

import type { PublicHitStats } from './distribution';
import { PLAN_LIMITS, PLAN_ORDER, checkoutUrlForPlan, type PlanId } from './plans';
import { SOURCE_LABELS } from './scoring';
import { getStore } from './store';

export interface PublicDeal {
  id: string;
  title: string;
  source: string;
  sourceLabel: string;
  modelKey: string;
  category: string;
  zone: string;
  condition: string | null;
  url: string;
  price: number;
  currency: string;
  median: number | null;
  discountPct: number | null;
  estimatedMargin: number | null;
  robustZ: number | null;
  sampleSize: number;
}

export interface PublicPlan {
  id: PlanId;
  label: string;
  priceUsd: number;
  alertsPerDay: number;
  checkoutUrl: string | null;
}

export interface PublicHomeData {
  mode: 'demo' | 'supabase';
  deals: PublicDeal[];
  stats: PublicHitStats;
  plans: PublicPlan[];
}

/** Contador público de aciertos calculado desde el almacén activo (landing, digest y /start). */
export async function getPublicHitStats(): Promise<PublicHitStats> {
  const store = getStore();
  await store.ensureReady();
  const listings = await store.getListings({ limit: 2000, includeBought: true });
  const purchases = await store.listPurchases();
  const sold = purchases.filter((purchase) => purchase.status === 'sold');
  const realizedPnl = sold.reduce((sum, purchase) => sum + (purchase.netProfit ?? 0), 0);
  return {
    soldCount: sold.length,
    profitableSold: sold.filter((purchase) => (purchase.netProfit ?? 0) > 0).length,
    realizedPnl: Math.round(realizedPnl * 100) / 100,
    dealsAlerted: listings.filter((listing) => Boolean(listing.alertedAt)).length,
    activeDeals: listings.filter((listing) => listing.status === 'active' && listing.isDeal).length,
  };
}

export async function getPublicHomeData(): Promise<PublicHomeData> {
  const store = getStore();
  await store.ensureReady();
  const listings = await store.getListings({ limit: 1000, includeBought: true });
  const activeDeals = listings
    .filter((listing) => listing.status === 'active' && listing.isDeal)
    .sort(
      (a, b) =>
        (b.robustZ ?? 0) - (a.robustZ ?? 0) ||
        (b.discountPct ?? 0) - (a.discountPct ?? 0) ||
        (b.estimatedMargin ?? 0) - (a.estimatedMargin ?? 0),
    );

  const deals: PublicDeal[] = activeDeals.slice(0, 5).map((listing) => ({
    id: listing.id,
    title: listing.title,
    source: listing.source,
    sourceLabel: SOURCE_LABELS[listing.source] ?? listing.source,
    modelKey: listing.modelKey,
    category: listing.category,
    zone: listing.zone,
    condition: listing.condition,
    url: listing.url,
    price: listing.price,
    currency: listing.currency,
    median: listing.median,
    discountPct: listing.discountPct,
    estimatedMargin: listing.estimatedMargin,
    robustZ: listing.robustZ,
    sampleSize: listing.sampleSize,
  }));

  const stats = await getPublicHitStats();

  const plans: PublicPlan[] = PLAN_ORDER.map((id) => ({
    id,
    label: PLAN_LIMITS[id].label,
    priceUsd: PLAN_LIMITS[id].priceUsd,
    alertsPerDay: PLAN_LIMITS[id].alertsPerDay,
    checkoutUrl: checkoutUrlForPlan(id),
  }));

  return {
    mode: store.mode,
    deals,
    stats,
    plans,
  };
}

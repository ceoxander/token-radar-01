// Almacén en memoria para el modo demo (sin Supabase).
// Los datos viven en globalThis para sobrevivir a recargas en desarrollo.
// En producción este modo no persiste entre instancias serverless.

import { randomUUID } from 'crypto';
import { getConfig } from '../config';
import { withPnl } from '../pnl';
import { seedDemoData } from '../seed';
import type {
  Listing,
  ListingsQuery,
  PricePoint,
  Purchase,
  Store,
  StoreMode,
  Subscription,
} from '../types';

interface MemoryState {
  listings: Map<string, Listing>;
  pricePoints: PricePoint[];
  purchaseMap: Map<string, Purchase>;
  subscriptionMap: Map<string, Subscription>;
  cache: Map<string, { body: string; expiresAt: number }>;
  meta: Map<string, string>;
  seeded: boolean;
  readyPromise: Promise<void> | null;
}

interface MemoryGlobal {
  __mhMemoryState?: MemoryState;
}

function state(): MemoryState {
  const g = globalThis as unknown as MemoryGlobal;
  if (!g.__mhMemoryState) {
    g.__mhMemoryState = {
      listings: new Map(),
      pricePoints: [],
      purchaseMap: new Map(),
      subscriptionMap: new Map(),
      cache: new Map(),
      meta: new Map(),
      seeded: false,
      readyPromise: null,
    };
  }
  return g.__mhMemoryState;
}

export class MemoryStore implements Store {
  readonly mode: StoreMode = 'demo';
  private readonly seedEnabled: boolean;

  constructor(options: { seed?: boolean } = {}) {
    this.seedEnabled = options.seed ?? true;
  }

  async ensureReady(): Promise<void> {
    const s = state();
    if (s.seeded) return;
    if (!this.seedEnabled) {
      s.seeded = true;
      return;
    }
    if (!s.readyPromise) {
      s.readyPromise = (async () => {
        if (s.listings.size === 0 && !s.meta.has('demoSeededAt')) {
          await seedDemoData(this);
        }
        s.seeded = true;
      })();
    }
    await s.readyPromise;
  }

  async upsertListings(listings: Listing[]): Promise<void> {
    const s = state();
    for (const listing of listings) {
      s.listings.set(listing.id, listing);
    }
  }

  async getListings(query: ListingsQuery = {}): Promise<Listing[]> {
    await this.ensureReady();
    const s = state();
    const search = query.search?.trim().toLowerCase();
    let items = Array.from(s.listings.values()).filter((listing) => {
      if (listing.status === 'discarded') return false;
      if (query.source && query.source !== 'all' && listing.source !== query.source) return false;
      if (query.category && query.category !== 'all' && listing.category !== query.category) return false;
      if (query.modelKey && listing.modelKey !== query.modelKey) return false;
      if (query.onlyDeals && !listing.isDeal) return false;
      if (query.includeBought === false && listing.status !== 'active') return false;
      if (search) {
        const haystack = `${listing.title} ${listing.modelKey} ${listing.sellerName ?? ''} ${listing.location ?? ''}`.toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });

    items = items.sort((a, b) => {
      if (a.isDeal !== b.isDeal) return a.isDeal ? -1 : 1;
      const da = a.discountPct ?? -Infinity;
      const db = b.discountPct ?? -Infinity;
      if (da !== db) return db - da;
      return new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime();
    });

    if (query.limit && query.limit > 0) items = items.slice(0, query.limit);
    return items.map((item) => ({ ...item }));
  }

  async getListing(id: string): Promise<Listing | null> {
    await this.ensureReady();
    const listing = state().listings.get(id);
    return listing ? { ...listing } : null;
  }

  async setListingStatus(id: string, status: Listing['status']): Promise<void> {
    const listing = state().listings.get(id);
    if (listing) state().listings.set(id, { ...listing, status, lastSeenAt: new Date().toISOString() });
  }

  async markAlerted(ids: string[], at: string): Promise<void> {
    const s = state();
    for (const id of ids) {
      const listing = s.listings.get(id);
      if (listing) s.listings.set(id, { ...listing, alertedAt: at });
    }
  }

  async addPricePoints(points: PricePoint[]): Promise<void> {
    const s = state();
    // Deduplica por anuncio y día (misma regla que el índice único de Supabase).
    const seen = new Set(s.pricePoints.map((point) => `${point.listingId}|${point.observedAt.slice(0, 10)}`));
    for (const point of points) {
      const key = `${point.listingId}|${point.observedAt.slice(0, 10)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      s.pricePoints.push({ ...point });
    }
    // Mantiene el historial en memoria acotado a 60 días.
    const cutoff = Date.now() - 60 * 24 * 60 * 60 * 1000;
    if (s.pricePoints.length > 5000) {
      s.pricePoints = s.pricePoints.filter((point) => new Date(point.observedAt).getTime() >= cutoff);
    }
  }

  async getModelPricePoints(
    modelKey: string,
    currency: string,
    sinceIso: string,
    zone?: string,
  ): Promise<PricePoint[]> {
    const since = new Date(sinceIso).getTime();
    return state()
      .pricePoints.filter(
        (point) =>
          point.modelKey === modelKey &&
          point.currency === currency &&
          (!zone || point.zone === zone) &&
          new Date(point.observedAt).getTime() >= since,
      )
      .map((point) => ({ ...point }));
  }

  async getRecentPricePoints(sinceIso: string): Promise<PricePoint[]> {
    const since = new Date(sinceIso).getTime();
    return state()
      .pricePoints.filter((point) => new Date(point.observedAt).getTime() >= since)
      .map((point) => ({ ...point }));
  }

  async getCachedResponse(key: string): Promise<string | null> {
    const entry = state().cache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      state().cache.delete(key);
      return null;
    }
    return entry.body;
  }

  async setCachedResponse(key: string, body: string, ttlSeconds: number): Promise<void> {
    state().cache.set(key, { body, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async listPurchases(): Promise<Purchase[]> {
    const fee = getConfig().resaleFeePct;
    return Array.from(state().purchaseMap.values())
      .map((purchase) => withPnl({ ...purchase }, fee))
      .sort((a, b) => new Date(b.boughtAt).getTime() - new Date(a.boughtAt).getTime());
  }

  async getPurchase(id: string): Promise<Purchase | null> {
    const purchase = state().purchaseMap.get(id);
    return purchase ? withPnl({ ...purchase }) : null;
  }

  async createPurchase(purchase: Purchase): Promise<Purchase> {
    const id = purchase.id || randomUUID();
    const stored: Purchase = {
      ...purchase,
      id,
      netProfit: null,
      roiPct: null,
      expectedProfit: null,
    };
    state().purchaseMap.set(id, stored);
    return withPnl(stored);
  }

  async updatePurchase(id: string, patch: Partial<Purchase>): Promise<Purchase | null> {
    const s = state();
    const current = s.purchaseMap.get(id);
    if (!current) return null;
    const updated: Purchase = { ...current, ...patch, id, netProfit: null, roiPct: null, expectedProfit: null };
    s.purchaseMap.set(id, updated);
    return withPnl(updated);
  }

  async getMeta(): Promise<Record<string, string>> {
    return Object.fromEntries(state().meta.entries());
  }

  async setMeta(key: string, value: string): Promise<void> {
    state().meta.set(key, value);
  }

  async getSubscription(email: string): Promise<Subscription | null> {
    const subs = state().subscriptionMap;
    const sub = subs.get(email.trim().toLowerCase());
    return sub ? { ...sub } : null;
  }

  async upsertSubscription(subscription: Subscription): Promise<Subscription> {
    const subs = state().subscriptionMap;
    const email = subscription.email.trim().toLowerCase();
    const current = subs.get(email);
    const now = new Date().toISOString();
    const stored: Subscription = {
      ...subscription,
      email,
      id: current?.id || subscription.id || randomUUID(),
      createdAt: current?.createdAt || subscription.createdAt || now,
      updatedAt: now,
    };
    subs.set(email, stored);
    return { ...stored };
  }

  async listSubscriptions(): Promise<Subscription[]> {
    return Array.from(state().subscriptionMap.values()).map((sub) => ({ ...sub }));
  }
}

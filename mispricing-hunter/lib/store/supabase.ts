// Almacén sobre Supabase (Postgres + PostgREST).
// Usa la service role key solo en el servidor; RLS queda activado sin políticas públicas.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getConfig } from '../config';
import { withPnl } from '../pnl';
import type {
  Listing,
  ListingsQuery,
  PricePoint,
  Purchase,
  PurchaseStatus,
  Store,
  StoreMode,
  Subscription,
  SubscriptionStatus,
} from '../types';
import { normalizePlan } from '../plans';

type Row = Record<string, unknown>;

function toNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return Number.NaN;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = toNumber(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

function listingFromRow(row: Row): Listing {
  return {
    id: String(row.id),
    source: String(row.source) as Listing['source'],
    sourceId: String(row.source_id),
    url: String(row.url),
    title: String(row.title),
    modelKey: String(row.model_key),
    category: String(row.category ?? 'otros'),
    zone: String(row.zone ?? 'GLOBAL'),
    location: toText(row.location),
    sellerName: toText(row.seller_name),
    sellerReputation: toNullableNumber(row.seller_reputation),
    sellerReviews: toNullableNumber(row.seller_reviews),
    imageUrl: toText(row.image_url),
    condition: toText(row.condition),
    price: toNumber(row.price),
    currency: String(row.currency ?? 'USD'),
    observedAt: String(row.observed_at),
    firstSeenAt: String(row.first_seen_at),
    lastSeenAt: String(row.last_seen_at),
    median: toNullableNumber(row.median),
    mad: toNullableNumber(row.mad),
    sampleSize: toNullableNumber(row.sample_size) ?? 0,
    robustZ: toNullableNumber(row.robust_z),
    discountPct: toNullableNumber(row.discount_pct),
    grossMargin: toNullableNumber(row.gross_margin),
    estimatedMargin: toNullableNumber(row.estimated_margin),
    isDeal: Boolean(row.is_deal),
    reputationOk: Boolean(row.reputation_ok),
    status: String(row.status ?? 'active') as Listing['status'],
    alertedAt: toText(row.alerted_at),
  };
}

function listingToRow(listing: Listing): Row {
  return {
    id: listing.id,
    source: listing.source,
    source_id: listing.sourceId,
    url: listing.url,
    title: listing.title,
    model_key: listing.modelKey,
    category: listing.category,
    zone: listing.zone,
    location: listing.location,
    seller_name: listing.sellerName,
    seller_reputation: listing.sellerReputation,
    seller_reviews: listing.sellerReviews,
    image_url: listing.imageUrl,
    condition: listing.condition,
    price: listing.price,
    currency: listing.currency,
    observed_at: listing.observedAt,
    first_seen_at: listing.firstSeenAt,
    last_seen_at: listing.lastSeenAt,
    median: listing.median,
    mad: listing.mad,
    sample_size: listing.sampleSize,
    robust_z: listing.robustZ,
    discount_pct: listing.discountPct,
    gross_margin: listing.grossMargin,
    estimated_margin: listing.estimatedMargin,
    is_deal: listing.isDeal,
    reputation_ok: listing.reputationOk,
    status: listing.status,
    alerted_at: listing.alertedAt,
    updated_at: new Date().toISOString(),
  };
}

function purchaseFromRow(row: Row): Purchase {
  return withPnl({
    id: String(row.id),
    listingId: toText(row.listing_id),
    title: String(row.title),
    modelKey: String(row.model_key),
    source: String(row.source),
    url: toText(row.url),
    buyPrice: toNumber(row.buy_price),
    extraCosts: toNumber(row.extra_costs) || 0,
    currency: String(row.currency ?? 'USD'),
    expectedMedian: toNullableNumber(row.expected_median),
    status: String(row.status ?? 'open') as PurchaseStatus,
    salePrice: toNullableNumber(row.sale_price),
    soldAt: toText(row.sold_at),
    boughtAt: String(row.bought_at),
    notes: toText(row.notes),
    netProfit: null,
    roiPct: null,
    expectedProfit: null,
  });
}

function subscriptionFromRow(row: Row): Subscription {
  return {
    id: String(row.id),
    email: String(row.email),
    userId: toText(row.user_id),
    plan: normalizePlan(row.plan),
    status: String(row.status ?? 'active') as SubscriptionStatus,
    provider: String(row.provider ?? 'manual'),
    providerSubscriptionId: toText(row.provider_subscription_id),
    telegramChatId: toText(row.telegram_chat_id),
    currentPeriodEnd: toText(row.current_period_end),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function subscriptionToRow(sub: Subscription): Row {
  return {
    email: sub.email,
    user_id: sub.userId,
    plan: sub.plan,
    status: sub.status,
    provider: sub.provider,
    provider_subscription_id: sub.providerSubscriptionId,
    telegram_chat_id: sub.telegramChatId,
    current_period_end: sub.currentPeriodEnd,
    updated_at: new Date().toISOString(),
  };
}

function pricePointFromRow(row: Row): PricePoint {
  return {
    listingId: String(row.listing_id),
    modelKey: String(row.model_key),
    source: String(row.source) as PricePoint['source'],
    zone: String(row.zone ?? 'GLOBAL'),
    price: toNumber(row.price),
    currency: String(row.currency),
    observedAt: String(row.observed_at),
  };
}

export class SupabaseStore implements Store {
  readonly mode: StoreMode = 'supabase';
  private client: SupabaseClient;

  constructor(url: string, serviceRoleKey: string) {
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  async ensureReady(): Promise<void> {
    // En Supabase las tablas se crean con la migración SQL.
  }

  async upsertListings(listings: Listing[]): Promise<void> {
    if (listings.length === 0) return;
    const rows = listings.map(listingToRow);
    // Conserva first_seen_at original: primero inserta sin sobrescribir y luego actualiza el resto.
    for (let i = 0; i < rows.length; i += 100) {
      const chunk = rows.slice(i, i + 100);
      const { error } = await this.client
        .from('listings')
        .upsert(chunk, { onConflict: 'id', ignoreDuplicates: false });
      if (error) throw new Error(`upsertListings: ${error.message}`);
    }
  }

  async getListings(query: ListingsQuery = {}): Promise<Listing[]> {
    let builder = this.client.from('listings').select('*').neq('status', 'discarded');
    if (query.source && query.source !== 'all') builder = builder.eq('source', query.source);
    if (query.category && query.category !== 'all') builder = builder.eq('category', query.category);
    if (query.modelKey) builder = builder.eq('model_key', query.modelKey);
    if (query.onlyDeals) builder = builder.eq('is_deal', true);
    if (!query.includeBought) builder = builder.eq('status', 'active');
    if (query.search?.trim()) {
      const term = query.search.trim().replace(/[%_]/g, '');
      builder = builder.or(
        `title.ilike.%${term}%,model_key.ilike.%${term}%,seller_name.ilike.%${term}%`,
      );
    }
    builder = builder
      .order('is_deal', { ascending: false })
      .order('discount_pct', { ascending: false, nullsFirst: false })
      .order('last_seen_at', { ascending: false })
      .limit(query.limit && query.limit > 0 ? query.limit : 500);

    const { data, error } = await builder;
    if (error) throw new Error(`getListings: ${error.message}`);
    return (data ?? []).map((row) => listingFromRow(row as Row));
  }

  async getListing(id: string): Promise<Listing | null> {
    const { data, error } = await this.client.from('listings').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`getListing: ${error.message}`);
    return data ? listingFromRow(data as Row) : null;
  }

  async setListingStatus(id: string, status: Listing['status']): Promise<void> {
    const { error } = await this.client
      .from('listings')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw new Error(`setListingStatus: ${error.message}`);
  }

  async markAlerted(ids: string[], at: string): Promise<void> {
    if (ids.length === 0) return;
    const { error } = await this.client.from('listings').update({ alerted_at: at }).in('id', ids);
    if (error) throw new Error(`markAlerted: ${error.message}`);
  }

  async addPricePoints(points: PricePoint[]): Promise<void> {
    if (points.length === 0) return;
    const rows = points.map((point) => ({
      listing_id: point.listingId,
      model_key: point.modelKey,
      source: point.source,
      zone: point.zone,
      price: point.price,
      currency: point.currency,
      observed_at: point.observedAt,
      observed_day: point.observedAt.slice(0, 10),
    }));
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200);
      const { error } = await this.client
        .from('price_points')
        .upsert(chunk, { onConflict: 'listing_id,observed_day', ignoreDuplicates: true });
      if (error) throw new Error(`addPricePoints: ${error.message}`);
    }
  }

  async getModelPricePoints(
    modelKey: string,
    currency: string,
    sinceIso: string,
    zone?: string,
  ): Promise<PricePoint[]> {
    let builder = this.client
      .from('price_points')
      .select('listing_id,model_key,source,zone,price,currency,observed_at')
      .eq('model_key', modelKey)
      .eq('currency', currency);
    if (zone) builder = builder.eq('zone', zone);
    const { data, error } = await builder
      .gte('observed_at', sinceIso)
      .order('observed_at', { ascending: true })
      .limit(5000);
    if (error) throw new Error(`getModelPricePoints: ${error.message}`);
    return (data ?? []).map((row) => pricePointFromRow(row as Row));
  }

  async getRecentPricePoints(sinceIso: string): Promise<PricePoint[]> {
    const { data, error } = await this.client
      .from('price_points')
      .select('listing_id,model_key,source,zone,price,currency,observed_at')
      .gte('observed_at', sinceIso)
      .order('observed_at', { ascending: true })
      .limit(20000);
    if (error) throw new Error(`getRecentPricePoints: ${error.message}`);
    return (data ?? []).map((row) => pricePointFromRow(row as Row));
  }

  async getCachedResponse(key: string): Promise<string | null> {
    const { data, error } = await this.client
      .from('scrape_cache')
      .select('body,expires_at')
      .eq('key', key)
      .maybeSingle();
    if (error || !data) return null;
    if (new Date(String((data as Row).expires_at)).getTime() <= Date.now()) return null;
    return String((data as Row).body);
  }

  async setCachedResponse(key: string, body: string, ttlSeconds: number): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
    const { error } = await this.client
      .from('scrape_cache')
      .upsert({ key, body, expires_at: expiresAt }, { onConflict: 'key' });
    if (error) throw new Error(`setCachedResponse: ${error.message}`);
  }

  async listPurchases(): Promise<Purchase[]> {
    const { data, error } = await this.client
      .from('purchases')
      .select('*')
      .order('bought_at', { ascending: false })
      .limit(500);
    if (error) throw new Error(`listPurchases: ${error.message}`);
    return (data ?? []).map((row) => purchaseFromRow(row as Row));
  }

  async getPurchase(id: string): Promise<Purchase | null> {
    const { data, error } = await this.client.from('purchases').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`getPurchase: ${error.message}`);
    return data ? purchaseFromRow(data as Row) : null;
  }

  async createPurchase(purchase: Purchase): Promise<Purchase> {
    const row: Row = {
      listing_id: purchase.listingId,
      title: purchase.title,
      model_key: purchase.modelKey,
      source: purchase.source,
      url: purchase.url,
      buy_price: purchase.buyPrice,
      extra_costs: purchase.extraCosts,
      currency: purchase.currency,
      expected_median: purchase.expectedMedian,
      status: purchase.status,
      sale_price: purchase.salePrice,
      sold_at: purchase.soldAt,
      bought_at: purchase.boughtAt,
      notes: purchase.notes,
    };
    // Si el id viene vacío, Postgres genera el uuid.
    if (purchase.id) row.id = purchase.id;
    const { data, error } = await this.client.from('purchases').insert(row).select('*').single();
    if (error) throw new Error(`createPurchase: ${error.message}`);
    return purchaseFromRow(data as Row);
  }

  async updatePurchase(id: string, patch: Partial<Purchase>): Promise<Purchase | null> {
    const row: Row = {};
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.salePrice !== undefined) row.sale_price = patch.salePrice;
    if (patch.soldAt !== undefined) row.sold_at = patch.soldAt;
    if (patch.extraCosts !== undefined) row.extra_costs = patch.extraCosts;
    if (patch.notes !== undefined) row.notes = patch.notes;
    if (patch.expectedMedian !== undefined) row.expected_median = patch.expectedMedian;
    row.updated_at = new Date().toISOString();

    const { data, error } = await this.client
      .from('purchases')
      .update(row)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(`updatePurchase: ${error.message}`);
    return data ? purchaseFromRow(data as Row) : null;
  }

  async getMeta(): Promise<Record<string, string>> {
    const { data, error } = await this.client.from('app_meta').select('key,value');
    if (error) throw new Error(`getMeta: ${error.message}`);
    const result: Record<string, string> = {};
    for (const row of data ?? []) {
      result[String((row as Row).key)] = String((row as Row).value);
    }
    return result;
  }

  async setMeta(key: string, value: string): Promise<void> {
    const { error } = await this.client
      .from('app_meta')
      .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) throw new Error(`setMeta: ${error.message}`);
  }

  async getSubscription(email: string): Promise<Subscription | null> {
    const { data, error } = await this.client
      .from('subscriptions')
      .select('*')
      .eq('email', email.trim().toLowerCase())
      .maybeSingle();
    if (error) throw new Error(`getSubscription: ${error.message}`);
    return data ? subscriptionFromRow(data as Row) : null;
  }

  async upsertSubscription(subscription: Subscription): Promise<Subscription> {
    const row = subscriptionToRow(subscription);
    const { data, error } = await this.client
      .from('subscriptions')
      .upsert(row, { onConflict: 'email' })
      .select('*')
      .single();
    if (error) throw new Error(`upsertSubscription: ${error.message}`);
    return subscriptionFromRow(data as Row);
  }

  async listSubscriptions(): Promise<Subscription[]> {
    const { data, error } = await this.client.from('subscriptions').select('*').limit(1000);
    if (error) throw new Error(`listSubscriptions: ${error.message}`);
    return (data ?? []).map((row) => subscriptionFromRow(row as Row));
  }
}

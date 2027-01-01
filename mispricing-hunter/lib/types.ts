// Tipos compartidos por servidor y panel.

export type SourceId = 'mercadolibre' | 'wallapop' | 'ebay' | 'fbmarketplace' | 'vinted' | 'demo';
export type StoreMode = 'demo' | 'supabase';
export type ListingStatus = 'active' | 'bought' | 'discarded';
export type PurchaseStatus = 'open' | 'sold' | 'cancelled';
export type SubscriptionStatus = 'active' | 'cancelled' | 'past_due';

/** Plan de suscripción de un usuario (tabla `subscriptions`). */
export interface Subscription {
  id: string;
  email: string;
  userId: string | null;
  plan: 'free' | 'pro' | 'business';
  status: SubscriptionStatus;
  provider: string;
  providerSubscriptionId: string | null;
  telegramChatId: string | null;
  currentPeriodEnd: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Usuario autenticado (sesión Supabase o modo demo). */
export interface AuthUser {
  id: string;
  email: string;
  plan: 'free' | 'pro' | 'business';
}

/** Anuncio tal como lo entrega un adaptador, antes de normalizar y puntuar. */
export interface RawListing {
  source: SourceId;
  sourceId: string;
  url: string;
  title: string;
  price: number;
  currency: string;
  category?: string | null;
  location?: string | null;
  sellerName?: string | null;
  /** Reputación normalizada 0-100. null = el marketplace no la muestra. */
  sellerReputation?: number | null;
  sellerReviews?: number | null;
  imageUrl?: string | null;
  condition?: string | null;
}

/** Anuncio normalizado y puntuado frente a la mediana de su modelo. */
export interface Listing {
  id: string;
  source: SourceId;
  sourceId: string;
  url: string;
  title: string;
  modelKey: string;
  category: string;
  /** Código de país/zona normalizado (MX, ES, US… o GLOBAL). */
  zone: string;
  location: string | null;
  sellerName: string | null;
  sellerReputation: number | null;
  sellerReviews: number | null;
  imageUrl: string | null;
  condition: string | null;
  price: number;
  currency: string;
  observedAt: string;
  firstSeenAt: string;
  lastSeenAt: string;
  median: number | null;
  /** MAD (desviación absoluta mediana) del modelo y zona; base del z-score robusto. */
  mad: number | null;
  sampleSize: number;
  /** Z-score robusto: positivo = precio por debajo de la mediana. */
  robustZ: number | null;
  /** Descuento frente a la mediana (0.35 = 35% por debajo). */
  discountPct: number | null;
  /** Mediana menos precio, sin comisiones. */
  grossMargin: number | null;
  /** Mediana menos comisión de reventa menos precio. */
  estimatedMargin: number | null;
  isDeal: boolean;
  reputationOk: boolean;
  status: ListingStatus;
  alertedAt: string | null;
}

export interface PricePoint {
  listingId: string;
  modelKey: string;
  source: SourceId;
  zone: string;
  price: number;
  currency: string;
  observedAt: string;
}

export interface Purchase {
  id: string;
  listingId: string | null;
  title: string;
  modelKey: string;
  source: string;
  url: string | null;
  buyPrice: number;
  extraCosts: number;
  currency: string;
  expectedMedian: number | null;
  status: PurchaseStatus;
  salePrice: number | null;
  soldAt: string | null;
  boughtAt: string;
  notes: string | null;
  /** Ganancia realizada (solo si status = sold). */
  netProfit: number | null;
  /** Retorno sobre costo (solo si status = sold). */
  roiPct: number | null;
  /** Ganancia esperada si se vende a la mediana (solo si status = open). */
  expectedProfit: number | null;
}

export interface ModelStat {
  modelKey: string;
  category: string;
  currency: string;
  median: number;
  avg: number;
  min: number;
  max: number;
  sampleSize: number;
  deals: number;
  listings: number;
}

export interface ListingsQuery {
  source?: string;
  category?: string;
  modelKey?: string;
  onlyDeals?: boolean;
  includeBought?: boolean;
  search?: string;
  limit?: number;
}

export interface ModelPriceResult {
  median: number;
  sampleSize: number;
}

/** Almacén de datos: implementación en memoria (demo) o Supabase (producción). */
export interface Store {
  readonly mode: StoreMode;
  ensureReady(): Promise<void>;
  upsertListings(listings: Listing[]): Promise<void>;
  getListings(query?: ListingsQuery): Promise<Listing[]>;
  getListing(id: string): Promise<Listing | null>;
  setListingStatus(id: string, status: ListingStatus): Promise<void>;
  markAlerted(ids: string[], at: string): Promise<void>;
  addPricePoints(points: PricePoint[]): Promise<void>;
  getModelPricePoints(modelKey: string, currency: string, sinceIso: string, zone?: string): Promise<PricePoint[]>;
  getRecentPricePoints(sinceIso: string): Promise<PricePoint[]>;
  getCachedResponse(key: string): Promise<string | null>;
  setCachedResponse(key: string, body: string, ttlSeconds: number): Promise<void>;
  listPurchases(): Promise<Purchase[]>;
  getPurchase(id: string): Promise<Purchase | null>;
  createPurchase(purchase: Purchase): Promise<Purchase>;
  updatePurchase(id: string, patch: Partial<Purchase>): Promise<Purchase | null>;
  getMeta(): Promise<Record<string, string>>;
  setMeta(key: string, value: string): Promise<void>;
  getSubscription(email: string): Promise<Subscription | null>;
  upsertSubscription(subscription: Subscription): Promise<Subscription>;
  listSubscriptions(): Promise<Subscription[]>;
}

/** Resumen de una ejecución del pipeline. */
export interface ScanSummary {
  trigger: 'cron' | 'manual';
  startedAt: string;
  finishedAt: string;
  mode: StoreMode;
  sources: Array<{
    source: string;
    ok: boolean;
    via?: string;
    fetched: number;
    saved: number;
    message?: string;
  }>;
  listingsScanned: number;
  deals: number;
  newAlerts: number;
  telegram: { sent: number; failed: number; skipped?: string };
}

export interface DashboardSummary {
  activeListings: number;
  activeDeals: number;
  avgDealDiscount: number | null;
  potentialMargin: number;
  openPurchases: number;
  realizedPnl: number;
  soldCount: number;
}

/** Estado persistido de cada fuente tras el último escaneo. */
export interface SourceStatus {
  source: string;
  status: 'ok' | 'degraded' | 'blocked' | 'unknown';
  items: number;
  latencyMs: number;
  at: string;
  via?: string;
  message?: string | null;
}

/** Una fila de telemetría por fuente, búsqueda y ejecución. */
export interface ScraperRunLog {
  at: string;
  source: string;
  query: string;
  via: string;
  items: number;
  latencyMs: number;
  status: 'ok' | 'degraded' | 'blocked';
  note?: string;
}

export interface DashboardData {
  mode: StoreMode;
  now: string;
  listings: Listing[];
  models: ModelStat[];
  purchases: Purchase[];
  summary: DashboardSummary;
  meta: Record<string, string>;
  sourceStatus: Record<string, SourceStatus>;
  config: {
    resaleFeePct: number;
    dealDiscountThreshold: number;
    dealZThreshold: number;
    minSellerReputation: number;
    medianWindowDays: number;
    defaultCurrency: string;
  };
  telegramConfigured: boolean;
}

export interface PriceHistoryPoint {
  day: string;
  avgPrice: number;
  minPrice: number;
  maxPrice: number;
  count: number;
}

export interface PriceHistoryResponse {
  modelKey: string;
  currency: string;
  median: number | null;
  sampleSize: number;
  points: PriceHistoryPoint[];
}

/** Respuesta de GET /api/health (público, sin auth). */
export interface HealthResponse {
  status: 'ok';
  mode: StoreMode;
  time: string;
  version: string;
}

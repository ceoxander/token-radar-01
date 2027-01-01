// Lee la configuración desde variables de entorno en cada llamada.
// Así el mismo build funciona en local, en Vercel y en modo demo sin credenciales.

import type { StoreMode } from './types';

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function int(name: string, fallback: number): number {
  return Math.round(num(name, fallback));
}

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw) return fallback;
  return ['1', 'true', 'yes', 'on', 'si', 'sí'].includes(raw.trim().toLowerCase());
}

function list(name: string, fallback: string[]): string[] {
  const raw = process.env[name];
  if (!raw) return fallback;
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export interface AppConfig {
  mode: StoreMode;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  supabaseAnonKey: string;
  dashboardUser: string;
  dashboardPassword: string;
  cronSecret: string;
  telegramBotToken: string;
  telegramChatId: string;
  telegramChannelId: string;
  appUrl: string;
  medianWindowDays: number;
  dealDiscountThreshold: number;
  dealZThreshold: number;
  minSellerReputation: number;
  minModelObservations: number;
  resaleFeePct: number;
  scraperSources: string[];
  scrapeQueries: string[];
  meliSite: string;
  ebayDomain: string;
  wallapopLat: number;
  wallapopLng: number;
  wallapopRadius: number;
  enableFbMarketplace: boolean;
  respectRobots: boolean;
  meliAccessToken: string;
  ebayClientId: string;
  ebayClientSecret: string;
  ebayAccessToken: string;
  cacheTtlSeconds: number;
  domainRateLimitMs: number;
  httpMaxRetries: number;
  httpTimeoutMs: number;
  maxResultsPerSource: number;
  proxyUrl: string;
}

export function getConfig(): AppConfig {
  // Acepta también los nombres del panel de Supabase (NEXT_PUBLIC_*).
  const supabaseUrl = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  const hasSupabase = Boolean(supabaseUrl && supabaseServiceRoleKey);

  return {
    mode: hasSupabase ? 'supabase' : 'demo',
    supabaseUrl,
    supabaseServiceRoleKey,
    supabaseAnonKey: (
      process.env.SUPABASE_ANON_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
      ''
    ).trim(),
    dashboardUser: process.env.DASHBOARD_USER?.trim() || 'admin',
    dashboardPassword: process.env.DASHBOARD_PASSWORD ?? '',
    cronSecret: process.env.CRON_SECRET ?? '',
    telegramBotToken: (process.env.TELEGRAM_BOT_TOKEN ?? '').trim(),
    telegramChatId: (process.env.TELEGRAM_CHAT_ID ?? '').trim(),
    telegramChannelId: (process.env.TELEGRAM_CHANNEL_ID ?? '').trim(),
    appUrl: (process.env.APP_URL ?? '').trim() || 'http://localhost:3000',
    medianWindowDays: int('MEDIAN_WINDOW_DAYS', 30),
    dealDiscountThreshold: num('DEAL_DISCOUNT_THRESHOLD', 0.35),
    dealZThreshold: num('DEAL_Z_THRESHOLD', 3.0),
    minSellerReputation: num('MIN_SELLER_REPUTATION', 70),
    minModelObservations: int('MIN_MODEL_OBSERVATIONS', 3),
    resaleFeePct: num('RESALE_FEE_PCT', 0.13),
    scraperSources: list('SCRAPER_SOURCES', ['mercadolibre', 'wallapop', 'ebay', 'vinted']),
    scrapeQueries: list('SCRAPE_QUERIES', [
      'iphone 13 128gb',
      'iphone 14 128gb',
      'macbook air m1',
      'macbook air m2',
      'ipad air',
      'playstation 5',
      'nintendo switch oled',
      'steam deck',
      'rtx 3060',
      'rtx 4070',
      'airpods pro',
      'galaxy s23',
    ]),
    meliSite: (process.env.MELI_SITE ?? 'MLM').trim().toUpperCase(),
    ebayDomain: (process.env.EBAY_DOMAIN ?? 'ebay.com').trim().toLowerCase(),
    wallapopLat: num('WALLAPOP_LAT', 40.4168),
    wallapopLng: num('WALLAPOP_LNG', -3.7038),
    wallapopRadius: int('WALLAPOP_RADIUS', 50000),
    enableFbMarketplace: bool('ENABLE_FB_MARKETPLACE', false),
    respectRobots: bool('RESPECT_ROBOTS', false),
    meliAccessToken: (process.env.MELI_ACCESS_TOKEN ?? '').trim(),
    ebayClientId: (process.env.EBAY_CLIENT_ID ?? '').trim(),
    ebayClientSecret: (process.env.EBAY_CLIENT_SECRET ?? '').trim(),
    ebayAccessToken: (process.env.EBAY_ACCESS_TOKEN ?? '').trim(),
    cacheTtlSeconds: int('CACHE_TTL_MINUTES', 10) * 60,
    domainRateLimitMs: int('DOMAIN_RATE_LIMIT_MS', 2000),
    httpMaxRetries: Math.max(1, int('HTTP_MAX_RETRIES', 3)),
    httpTimeoutMs: int('HTTP_TIMEOUT_MS', 15000),
    maxResultsPerSource: int('MAX_RESULTS_PER_SOURCE', 30),
    proxyUrl: (process.env.SCRAPER_PROXY_URL ?? '').trim(),
  };
}

export function telegramConfigured(): boolean {
  const cfg = getConfig();
  return Boolean(cfg.telegramBotToken && cfg.telegramChatId);
}

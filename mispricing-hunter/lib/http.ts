// Cliente HTTP robusto: reintentos con backoff, rotación de user-agent,
// caché de 10 minutos, límite por dominio y comprobación opcional de robots.txt.

import { Agent, ProxyAgent, fetch as undiciFetch } from 'undici';
import { getConfig } from './config';
import { waitForDomain } from './rateLimit';
import { isAllowedByRobots } from './robots';
import { getStore } from './store';

interface ProxyGlobal {
  __mhProxyAgents?: Map<string, ProxyAgent>;
  __mhDefaultAgent?: Agent;
}

/** Reutiliza un ProxyAgent por URL de proxy (solo si SCRAPER_PROXY_URL está definido). */
function getProxyAgent(proxyUrl: string): ProxyAgent {
  const g = globalThis as unknown as ProxyGlobal;
  if (!g.__mhProxyAgents) g.__mhProxyAgents = new Map();
  const existing = g.__mhProxyAgents.get(proxyUrl);
  if (existing) return existing;
  const agent = new ProxyAgent(proxyUrl);
  g.__mhProxyAgents.set(proxyUrl, agent);
  return agent;
}

/**
 * Agent propio de undici para las peticiones sin proxy.
 * Evita depender del dispatcher global: cheerio carga su propia copia de undici
 * y algunos sitios (Vinted/Cloudflare) rechazan las peticiones con ese fingerprint.
 */
function getDefaultAgent(): Agent {
  const g = globalThis as unknown as ProxyGlobal;
  if (!g.__mhDefaultAgent) g.__mhDefaultAgent = new Agent();
  return g.__mhDefaultAgent;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

// User-agents de navegadores reales; se rotan en cada petición.
const USER_AGENTS = [
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:126.0) Gecko/20100101 Firefox/126.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0',
];

interface MemoryCacheEntry {
  body: string;
  expiresAt: number;
}

function memoryCache(): Map<string, MemoryCacheEntry> {
  const g = globalThis as { __mhHttpCache?: Map<string, MemoryCacheEntry> };
  if (!g.__mhHttpCache) g.__mhHttpCache = new Map();
  return g.__mhHttpCache;
}

function nextUserAgent(): string {
  const g = globalThis as { __mhUaIndex?: number };
  const index = g.__mhUaIndex ?? 0;
  g.__mhUaIndex = index + 1;
  return USER_AGENTS[index % USER_AGENTS.length];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface FetchTextOptions {
  headers?: Record<string, string>;
  accept?: string;
  language?: string;
  cacheTtlSeconds?: number;
  skipCache?: boolean;
  timeoutMs?: number;
}

function cacheKey(url: string, options: FetchTextOptions): string {
  return `${url}|${options.accept ?? ''}|${options.language ?? ''}`;
}

/**
 * Descarga el texto de una URL con todas las protecciones del scraper.
 * Lanza HttpError si la petición falla tras los reintentos.
 */
export async function fetchText(url: string, options: FetchTextOptions = {}): Promise<string> {
  const cfg = getConfig();
  const ttl = options.cacheTtlSeconds ?? cfg.cacheTtlSeconds;
  const key = cacheKey(url, options);
  const store = getStore();

  // 1. Caché en memoria y luego en Supabase (si está configurado).
  if (ttl > 0 && !options.skipCache) {
    const local = memoryCache().get(key);
    if (local && local.expiresAt > Date.now()) return local.body;

    const persisted = await store.getCachedResponse(key).catch(() => null);
    if (persisted !== null) {
      memoryCache().set(key, { body: persisted, expiresAt: Date.now() + ttl * 1000 });
      return persisted;
    }
  }

  // 2. robots.txt opcional.
  if (cfg.respectRobots) {
    const allowed = await isAllowedByRobots(url);
    if (!allowed) {
      throw new HttpError(451, 'robots.txt no permite esta URL');
    }
  }

  const host = new URL(url).hostname;
  const maxAttempts = Math.max(1, cfg.httpMaxRetries);
  let lastError: HttpError | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    // 3. Límite por dominio antes de cada intento.
    await waitForDomain(host);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? cfg.httpTimeoutMs);

    let response: Response;
    try {
      const requestInit: RequestInit = {
        method: 'GET',
        redirect: 'follow',
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          'User-Agent': nextUserAgent(),
          Accept: options.accept ?? 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': options.language ?? 'es-ES,es;q=0.9,en;q=0.8',
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
          ...options.headers,
        },
      };
      // Siempre undici con un dispatcher explícito (proxy si existe, propio si no).
      const dispatchOptions = {
        method: 'GET',
        redirect: 'follow',
        headers: requestInit.headers,
        signal: controller.signal,
        dispatcher: cfg.proxyUrl ? getProxyAgent(cfg.proxyUrl) : getDefaultAgent(),
      } as unknown as Parameters<typeof undiciFetch>[1];
      response = (await undiciFetch(url, dispatchOptions)) as unknown as Response;
    } catch (error) {
      clearTimeout(timeout);
      const message = error instanceof Error ? error.message : 'Error de red';
      lastError = new HttpError(0, `Red: ${message}`);
      if (attempt < maxAttempts) {
        await sleep(backoffDelay(attempt));
        continue;
      }
      break;
    }
    clearTimeout(timeout);

    // 4. Respuesta correcta: guardar en caché y devolver.
    if (response.ok) {
      const body = await response.text();
      if (ttl > 0) {
        memoryCache().set(key, { body, expiresAt: Date.now() + ttl * 1000 });
        await store.setCachedResponse(key, body, ttl).catch(() => undefined);
      }
      return body;
    }

    const status = response.status;
    lastError = new HttpError(status, `HTTP ${status}`);

    // Errores que no mejoran reintentando.
    if (status === 400 || status === 401 || status === 403 || status === 404 || status === 410 || status === 451) {
      break;
    }

    // 5. 429 o 5xx: backoff con jitter y, si hay Retry-After, se respeta.
    if (attempt < maxAttempts) {
      let delay = backoffDelay(attempt);
      if (status === 429) {
        const retryAfter = Number(response.headers.get('retry-after'));
        if (Number.isFinite(retryAfter) && retryAfter > 0) {
          delay = Math.min(10000, retryAfter * 1000);
        }
      }
      await sleep(delay);
    }
  }

  throw lastError ?? new HttpError(0, 'Petición fallida');
}

function backoffDelay(attempt: number): number {
  const base = 500 * Math.pow(2, attempt - 1);
  const jitter = Math.floor(Math.random() * 250);
  return base + jitter;
}

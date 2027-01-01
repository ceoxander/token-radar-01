// Adaptador de Wallapop: JSON público de su buscador web con respaldo en el HTML embebido.

import * as cheerio from 'cheerio';
import { getConfig } from '../config';
import { fetchText, HttpError } from '../http';
import { inferCategory } from '../normalize';
import type { RawListing } from '../types';
import type { SourceAdapter, SourceContext, SourceFetchResult } from './types';

interface WallapopUser {
  id?: string;
  micro_name?: string;
  score?: number | string;
  reviews?: number | string;
}

interface WallapopLocation {
  latitude?: number;
  longitude?: number;
  country_code?: string;
  city?: string;
}

interface WallapopItem {
  id?: string;
  title?: string;
  web_slug?: string;
  price?: number | string | { amount?: number | string; currency?: string };
  currency?: string;
  description?: string;
  location?: WallapopLocation;
  user?: WallapopUser;
  images?: Array<{ urls?: Record<string, string>; url?: string }>;
  flags?: { suspended?: boolean; reserved?: boolean; sold?: boolean };
}

/** Nota 0-100 a partir de la puntuación de Wallapop (normalmente 0-5) y sus reseñas. */
function wallapopReputation(user: WallapopUser | undefined): number | null {
  if (!user) return null;
  const raw = typeof user.score === 'string' ? Number(user.score.replace(',', '.')) : user.score;
  if (raw === undefined || !Number.isFinite(raw) || raw <= 0) return null;
  const reviews = typeof user.reviews === 'string' ? Number(user.reviews) : user.reviews ?? 0;
  const normalized = raw <= 5 ? raw * 20 : raw;
  // Sin reseñas no se puede confirmar que el vendedor sea fiable.
  if (!reviews || reviews <= 0) return null;
  return Math.round(Math.max(0, Math.min(100, normalized)));
}

function wallapopPrice(item: WallapopItem): { price: number; currency: string } | null {
  let priceValue: number | null = null;
  let currency = item.currency ?? 'EUR';
  if (typeof item.price === 'number') {
    priceValue = item.price;
  } else if (typeof item.price === 'string') {
    priceValue = Number(item.price.replace(',', '.'));
  } else if (item.price && typeof item.price === 'object') {
    const amount = item.price.amount;
    priceValue = typeof amount === 'number' ? amount : Number(String(amount ?? '').replace(',', '.'));
    if (item.price.currency) currency = item.price.currency;
  }
  if (priceValue === null || !Number.isFinite(priceValue) || priceValue <= 0) return null;
  return { price: Math.round(priceValue * 100) / 100, currency };
}

function mapWallapopItem(item: WallapopItem, index: number): RawListing | null {
  if (!item.title) return null;
  if (item.flags?.sold || item.flags?.suspended) return null;
  const price = wallapopPrice(item);
  if (!price) return null;
  const sourceId = String(item.id ?? item.web_slug ?? `wallapop-${index}`);
  const slug = item.web_slug ?? sourceId;
  const image =
    item.images?.[0]?.urls?.large ??
    item.images?.[0]?.urls?.medium ??
    item.images?.[0]?.url ??
    null;
  const locationParts = [item.location?.city, item.location?.country_code].filter(Boolean);
  // Si no hay ciudad, se usa la distancia aproximada de la búsqueda configurada.
  const location = locationParts.length
    ? locationParts.join(', ')
    : item.location?.latitude !== undefined && item.location?.longitude !== undefined
      ? `${Number(item.location.latitude).toFixed(2)}, ${Number(item.location.longitude).toFixed(2)}`
      : null;

  return {
    source: 'wallapop',
    sourceId,
    url: `https://www.wallapop.com/item/${slug}`,
    title: item.title.trim(),
    price: price.price,
    currency: price.currency,
    category: inferCategory(item.title),
    location,
    sellerName: item.user?.micro_name ?? null,
    sellerReputation: wallapopReputation(item.user),
    sellerReviews: item.user?.reviews !== undefined ? Number(item.user.reviews) : null,
    imageUrl: image,
    condition: null,
  };
}

async function fetchFromSearchApi(query: string, maxResults: number): Promise<RawListing[]> {
  const cfg = getConfig();
  const params = new URLSearchParams({
    keywords: query,
    latitude: String(cfg.wallapopLat),
    longitude: String(cfg.wallapopLng),
    max_distance: String(cfg.wallapopRadius),
    filters_source: 'quick_filters',
  });
  const url = `https://api.wallapop.com/api/v3/general/search?${params.toString()}`;
  const body = await fetchText(url, {
    accept: 'application/json, text/plain, */*',
    language: 'es-ES,es;q=0.9',
    headers: {
      Origin: 'https://www.wallapop.com',
      Referer: 'https://www.wallapop.com/',
      'X-DeviceOS': '0',
    },
    skipCache: true,
    timeoutMs: 12000,
  });
  const data = JSON.parse(body) as { search_objects?: WallapopItem[] };
  const listings: RawListing[] = [];
  for (let i = 0; i < (data.search_objects ?? []).length && listings.length < maxResults; i++) {
    const mapped = mapWallapopItem((data.search_objects ?? [])[i], i);
    if (mapped) listings.push(mapped);
  }
  return listings;
}

/** Busca recursivamente objetos que parezcan anuncios dentro del JSON embebido en el HTML. */
function collectEmbeddedListings(value: unknown, found: WallapopItem[], depth = 0): void {
  if (depth > 7 || found.length >= 60 || value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const entry of value) collectEmbeddedListings(entry, found, depth + 1);
    return;
  }
  const obj = value as Record<string, unknown>;
  if (
    typeof obj.title === 'string' &&
    (typeof obj.web_slug === 'string' || typeof obj.id === 'string') &&
    (typeof obj.price === 'number' || typeof obj.price === 'object' || typeof obj.price === 'string')
  ) {
    found.push(obj as WallapopItem);
    return;
  }
  for (const child of Object.values(obj)) collectEmbeddedListings(child, found, depth + 1);
}

function parseHtml(html: string, maxResults: number): RawListing[] {
  const $ = cheerio.load(html);
  const rawFound: WallapopItem[] = [];
  $('script[type="application/json"]').each((_, element) => {
    const text = $(element).text();
    if (!text || !text.includes('"title"') || !text.includes('"price"')) return;
    try {
      collectEmbeddedListings(JSON.parse(text), rawFound, 0);
    } catch {
      // JSON inválido o truncado: se ignora este bloque.
    }
  });

  const listings: RawListing[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawFound.length && listings.length < maxResults; i++) {
    const mapped = mapWallapopItem(rawFound[i], i);
    if (!mapped || seen.has(mapped.sourceId)) continue;
    seen.add(mapped.sourceId);
    listings.push(mapped);
  }
  return listings;
}

export const wallapopAdapter: SourceAdapter = {
  id: 'wallapop',
  label: 'Wallapop',

  async fetchListings(context: SourceContext): Promise<SourceFetchResult> {
    const cfg = getConfig();
    const notes: string[] = [];
    let blocked = false;

    // 1. Intento principal: JSON del buscador web (mismo que usa la web pública).
    try {
      const listings = await fetchFromSearchApi(context.query, context.maxResults);
      if (listings.length > 0) return { source: 'wallapop', ok: true, via: 'api', listings };
      notes.push('API web sin resultados');
    } catch (error) {
      if (error instanceof HttpError) {
        notes.push(`API web HTTP ${error.status}`);
        if (error.status === 403 || error.status === 401 || error.status === 451) blocked = true;
      } else {
        notes.push(`API web ${error instanceof Error ? error.message : 'error'}`);
      }
    }

    // 2. Respaldo: HTML de la búsqueda con JSON embebido.
    try {
      const params = new URLSearchParams({
        keywords: context.query,
        latitude: String(cfg.wallapopLat),
        longitude: String(cfg.wallapopLng),
        max_distance: String(cfg.wallapopRadius),
      });
      const html = await fetchText(`https://www.wallapop.com/search?${params.toString()}`, {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        language: 'es-ES,es;q=0.9',
      });
      const listings = parseHtml(html, context.maxResults);
      if (listings.length > 0) return { source: 'wallapop', ok: true, via: 'json-embed', listings };
      notes.push('HTML sin anuncios embebidos (la web los carga por JavaScript)');
    } catch (error) {
      notes.push(error instanceof HttpError ? `HTML HTTP ${error.status}` : `HTML ${error instanceof Error ? error.message : 'error'}`);
    }

    return {
      source: 'wallapop',
      ok: false,
      listings: [],
      message: notes.join(' | '),
      blocked,
    };
  },
};

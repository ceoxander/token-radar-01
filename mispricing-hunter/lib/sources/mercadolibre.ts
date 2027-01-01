// Adaptador de MercadoLibre: HTML público de listados con respaldo en la API oficial.

import * as cheerio from 'cheerio';
import { getConfig } from '../config';
import { fetchText, HttpError } from '../http';
import { buildModelKey, detectCurrency, inferCategory, parsePrice, slugifyQuery } from '../normalize';
import type { RawListing } from '../types';
import type { SourceAdapter, SourceContext, SourceFetchResult } from './types';

const MELI_SITES: Record<string, { domain: string; currency: string }> = {
  MLM: { domain: 'mercadolibre.com.mx', currency: 'MXN' },
  MLA: { domain: 'mercadolibre.com.ar', currency: 'ARS' },
  MCO: { domain: 'mercadolibre.com.co', currency: 'COP' },
  MLC: { domain: 'mercadolibre.cl', currency: 'CLP' },
  MLU: { domain: 'mercadolibre.com.uy', currency: 'UYU' },
  MPE: { domain: 'mercadolibre.com.pe', currency: 'PEN' },
  MLB: { domain: 'mercadolivre.com.br', currency: 'BRL' },
};

function siteConfig(siteId: string): { domain: string; currency: string } {
  return MELI_SITES[siteId] ?? MELI_SITES.MLM;
}

/** Quita el hash y los parámetros de seguimiento de una URL de MercadoLibre. */
function cleanUrl(href: string): string {
  try {
    const url = new URL(href, 'https://www.mercadolibre.com');
    url.hash = '';
    const params = new URLSearchParams();
    url.searchParams.forEach((value, key) => {
      if (!key.toLowerCase().startsWith('utm_') && !key.toLowerCase().startsWith('polycard')) {
        params.append(key, value);
      }
    });
    url.search = params.toString();
    return url.toString();
  } catch {
    return href;
  }
}

/** Traduce el texto de reputación visible en la tarjeta a una nota 0-100. */
function meliReputationFromText(text: string): number | null {
  if (!text) return null;
  const t = text.toLowerCase();
  if (t.includes('tienda oficial')) return 95;
  if (t.includes('platinum')) return 94;
  if (t.includes('gold')) return 90;
  if (t.includes('silver')) return 85;
  if (t.includes('mercadolider') || t.includes('mercado líder') || t.includes('mercado lider')) return 85;
  if (t.includes('vendedor destacado') || t.includes('buena reputación') || t.includes('buena reputacion')) return 80;
  return null;
}

/** Reputación del vendedor en la API oficial a partir de level_id y power_seller_status. */
function meliReputationFromApi(levelId: string | undefined, powerStatus: string | undefined): number | null {
  const levels: Record<string, number> = {
    '5_green': 90,
    '4_light_green': 80,
    '3_yellow': 70,
    '2_orange': 55,
    '1_red': 35,
  };
  const base = levelId ? levels[levelId] ?? null : null;
  if (base === null) return null;
  const bonus = powerStatus === 'platinum' ? 5 : powerStatus === 'gold' ? 3 : powerStatus === 'silver' ? 1 : 0;
  return Math.min(100, base + bonus);
}

function extractId(href: string, fallback: string): string {
  const match = href.match(/\/(ML[A-Z]-?\d+)/) ?? href.match(/\/(\d{6,})/);
  return match ? match[1] : fallback;
}

function parseHtml(html: string, currency: string, maxResults: number): RawListing[] {
  const $ = cheerio.load(html);
  let cards = $('li.ui-search-layout__item');
  if (cards.length === 0) cards = $('div.poly-card');
  if (cards.length === 0) cards = $('div.ui-search-result__wrapper');

  const listings: RawListing[] = [];
  const seen = new Set<string>();

  cards.each((index, element) => {
    if (listings.length >= maxResults) return;
    const card = $(element);

    const titleAnchor = card.find('a.poly-component__title').first();
    const title =
      titleAnchor.text().trim() ||
      card.find('h2.ui-search-item__title').first().text().trim() ||
      card.find('h3').first().text().trim();
    if (!title) return;

    let href =
      titleAnchor.attr('href') ??
      card.find('a.ui-search-link').first().attr('href') ??
      card.find('a').first().attr('href') ??
      '';
    if (!href) return;
    href = cleanUrl(href);
    const sourceId = extractId(href, `ml-${buildModelKey(title).replace(/\s+/g, '-')}-${index}`);
    if (seen.has(sourceId)) return;
    seen.add(sourceId);

    // Precio: parte entera + centavos cuando existen.
    let priceText = '';
    const amount = card.find('.andes-money-amount').first();
    const fraction = amount.find('.andes-money-amount__fraction').first().text().trim();
    const cents = amount.find('.andes-money-amount__cents').first().text().trim();
    if (fraction) {
      const cleanFraction = fraction.replace(/[^\d]/g, '');
      priceText = cents ? `${cleanFraction}.${cents.replace(/[^\d]/g, '')}` : cleanFraction;
    } else {
      priceText =
        card.find('meta[itemprop="price"]').attr('content') ??
        card.find('.price-tag-fraction').first().text().trim();
    }
    const price = parsePrice(priceText);
    if (price === null) return;

    const sellerBlock = card.find('.poly-component__seller, .ui-search-item__seller-info-text').first().text().trim();
    const badgeText = card.find('.poly-component__seller-reputation, .ui-search-reputation, .poly-reputation').first().text().trim();
    const sellerReputation = meliReputationFromText(`${sellerBlock} ${badgeText} ${card.text().slice(0, 600)}`);
    const sellerName = sellerBlock.replace(/^por\s+/i, '').trim() || null;
    const location = card.find('.poly-component__location, .ui-search-item__location').first().text().trim() || null;
    const imageUrl =
      card.find('img.poly-component__picture').attr('data-src') ??
      card.find('img').first().attr('data-src') ??
      card.find('img').first().attr('src') ??
      null;
    const condition = card.find('.poly-component__attributes, .ui-search-item__attributes').first().text().trim() || null;

    listings.push({
      source: 'mercadolibre',
      sourceId,
      url: href,
      title,
      price,
      currency: detectCurrency(card.find('.andes-money-amount__currency-symbol').first().text(), currency),
      category: inferCategory(title),
      location,
      sellerName,
      sellerReputation,
      sellerReviews: null,
      imageUrl,
      condition,
    });
  });

  return listings;
}

interface MeliApiItem {
  id?: string;
  title?: string;
  permalink?: string;
  price?: number;
  currency_id?: string;
  condition?: string;
  thumbnail?: string;
  address?: { city_name?: string; state_name?: string };
  seller?: {
    id?: number;
    nickname?: string;
    seller_reputation?: {
      level_id?: string;
      power_seller_status?: string;
      transactions?: { total?: number };
    };
  };
}

async function fetchFromApi(query: string, siteId: string, token: string, maxResults: number): Promise<RawListing[]> {
  const url = `https://api.mercadolibre.com/sites/${encodeURIComponent(siteId)}/search?q=${encodeURIComponent(query)}&limit=${Math.min(maxResults, 50)}`;
  const body = await fetchText(url, {
    accept: 'application/json',
    language: 'es-419,es;q=0.9',
    headers: { Authorization: `Bearer ${token}` },
    skipCache: true,
    timeoutMs: 12000,
  });
  const data = JSON.parse(body) as { results?: MeliApiItem[] };
  const site = siteConfig(siteId);
  const listings: RawListing[] = [];

  for (const item of data.results ?? []) {
    if (!item.id || !item.title || !item.permalink || typeof item.price !== 'number') continue;
    const reputation = meliReputationFromApi(
      item.seller?.seller_reputation?.level_id,
      item.seller?.seller_reputation?.power_seller_status,
    );
    const city = item.address?.city_name;
    const state = item.address?.state_name;
    listings.push({
      source: 'mercadolibre',
      sourceId: item.id,
      url: item.permalink,
      title: item.title,
      price: item.price,
      currency: item.currency_id || site.currency,
      category: inferCategory(item.title),
      location: [city, state].filter(Boolean).join(', ') || null,
      sellerName: item.seller?.nickname ?? null,
      sellerReputation: reputation,
      sellerReviews: item.seller?.seller_reputation?.transactions?.total ?? null,
      imageUrl: item.thumbnail ?? null,
      condition: item.condition ?? null,
    });
    if (listings.length >= maxResults) break;
  }
  return listings;
}

export const mercadoLibreAdapter: SourceAdapter = {
  id: 'mercadolibre',
  label: 'MercadoLibre',

  async fetchListings(context: SourceContext): Promise<SourceFetchResult> {
    const cfg = getConfig();
    const site = siteConfig(cfg.meliSite);
    const slug = slugifyQuery(context.query);
    const htmlUrl = `https://listado.${site.domain}/${slug}`;
    const notes: string[] = [];

    // 1. Intento principal: HTML público del listado.
    try {
      const html = await fetchText(htmlUrl, {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        language: 'es-MX,es;q=0.9,en;q=0.6',
        headers: { 'Upgrade-Insecure-Requests': '1' },
      });

      // MercadoLibre redirige a verificación de cuenta cuando detecta tráfico automatizado.
      if (html.includes('account-verification') || html.includes('gz/account-verification')) {
        notes.push('HTML redirigido a verificación de cuenta');
      } else {
        const listings = parseHtml(html, site.currency, context.maxResults);
        if (listings.length > 0) {
          return { source: 'mercadolibre', ok: true, via: 'html', listings };
        }
        notes.push('HTML sin anuncios parseables (posible cambio de maquetación o bloqueo)');
      }
    } catch (error) {
      notes.push(error instanceof HttpError ? `HTML HTTP ${error.status}` : `HTML ${error instanceof Error ? error.message : 'error'}`);
    }

    // 2. Respaldo: API oficial con token de acceso.
    if (cfg.meliAccessToken) {
      try {
        const listings = await fetchFromApi(context.query, cfg.meliSite, cfg.meliAccessToken, context.maxResults);
        if (listings.length > 0) {
          return { source: 'mercadolibre', ok: true, via: 'api', listings };
        }
        notes.push('API oficial sin resultados');
      } catch (error) {
        notes.push(`API ${error instanceof Error ? error.message : 'error'}`);
      }
    } else {
      notes.push('Sin MELI_ACCESS_TOKEN para el respaldo de la API oficial');
    }

    const blocked = notes.some((note) => note.includes('verificación') || note.includes('HTTP 403') || note.includes('HTTP 401'));
    return {
      source: 'mercadolibre',
      ok: false,
      listings: [],
      message: notes.join(' | '),
      blocked,
    };
  },
};

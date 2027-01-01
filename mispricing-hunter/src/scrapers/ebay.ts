// Fuente eBay: HTML público de búsqueda con respaldo en el Browse API oficial.

import * as cheerio from 'cheerio';
import { getConfig, type AppConfig } from '../../lib/config';
import { fetchText, HttpError } from '../../lib/http';
import { detectCurrency, inferCategory, parsePrice } from '../../lib/normalize';
import type { RawListing } from '../../lib/types';
import type { Source, SourceContext, SourcePayload } from './types';

export const EBAY_DOMAIN_CURRENCY: Record<string, string> = {
  'ebay.com': 'USD',
  'ebay.es': 'EUR',
  'ebay.co.uk': 'GBP',
  'ebay.de': 'EUR',
  'ebay.fr': 'EUR',
  'ebay.it': 'EUR',
  'ebay.com.mx': 'MXN',
  'ebay.ca': 'CAD',
  'ebay.com.au': 'AUD',
};

export const EBAY_DOMAIN_MARKETPLACE: Record<string, string> = {
  'ebay.com': 'EBAY_US',
  'ebay.es': 'EBAY_ES',
  'ebay.co.uk': 'EBAY_GB',
  'ebay.de': 'EBAY_DE',
  'ebay.fr': 'EBAY_FR',
  'ebay.it': 'EBAY_IT',
  'ebay.com.mx': 'EBAY_MX',
  'ebay.ca': 'EBAY_CA',
  'ebay.com.au': 'EBAY_AU',
};

export function ebayItemId(href: string, fallback: string): string {
  const match = href.match(/\/itm\/(?:[^/]+\/)?(\d{9,})/) ?? href.match(/[?&]item=(\d{9,})/);
  return match ? match[1] : fallback;
}

/** Quita parámetros de seguimiento y el hash de una URL de eBay. */
export function cleanEbayUrl(href: string): string {
  try {
    const url = new URL(href, 'https://www.ebay.com');
    url.hash = '';
    const keep = new URLSearchParams();
    url.searchParams.forEach((value, key) => {
      if (!key.toLowerCase().startsWith('utm_') && key !== '_trkparms' && key !== 'hash') {
        keep.append(key, value);
      }
    });
    url.search = keep.toString();
    return url.toString();
  } catch {
    return href;
  }
}

/** Extrae vendedor, porcentaje de feedback y número de valoraciones del texto de la tarjeta. */
export function parseEbaySellerInfo(text: string): {
  sellerName: string | null;
  reputation: number | null;
  reviews: number | null;
} {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return { sellerName: null, reputation: null, reviews: null };
  const percentMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*%/);
  const reputation = percentMatch ? Math.max(0, Math.min(100, Number(percentMatch[1].replace(',', '.')))) : null;
  const reviewsMatch = clean.match(/\((\d[\d.,]*)\)/);
  const reviews = reviewsMatch ? Number(reviewsMatch[1].replace(/[.,]/g, '')) : null;
  const sellerName = clean.replace(/\s*\(.*$/, '').replace(/\s+\d+(?:[.,]\d+)?%\s*.*$/, '').trim() || null;
  return { sellerName, reputation, reviews };
}

/** Parser del HTML de resultados de búsqueda de eBay (tarjetas clásicas y nuevas). */
export function parseEbayHtml(html: string, domainCurrency: string, maxResults: number): RawListing[] {
  const $ = cheerio.load(html);
  const listings: RawListing[] = [];
  const seen = new Set<string>();

  const collect = (selector: string, mode: 'classic' | 'card') => {
    $(selector).each((index, element) => {
      if (listings.length >= maxResults) return;
      const card = $(element);

      let title = '';
      let href = '';
      let priceText = '';
      let sellerText = '';
      let location = '';
      let condition = '';
      let imageUrl: string | null = null;

      if (mode === 'classic') {
        title = card.find('.s-item__title').first().text().trim();
        href = card.find('a.s-item__link').first().attr('href') ?? card.find('a').first().attr('href') ?? '';
        priceText = card.find('.s-item__price').first().text().trim();
        sellerText = card.find('.s-item__seller-info-text').first().text().trim();
        location = card.find('.s-item__location').first().text().trim();
        condition = card.find('.SECONDARY_INFO').first().text().trim();
        imageUrl = card.find('img.s-item__image-img').first().attr('src') ?? null;
      } else {
        title = card.find('.s-card__title').first().text().trim();
        href =
          card.find('a.su-card-container__link').first().attr('href') ??
          card.find('a.s-card__link').first().attr('href') ??
          card.find('a').first().attr('href') ??
          '';
        priceText = card.find('.s-card__price').first().text().trim();
        location = card.find('.s-card__attribute-row').first().text().trim();
        imageUrl = card.find('img.s-card__image').first().attr('src') ?? null;
      }

      if (!title || /shop on ebay/i.test(title)) return;
      if (!href) return;
      const cleanHref = cleanEbayUrl(href);
      const sourceId = ebayItemId(cleanHref, `ebay-${index}-${title.slice(0, 24).replace(/\W+/g, '-')}`);
      if (seen.has(sourceId)) return;
      seen.add(sourceId);

      const price = parsePrice(priceText);
      if (price === null) return;

      const seller = parseEbaySellerInfo(sellerText);
      listings.push({
        source: 'ebay',
        sourceId,
        url: cleanHref,
        title,
        price,
        currency: detectCurrency(priceText, domainCurrency),
        category: inferCategory(title),
        location: location.replace(/^from\s+/i, '').trim() || null,
        sellerName: seller.sellerName,
        sellerReputation: seller.reputation,
        sellerReviews: seller.reviews,
        imageUrl,
        condition: condition || null,
      });
    });
  };

  collect('li.s-item', 'classic');
  if (listings.length === 0) collect('li.s-card', 'card');
  return listings;
}

interface EbaySummaryItem {
  itemId?: string;
  title?: string;
  itemWebUrl?: string;
  price?: { value?: string | number; currency?: string };
  condition?: string;
  itemLocation?: { city?: string; country?: string };
  seller?: { username?: string; feedbackPercentage?: string | number; feedbackScore?: number };
  image?: { imageUrl?: string };
}

/** Parser de la respuesta JSON del Browse API de eBay. */
export function parseEbayApi(body: string, domainCurrency: string, maxResults: number): RawListing[] {
  let data: { itemSummaries?: EbaySummaryItem[] };
  try {
    data = JSON.parse(body) as { itemSummaries?: EbaySummaryItem[] };
  } catch {
    return [];
  }
  const listings: RawListing[] = [];

  for (const item of data.itemSummaries ?? []) {
    if (!item.itemId || !item.title || !item.itemWebUrl) continue;
    const rawPrice = item.price?.value;
    const price = typeof rawPrice === 'number' ? rawPrice : parsePrice(rawPrice);
    if (price === null) continue;
    const feedback = item.seller?.feedbackPercentage;
    const reputation = feedback !== undefined ? Math.max(0, Math.min(100, Number(feedback))) : null;
    listings.push({
      source: 'ebay',
      sourceId: item.itemId,
      url: item.itemWebUrl,
      title: item.title,
      price,
      currency: item.price?.currency ?? domainCurrency,
      category: inferCategory(item.title),
      location: [item.itemLocation?.city, item.itemLocation?.country].filter(Boolean).join(', ') || null,
      sellerName: item.seller?.username ?? null,
      sellerReputation: Number.isFinite(reputation) ? reputation : null,
      sellerReviews: item.seller?.feedbackScore ?? null,
      imageUrl: item.image?.imageUrl ?? null,
      condition: item.condition ?? null,
    });
    if (listings.length >= maxResults) break;
  }
  return listings;
}

interface EbayTokenGlobal {
  __mhEbayToken?: { key: string; token: string; expiresAt: number };
}

async function getEbayAccessToken(cfg: AppConfig): Promise<{ token: string } | { error: string }> {
  if (cfg.ebayAccessToken) return { token: cfg.ebayAccessToken };
  if (!cfg.ebayClientId || !cfg.ebayClientSecret) {
    return { error: 'Sin EBAY_ACCESS_TOKEN ni EBAY_CLIENT_ID/EBAY_CLIENT_SECRET para el Browse API' };
  }

  const g = globalThis as unknown as EbayTokenGlobal;
  const key = `${cfg.ebayClientId}:${cfg.ebayClientSecret.slice(-6)}`;
  const cached = g.__mhEbayToken;
  if (cached && cached.key === key && cached.expiresAt > Date.now() + 60_000) {
    return { token: cached.token };
  }

  const basic = Buffer.from(`${cfg.ebayClientId}:${cfg.ebayClientSecret}`).toString('base64');
  const response = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope',
    cache: 'no-store',
  });
  const data = (await response.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!response.ok || !data?.access_token) {
    return { error: `OAuth de eBay falló (HTTP ${response.status})` };
  }
  g.__mhEbayToken = {
    key,
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in ?? 7200) * 1000,
  };
  return { token: data.access_token };
}

export const ebaySource: Source = {
  id: 'ebay',
  label: 'eBay',

  async fetch(context: SourceContext): Promise<SourcePayload> {
    const cfg = getConfig();
    const domain = cfg.ebayDomain || 'ebay.com';
    const started = Date.now();
    const notes: string[] = [];
    let blocked = false;

    // 1. Intento principal: HTML público de búsqueda.
    try {
      const htmlUrl = `https://www.${domain}/sch/i.html?_nkw=${encodeURIComponent(context.query)}&_ipg=60`;
      const html = await fetchText(htmlUrl, {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        language: domain === 'ebay.es' ? 'es-ES,es;q=0.9' : 'en-US,en;q=0.9',
        headers: { 'Upgrade-Insecure-Requests': '1' },
      });
      if (html.includes('Error Page') && html.includes('ebay')) {
        notes.push('eBay devolvió página de error');
        blocked = true;
      } else {
        return { via: 'html', body: html, notes, blocked: false, latencyMs: Date.now() - started };
      }
    } catch (error) {
      if (error instanceof HttpError) {
        notes.push(`HTML HTTP ${error.status}`);
        if (error.status === 401 || error.status === 403 || error.status === 451) blocked = true;
      } else {
        notes.push(`HTML ${error instanceof Error ? error.message : 'error'}`);
      }
    }

    // 2. Respaldo: Browse API oficial.
    const tokenResult = await getEbayAccessToken(cfg);
    if ('error' in tokenResult) {
      notes.push(tokenResult.error);
    } else {
      try {
        const marketplace = EBAY_DOMAIN_MARKETPLACE[domain] ?? 'EBAY_US';
        const url = `https://api.ebay.com/buy/browse/v1/item_summary/search?q=${encodeURIComponent(context.query)}&limit=${Math.min(context.maxResults, 50)}`;
        const body = await fetchText(url, {
          accept: 'application/json',
          language: 'en-US,en;q=0.9',
          headers: {
            Authorization: `Bearer ${tokenResult.token}`,
            'X-EBAY-C-MARKETPLACE-ID': marketplace,
          },
          skipCache: true,
          timeoutMs: 12000,
        });
        return { via: 'api', body, notes, blocked: false, latencyMs: Date.now() - started };
      } catch (error) {
        notes.push(`Browse API ${error instanceof Error ? error.message : 'error'}`);
      }
    }

    return { via: 'blocked', body: '', notes, blocked, latencyMs: Date.now() - started };
  },

  parse(payload: SourcePayload, context: SourceContext): RawListing[] {
    const cfg = getConfig();
    const domain = cfg.ebayDomain || 'ebay.com';
    const currency = EBAY_DOMAIN_CURRENCY[domain] ?? 'USD';
    if (payload.via === 'html') return parseEbayHtml(payload.body, currency, context.maxResults);
    if (payload.via === 'api') return parseEbayApi(payload.body, currency, context.maxResults);
    return [];
  },
};

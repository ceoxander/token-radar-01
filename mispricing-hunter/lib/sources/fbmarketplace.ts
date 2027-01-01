// Adaptador de Facebook Marketplace (opcional, desactivado por defecto).
// Solo lee HTML público sin iniciar sesión; no evade muros de login, CAPTCHAs ni bloqueos.

import * as cheerio from 'cheerio';
import { getConfig } from '../config';
import { fetchText, HttpError } from '../http';
import { detectCurrency, inferCategory, parsePrice } from '../normalize';
import type { RawListing } from '../types';
import type { SourceAdapter, SourceContext, SourceFetchResult } from './types';

function cleanFbUrl(href: string): string {
  try {
    const url = new URL(href, 'https://www.facebook.com');
    url.hash = '';
    url.search = '';
    return url.toString();
  } catch {
    return href;
  }
}

function parseHtml(html: string, maxResults: number): RawListing[] {
  const $ = cheerio.load(html);
  const listings: RawListing[] = [];
  const seen = new Set<string>();

  // Los anuncios públicos enlazan a /marketplace/item/<id>/.
  $('a[href*="/marketplace/item/"]').each((_, element) => {
    if (listings.length >= maxResults) return;
    const anchor = $(element);
    const href = anchor.attr('href') ?? '';
    const idMatch = href.match(/\/marketplace\/item\/(\d+)/);
    if (!idMatch) return;
    const sourceId = idMatch[1];
    if (seen.has(sourceId)) return;

    // El título y el precio suelen estar en el texto del enlace o de su tarjeta contenedora.
    const container = anchor.closest('div[role="group"], div');
    const text = (container.length ? container : anchor).text().replace(/\s+/g, ' ').trim();
    const priceMatch = text.match(/(?:US\$|\$|€|£)\s?\d[\d.,]*/);
    const priceText = priceMatch?.[0];
    if (!priceText) return;
    const price = parsePrice(priceText);
    if (price === null) return;

    const anchorText = anchor.text().replace(/\s+/g, ' ').trim();
    const title = anchorText || text.replace(priceText, '').trim().slice(0, 120);
    if (!title) return;

    seen.add(sourceId);
    listings.push({
      source: 'fbmarketplace',
      sourceId,
      url: `https://www.facebook.com/marketplace/item/${sourceId}/`,
      title,
      price,
      currency: detectCurrency(priceText, 'USD'),
      category: inferCategory(title),
      location: null,
      sellerName: null,
      sellerReputation: null,
      sellerReviews: null,
      imageUrl: anchor.find('img').first().attr('src') ?? null,
      condition: null,
    });
  });

  return listings;
}

export const fbMarketplaceAdapter: SourceAdapter = {
  id: 'fbmarketplace',
  label: 'FB Marketplace',

  async fetchListings(context: SourceContext): Promise<SourceFetchResult> {
    const cfg = getConfig();
    if (!cfg.enableFbMarketplace) {
      return {
        source: 'fbmarketplace',
        ok: false,
        listings: [],
        message:
          'Desactivado (ENABLE_FB_MARKETPLACE=false): requiere sesión para casi todo el contenido y su ToS prohíbe el scraping',
        blocked: true,
      };
    }

    const url = `https://www.facebook.com/marketplace/search/?query=${encodeURIComponent(context.query)}`;
    try {
      const html = await fetchText(url, {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        language: 'es-LA,es;q=0.9,en;q=0.8',
        headers: { 'Upgrade-Insecure-Requests': '1' },
      });
      const listings = parseHtml(html, context.maxResults);
      if (listings.length > 0) return { source: 'fbmarketplace', ok: true, via: 'html', listings };
      return {
        source: 'fbmarketplace',
        ok: false,
        listings: [],
        message: 'Sin anuncios públicos sin sesión (Facebook exige login o devuelve página de error)',
        blocked: true,
      };
    } catch (error) {
      const message =
        error instanceof HttpError ? `HTTP ${error.status}` : error instanceof Error ? error.message : 'error';
      return {
        source: 'fbmarketplace',
        ok: false,
        listings: [],
        message: `Facebook no devolvió HTML público (${message})`,
        blocked: true,
      };
    }
  },
};

// Fuente Facebook Marketplace (opcional, desactivada por defecto).
// Solo lee HTML público sin iniciar sesión; no evade muros de login, CAPTCHAs ni bloqueos.

import * as cheerio from 'cheerio';
import { getConfig } from '../../lib/config';
import { fetchText, HttpError } from '../../lib/http';
import { detectCurrency, inferCategory, parsePrice } from '../../lib/normalize';
import type { RawListing } from '../../lib/types';
import type { Source, SourceContext, SourcePayload } from './types';

/** Parser del HTML público de búsqueda de Facebook Marketplace. */
export function parseFbMarketplaceHtml(html: string, maxResults: number): RawListing[] {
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

export const fbMarketplaceSource: Source = {
  id: 'fbmarketplace',
  label: 'FB Marketplace',

  async fetch(context: SourceContext): Promise<SourcePayload> {
    const cfg = getConfig();
    const started = Date.now();
    if (!cfg.enableFbMarketplace) {
      return {
        via: 'blocked',
        body: '',
        notes: [
          'Desactivado (ENABLE_FB_MARKETPLACE=false): requiere sesión para casi todo el contenido y su ToS prohíbe el scraping',
        ],
        blocked: true,
        latencyMs: 0,
      };
    }

    const url = `https://www.facebook.com/marketplace/search/?query=${encodeURIComponent(context.query)}`;
    try {
      const html = await fetchText(url, {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        language: 'es-LA,es;q=0.9,en;q=0.8',
        headers: { 'Upgrade-Insecure-Requests': '1' },
      });
      return { via: 'html', body: html, notes: [], blocked: false, latencyMs: Date.now() - started };
    } catch (error) {
      const note =
        error instanceof HttpError ? `HTTP ${error.status}` : error instanceof Error ? error.message : 'error';
      return {
        via: 'blocked',
        body: '',
        notes: [`Facebook no devolvió HTML público (${note})`],
        blocked: true,
        latencyMs: Date.now() - started,
      };
    }
  },

  parse(payload: SourcePayload, context: SourceContext): RawListing[] {
    if (payload.via !== 'html') return [];
    return parseFbMarketplaceHtml(payload.body, context.maxResults);
  },
};

// Fuente Vinted: HTML público del catálogo (search_text).
// La reputación del vendedor no aparece en el catálogo: se consulta en la página del
// anuncio solo para los candidatos claros (ver fetchVintedSellerRating y el pipeline).

import * as cheerio from 'cheerio';
import { fetchText, HttpError } from '../../lib/http';
import { detectCurrency, inferCategory, parsePrice } from '../../lib/normalize';
import type { RawListing } from '../../lib/types';
import type { Source, SourceContext, SourcePayload } from './types';

const VINTED_BASE = 'https://www.vinted.es';

/** Quita los atributos que Vinted añade al final del título accesible (", marca: …, estado: …"). */
export function cleanVintedTitle(label: string): string {
  const cut = label.search(/,\s*(marca|estado|modelo|talla|color)\s*:/i);
  const title = (cut >= 0 ? label.slice(0, cut) : label).replace(/\s+/g, ' ').trim();
  return title;
}

/** Lee el estado (", estado: Bueno, …") del título accesible de Vinted. */
export function vintedCondition(label: string): string | null {
  const match = label.match(/,\s*estado:\s*([^,]+)/i);
  return match ? match[1].trim() : null;
}

/** Parser del HTML público del catálogo de Vinted. */
export function parseVintedHtml(html: string, maxResults: number): RawListing[] {
  const $ = cheerio.load(html);
  const listings: RawListing[] = [];
  const seen = new Set<string>();

  $('a[href^="/items/"]').each((_, element) => {
    if (listings.length >= maxResults) return;
    const anchor = $(element);
    const href = anchor.attr('href') ?? '';
    const idMatch = href.match(/^\/items\/(\d+)/);
    if (!idMatch) return;
    const sourceId = idMatch[1];
    if (seen.has(sourceId)) return;

    const priceText = $(`[data-testid="product-item-id-${sourceId}--price-text"]`).first().text().trim();
    const price = parsePrice(priceText);
    if (price === null) return;

    const label =
      anchor.find('div[title]').first().attr('title') ??
      anchor.find('span[id]').last().text() ??
      '';
    const title = cleanVintedTitle(label || $(`[data-testid="product-item-id-${sourceId}--description-title"]`).first().text());
    if (!title) return;

    const imageUrl =
      $(`[data-testid="product-item-id-${sourceId}--image--img"]`).first().attr('src') ??
      anchor.closest('[data-testid="grid-item"]').find('img').first().attr('src') ??
      null;

    seen.add(sourceId);
    listings.push({
      source: 'vinted',
      sourceId,
      url: `${VINTED_BASE}${href.split('?')[0]}`,
      title,
      price,
      currency: detectCurrency(priceText, 'EUR'),
      category: inferCategory(title),
      location: 'España, ES',
      sellerName: null,
      sellerReputation: null,
      sellerReviews: null,
      imageUrl,
      condition: vintedCondition(label),
    });
  });

  return listings;
}

/**
 * Lee la valoración del vendedor en la página del anuncio.
 * Devuelve 0-100 (valoración sobre 5 escalada) o null si no aparece.
 */
export function parseVintedSellerRating(html: string): number | null {
  const match = html.match(/valoraci[oó]n total de\s+(\d+(?:[.,]\d+)?)\s+sobre\s+(\d+(?:[.,]\d+)?)/i);
  if (!match) return null;
  const rating = Number(match[1].replace(',', '.'));
  const max = Number(match[2].replace(',', '.'));
  if (!Number.isFinite(rating) || !Number.isFinite(max) || max <= 0 || rating <= 0) return null;
  return Math.round(Math.max(0, Math.min(100, (rating / max) * 100)));
}

/** Consulta la valoración del vendedor en la página pública del anuncio. */
export async function fetchVintedSellerRating(url: string): Promise<number | null> {
  try {
    const html = await fetchText(url, {
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      language: 'es-ES,es;q=0.9',
      timeoutMs: 15000,
    });
    return parseVintedSellerRating(html);
  } catch (error) {
    if (error instanceof HttpError) return null;
    return null;
  }
}

export const vintedSource: Source = {
  id: 'vinted',
  label: 'Vinted',

  async fetch(context: SourceContext): Promise<SourcePayload> {
    const started = Date.now();
    const params = new URLSearchParams({ search_text: context.query });
    const url = `${VINTED_BASE}/catalog?${params.toString()}`;
    try {
      const html = await fetchText(url, {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        language: 'es-ES,es;q=0.9',
        timeoutMs: 15000,
      });
      return { via: 'html', body: html, notes: [], blocked: false, latencyMs: Date.now() - started };
    } catch (error) {
      const note =
        error instanceof HttpError ? `HTTP ${error.status}` : error instanceof Error ? error.message : 'error';
      return {
        via: 'blocked',
        body: '',
        notes: [`Vinted no devolvió HTML público (${note})`],
        blocked: true,
        latencyMs: Date.now() - started,
      };
    }
  },

  parse(payload: SourcePayload, context: SourceContext): RawListing[] {
    if (payload.via !== 'html') return [];
    return parseVintedHtml(payload.body, context.maxResults);
  },
};

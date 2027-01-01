// Deduplicación por id externo (clave primaria) y por similitud de título + precio.

import { cleanTitle } from './normalize';
import type { Listing } from './types';

export interface DedupeOptions {
  titleThreshold: number;
  priceTolerance: number;
}

const DEFAULT_OPTIONS: DedupeOptions = { titleThreshold: 0.92, priceTolerance: 0.02 };

/** Conjunto de tokens del título limpio, separando número y unidad ("128gb" -> "128 gb"). */
export function titleTokens(title: string): Set<string> {
  const expanded = cleanTitle(title).replace(/(\d+)([a-z]{2,})/g, '$1 $2');
  return new Set(expanded.split(/\s+/).filter(Boolean));
}

/** Similitud de Jaccard entre los tokens de dos títulos (0 = nada, 1 = idénticos). */
export function titleSimilarity(a: string, b: string): number {
  const ta = titleTokens(a);
  const tb = titleTokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersection = 0;
  for (const token of ta) {
    if (tb.has(token)) intersection += 1;
  }
  return intersection / (ta.size + tb.size - intersection);
}

/** Dos anuncios distintos son duplicados si coinciden fuente, modelo, moneda, zona, precio (±2%) y título (≥0.92). */
export function areDuplicates(a: Listing, b: Listing, opts: DedupeOptions = DEFAULT_OPTIONS): boolean {
  if (a.id === b.id) return false;
  if (a.source !== b.source || a.modelKey !== b.modelKey || a.currency !== b.currency || a.zone !== b.zone) {
    return false;
  }
  const maxPrice = Math.max(a.price, b.price);
  if (maxPrice <= 0) return false;
  if (Math.abs(a.price - b.price) / maxPrice > opts.priceTolerance) return false;
  return titleSimilarity(a.title, b.title) >= opts.titleThreshold;
}

/**
 * Elimina duplicados de una lista de candidatos comparándolos entre sí y con los existentes.
 * Conserva el candidato más barato de cada grupo y devuelve los descartados.
 */
export function dedupeListings(
  candidates: Listing[],
  existing: Listing[] = [],
  opts: DedupeOptions = DEFAULT_OPTIONS,
): { kept: Listing[]; duplicates: Listing[] } {
  const kept: Listing[] = [];
  const duplicates: Listing[] = [];

  const existingPool = existing.filter(
    (listing) => listing.status === 'active' || listing.status === 'bought',
  );
  const sorted = [...candidates].sort((a, b) => a.price - b.price || a.id.localeCompare(b.id));

  for (const candidate of sorted) {
    const duplicated =
      existingPool.some((other) => areDuplicates(other, candidate, opts)) ||
      kept.some((other) => areDuplicates(other, candidate, opts));
    if (duplicated) duplicates.push(candidate);
    else kept.push(candidate);
  }

  return { kept, duplicates };
}

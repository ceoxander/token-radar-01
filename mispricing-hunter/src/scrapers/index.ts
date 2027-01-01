// Registro de fuentes según SCRAPER_SOURCES y configuración.

import type { AppConfig } from '../../lib/config';
import type { SourceId } from '../../lib/types';
import { ebaySource } from './ebay';
import { fbMarketplaceSource } from './fbmarketplace';
import { mercadoLibreSource } from './mercadolibre';
import type { Source } from './types';
import { vintedSource } from './vinted';
import { wallapopSource } from './wallapop';

const SOURCES: Record<string, Source> = {
  mercadolibre: mercadoLibreSource,
  wallapop: wallapopSource,
  ebay: ebaySource,
  fbmarketplace: fbMarketplaceSource,
  vinted: vintedSource,
};

const VALID_SOURCES: SourceId[] = ['mercadolibre', 'wallapop', 'ebay', 'fbmarketplace', 'vinted'];

/** Devuelve las fuentes activas. La fuente "demo" no es un scraper: es el seed local. */
export function getSources(cfg: AppConfig): Source[] {
  const sources: Source[] = [];
  const seen = new Set<string>();
  for (const raw of cfg.scraperSources) {
    const id = raw.trim().toLowerCase();
    if (!VALID_SOURCES.includes(id as SourceId) || seen.has(id)) continue;
    if (id === 'fbmarketplace' && !cfg.enableFbMarketplace) continue;
    const source = SOURCES[id];
    if (source) {
      sources.push(source);
      seen.add(id);
    }
  }
  return sources;
}

export type { Source, SourceContext, SourcePayload } from './types';
export { ebaySource, fbMarketplaceSource, mercadoLibreSource, vintedSource, wallapopSource };

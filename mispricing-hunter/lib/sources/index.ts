// Registro de adaptadores según SCRAPER_SOURCES y configuración.

import type { AppConfig } from '../config';
import type { SourceId } from '../types';
import { ebayAdapter } from './ebay';
import { fbMarketplaceAdapter } from './fbmarketplace';
import { mercadoLibreAdapter } from './mercadolibre';
import type { SourceAdapter } from './types';
import { wallapopAdapter } from './wallapop';

const ADAPTERS: Record<string, SourceAdapter> = {
  mercadolibre: mercadoLibreAdapter,
  wallapop: wallapopAdapter,
  ebay: ebayAdapter,
  fbmarketplace: fbMarketplaceAdapter,
};

const VALID_SOURCES: SourceId[] = ['mercadolibre', 'wallapop', 'ebay', 'fbmarketplace'];

/** Devuelve los adaptadores activos. La fuente "demo" no es un adaptador: es el seed local. */
export function getAdapters(cfg: AppConfig): SourceAdapter[] {
  const adapters: SourceAdapter[] = [];
  const seen = new Set<string>();
  for (const raw of cfg.scraperSources) {
    const id = raw.trim().toLowerCase();
    if (!VALID_SOURCES.includes(id as SourceId) || seen.has(id)) continue;
    if (id === 'fbmarketplace' && !cfg.enableFbMarketplace) continue;
    const adapter = ADAPTERS[id];
    if (adapter) {
      adapters.push(adapter);
      seen.add(id);
    }
  }
  return adapters;
}

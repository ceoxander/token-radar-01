// Contrato común de los adaptadores de fuentes.

import type { RawListing, SourceId } from '../types';

export interface SourceContext {
  query: string;
  maxResults: number;
}

export interface SourceFetchResult {
  source: SourceId;
  ok: boolean;
  via?: 'html' | 'api' | 'json-embed';
  listings: RawListing[];
  message?: string;
  /** true cuando la fuente bloqueó la petición: el pipeline no insiste con más búsquedas. */
  blocked?: boolean;
}

export interface SourceAdapter {
  id: SourceId;
  label: string;
  fetchListings(context: SourceContext): Promise<SourceFetchResult>;
}

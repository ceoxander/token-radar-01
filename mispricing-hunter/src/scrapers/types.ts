// Contrato de las fuentes: fetch obtiene el payload y parse lo convierte en anuncios.
// parse es puro para poder probarlo con fixtures HTML reales sin red.

import type { RawListing, SourceId } from '../../lib/types';

export interface SourceContext {
  query: string;
  maxResults: number;
}

export interface SourcePayload {
  via: 'html' | 'api' | 'json-embed' | 'blocked';
  body: string;
  notes: string[];
  blocked: boolean;
  latencyMs: number;
}

export interface Source {
  id: SourceId;
  label: string;
  fetch(context: SourceContext): Promise<SourcePayload>;
  parse(payload: SourcePayload, context: SourceContext): RawListing[];
}

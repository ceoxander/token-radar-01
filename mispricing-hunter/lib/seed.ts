// Datos semilla deterministas para el modo demo (sin Supabase ni credenciales).
// Genera 30 días de historial de precios por modelo y zona, y anuncios actuales con gangas.

import { resolveCategory, zThresholdForCategory } from './categories';
import { getConfig } from './config';
import { slugifyQuery } from './normalize';
import { applyScore, medianAndMadForModel, round2, scoreOptionsFromConfig } from './scoring';
import { normalizeZone } from './zone';
import type { Listing, PricePoint, RawListing, SourceId, Store } from './types';

interface DemoModel {
  query: string;
  modelKey: string;
  category: string;
  median: number;
  condition: string;
}

// Las claves deben coincidir con buildModelKey(query). 10 modelos (≥5 exigidos) con 30 días de historial.
const DEMO_MODELS: DemoModel[] = [
  { query: 'iphone 13 128gb', modelKey: 'iphone 13 128 gb', category: 'smartphone', median: 420, condition: 'usado' },
  { query: 'macbook air m1 256gb', modelKey: 'macbook air m1 256 gb', category: 'laptop', median: 600, condition: 'usado' },
  { query: 'playstation 5', modelKey: 'playstation 5', category: 'consola', median: 380, condition: 'usado' },
  { query: 'rtx 3060', modelKey: 'rtx 3060', category: 'gpu', median: 250, condition: 'usado' },
  { query: 'iphone 14 pro max 256gb', modelKey: 'iphone 14 pro max 256', category: 'smartphone', median: 680, condition: 'usado' },
  { query: 'nintendo switch oled', modelKey: 'switch oled', category: 'consola', median: 240, condition: 'usado' },
  { query: 'samsung galaxy s23 256gb', modelKey: 'galaxy s23 256 gb', category: 'smartphone', median: 450, condition: 'usado' },
  { query: 'airpods pro 2', modelKey: 'airpods pro 2', category: 'audio', median: 160, condition: 'usado' },
  { query: 'ipad air 4 64gb', modelKey: 'ipad air 4 64 gb', category: 'tablet', median: 350, condition: 'usado' },
  { query: 'steam deck 512gb', modelKey: 'steam deck 512 gb', category: 'portatil', median: 330, condition: 'usado' },
];

const DEMO_SOURCES: SourceId[] = ['mercadolibre', 'wallapop', 'ebay', 'fbmarketplace'];

const SOURCE_LOCATIONS: Record<string, string> = {
  mercadolibre: 'Ciudad de México, MX',
  wallapop: 'Madrid, ES',
  ebay: 'Miami, FL, US',
  fbmarketplace: 'Los Ángeles, CA, US',
};

// Zona del historial por fuente (coherente con la ubicación de cada anuncio demo).
const SOURCE_ZONES: Record<string, string> = {
  mercadolibre: 'MX',
  wallapop: 'ES',
  ebay: 'US',
  fbmarketplace: 'US',
};

// Generador pseudoaleatorio con semilla para que los datos demo sean estables.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function searchUrl(source: SourceId, query: string): string {
  const slug = slugifyQuery(query);
  switch (source) {
    case 'mercadolibre':
      return `https://listado.mercadolibre.com.mx/${slug}`;
    case 'wallapop':
      return `https://www.wallapop.com/search?keywords=${encodeURIComponent(query)}`;
    case 'vinted':
      return `https://www.vinted.es/catalog?search_text=${encodeURIComponent(query)}`;
    case 'fbmarketplace':
      return `https://www.facebook.com/marketplace/search/?query=${encodeURIComponent(query)}`;
    default:
      return `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(query)}`;
  }
}

function titleCase(query: string): string {
  return query
    .split(' ')
    .map((word) => (/^\d/.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

/**
 * Inserta historial, anuncios y metadatos demo en el almacén.
 * Se ejecuta una sola vez por proceso cuando no hay credenciales de Supabase.
 */
export async function seedDemoData(store: Store): Promise<void> {
  const cfg = getConfig();
  const now = new Date();
  const nowIso = now.toISOString();
  const dayKey = nowIso.slice(0, 10);
  const dayMs = 24 * 60 * 60 * 1000;
  const sinceIso = new Date(now.getTime() - cfg.medianWindowDays * dayMs).toISOString();
  const opts = scoreOptionsFromConfig(cfg);

  const history: PricePoint[] = [];
  const listings: Listing[] = [];

  DEMO_MODELS.forEach((model, modelIndex) => {
    // --- Historial de los últimos 30 días (una muestra cada 2 días por fuente) ---
    for (let daysAgo = 30; daysAgo >= 1; daysAgo -= 2) {
      const day = new Date(now.getTime() - daysAgo * dayMs);
      const observedAt = new Date(
        Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 12, 0, 0),
      ).toISOString();
      for (let sample = 0; sample < 2; sample++) {
        const rng = mulberry32(hashString(`${dayKey}:${model.modelKey}:${daysAgo}:${sample}`));
        const source = DEMO_SOURCES[(daysAgo + sample + modelIndex) % DEMO_SOURCES.length];
        const wobble = 0.94 + rng() * 0.12; // ±6% alrededor de la mediana
        const price = round2(model.median * wobble);
        history.push({
          listingId: `demo:hist:${model.modelKey}:${daysAgo}:${sample}`,
          modelKey: model.modelKey,
          source,
          zone: SOURCE_ZONES[source],
          price,
          currency: 'USD',
          observedAt,
        });
      }
    }

    // --- Anuncios actuales ---
    const rng = mulberry32(hashString(`${dayKey}:${model.modelKey}:listings`));
    const total = 5;

    for (let i = 0; i < total; i++) {
      const source = DEMO_SOURCES[(i + modelIndex) % DEMO_SOURCES.length];
      const baseTitle = titleCase(model.query);
      const sourceId = `demo-${modelIndex}-${i}`;
      const location = SOURCE_LOCATIONS[source];
      const zone = normalizeZone(location);

      let raw: RawListing;
      if (i === 0) {
        // Ganga clara: 36-44% por debajo de la mediana, vendedor con buena reputación.
        raw = {
          source,
          sourceId,
          url: searchUrl(source, model.query),
          title: `${baseTitle} como nuevo`,
          price: round2(model.median * (0.56 + rng() * 0.08)),
          currency: 'USD',
          category: model.category,
          location,
          sellerName: `vendedor_${source}_${modelIndex}a`,
          sellerReputation: 80 + Math.floor(rng() * 18),
          sellerReviews: 25 + Math.floor(rng() * 300),
          condition: model.condition,
        };
      } else if (i === 1) {
        // Cebo: precio muy bajo, pero reputación baja (no debe marcarse como ganga).
        raw = {
          source,
          sourceId,
          url: searchUrl(source, model.query),
          title: `${baseTitle} urge venta`,
          price: round2(model.median * (0.48 + rng() * 0.1)),
          currency: 'USD',
          category: model.category,
          location,
          sellerName: `vendedor_${source}_${modelIndex}b`,
          sellerReputation: 35 + Math.floor(rng() * 25),
          sellerReviews: 0 + Math.floor(rng() * 4),
          condition: model.condition,
        };
      } else if (i === 4 && modelIndex % 2 === 0) {
        // Segunda ganga moderada en la mitad de los modelos.
        raw = {
          source,
          sourceId,
          url: searchUrl(source, model.query),
          title: `${baseTitle} excelente estado`,
          price: round2(model.median * (0.6 + rng() * 0.04)),
          currency: 'USD',
          category: model.category,
          location,
          sellerName: `vendedor_${source}_${modelIndex}d`,
          sellerReputation: 75 + Math.floor(rng() * 22),
          sellerReviews: 10 + Math.floor(rng() * 180),
          condition: model.condition,
        };
      } else {
        // Precio normal: alrededor de la mediana.
        raw = {
          source,
          sourceId,
          url: searchUrl(source, model.query),
          title: `${baseTitle} usado`,
          price: round2(model.median * (0.96 + rng() * 0.1)),
          currency: 'USD',
          category: model.category,
          location,
          sellerName: `vendedor_${source}_${modelIndex}c${i}`,
          sellerReputation: 75 + Math.floor(rng() * 24),
          sellerReviews: 5 + Math.floor(rng() * 220),
          condition: model.condition,
        };
      }

      const resolvedCategory =
        resolveCategory({ title: raw.title, modelKey: model.modelKey, price: raw.price, zone })?.id ??
        model.category;
      const base: Listing = {
        id: `${raw.source}:${raw.sourceId}`,
        source: raw.source,
        sourceId: raw.sourceId,
        url: raw.url,
        title: raw.title,
        modelKey: model.modelKey,
        category: resolvedCategory,
        zone,
        location: raw.location ?? null,
        sellerName: raw.sellerName ?? null,
        sellerReputation: raw.sellerReputation ?? null,
        sellerReviews: raw.sellerReviews ?? null,
        imageUrl: null,
        condition: raw.condition ?? null,
        price: raw.price,
        currency: raw.currency,
        observedAt: nowIso,
        firstSeenAt: nowIso,
        lastSeenAt: nowIso,
        median: null,
        mad: null,
        sampleSize: 0,
        robustZ: null,
        discountPct: null,
        grossMargin: null,
        estimatedMargin: null,
        isDeal: false,
        reputationOk: false,
        status: 'active',
        alertedAt: null,
      };

      const modelHistory = history.filter((point) => point.modelKey === model.modelKey);
      const stats = medianAndMadForModel(modelHistory, model.modelKey, 'USD', zone, sinceIso);
      const categoryZ = zThresholdForCategory(base.category);
      listings.push(applyScore(base, stats, categoryZ === null ? opts : { ...opts, dealZThreshold: categoryZ }));
    }
  });

  await store.addPricePoints(history);
  await store.upsertListings(listings);

  const deals = listings.filter((listing) => listing.isDeal).length;
  const summary = {
    trigger: 'manual',
    startedAt: nowIso,
    finishedAt: nowIso,
    mode: store.mode,
    sources: [
      {
        source: 'demo',
        ok: true,
        via: 'seed',
        fetched: listings.length,
        saved: listings.length,
        message: 'Datos semilla deterministas del modo demo (30 días, 10 modelos)',
      },
    ],
    listingsScanned: listings.length,
    deals,
    newAlerts: 0,
    telegram: { sent: 0, failed: 0, skipped: 'Modo demo: alertas no enviadas' },
  };

  await store.setMeta('demoSeededAt', nowIso);
  await store.setMeta('lastScanAt', nowIso);
  await store.setMeta('lastScanSummary', JSON.stringify(summary));
  await store.setMeta('demoNote', 'Datos sintéticos en USD (modo demo, sin credenciales de Supabase)');
}

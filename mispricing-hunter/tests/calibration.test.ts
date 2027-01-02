import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateCalibration } from '../scripts/evaluate-calibration';
import { areDuplicates, dedupeListings, titleSimilarity } from '../lib/dedupe';
import { checkQuality } from '../lib/quality';
import { robustStats, robustZScore, normalizeRawListing } from '../lib/scoring';
import { MemoryStore } from '../lib/store/memory';
import type { RawListing } from '../lib/types';
import { normalizeZone } from '../lib/zone';

test('normalizeZone extrae país de ubicaciones típicas', () => {
  assert.equal(normalizeZone('Ciudad de México, MX'), 'MX');
  assert.equal(normalizeZone('Guadalajara'), 'MX');
  assert.equal(normalizeZone('Madrid, ES'), 'ES');
  assert.equal(normalizeZone('Miami, FL, US'), 'US');
  assert.equal(normalizeZone('From United States'), 'US');
  assert.equal(normalizeZone('Lima, Perú'), 'PE');
  assert.equal(normalizeZone(''), 'GLOBAL');
  assert.equal(normalizeZone(null), 'GLOBAL');
  assert.equal(normalizeZone('sitio desconocido', 'MX'), 'MX');
});

test('checkQuality descarta accesorios, partes, lotes y envío no incluido', () => {
  assert.equal(checkQuality('Funda iPhone 13 128GB silicona').allowed, false);
  assert.equal(checkQuality('Estuche AirPods Pro 2 original').reason, 'accesorio');
  assert.equal(checkQuality('Cargador Apple 20W USB-C').allowed, false);
  assert.equal(checkQuality('iPhone 13 128GB para partes').reason, 'para partes');
  assert.equal(checkQuality('PlayStation 5 no enciende').reason, 'para partes');
  assert.equal(checkQuality('Lote de 4 iPhone 13 128GB').reason, 'lote');
  assert.equal(checkQuality('Lote iPhone 13 128GB').reason, 'lote');
  assert.equal(checkQuality('iPhone 13 128GB envío no incluido').reason, 'envío no incluido');
  assert.equal(checkQuality('MacBook Air M1 precio sin envío').reason, 'envío no incluido');

  // El producto principal permite mencionar accesorios que lo acompañan.
  assert.equal(checkQuality('iPhone 13 128GB con funda original').allowed, true);
  assert.equal(checkQuality('MacBook Air M1 256GB con cargador').allowed, true);
  assert.equal(checkQuality('PlayStation 5 con estuche').allowed, true);
});

test('checkQuality con precio descarta títulos de producto con piso de precio (posible accesorio)', () => {
  // Caso real: "iPad Air" a 15 € en Vinted era una funda o pieza.
  assert.equal(checkQuality('iPad Air', 15).allowed, false);
  assert.equal(checkQuality('iPad Air', 30).allowed, false);
  assert.match(checkQuality('iPad Air', 15).reason ?? '', /precio bajo para ipad/);
  // El mismo título con precio razonable se permite.
  assert.equal(checkQuality('iPad Air 64GB', 350).allowed, true);
  assert.equal(checkQuality('MacBook Air M1 256GB', 245).allowed, true);
  // Sin precio, el filtro de piso no se aplica.
  assert.equal(checkQuality('iPad Air').allowed, true);
  // Título sin palabra clave con piso: no cambia nada.
  assert.equal(checkQuality('Bicicleta de montaña', 15).allowed, true);
});

test('robustStats calcula mediana y MAD; robustZScore usa 5% de mediana si MAD=0', () => {
  const stats = robustStats([100, 98, 102, 101, 99]);
  assert.equal(stats?.median, 100);
  assert.equal(stats?.mad, 1);
  assert.equal(stats?.sampleSize, 5);

  assert.equal(robustZScore(100, 1, 60), 26.98);
  assert.equal(robustZScore(100, 1, 100), 0);
  assert.ok(robustZScore(100, 1, 110) < 0);

  const flat = robustStats([100, 100, 100]);
  assert.equal(flat?.mad, 0);
  assert.equal(flat?.scale, 5);
  // z = 0.6745 * (100 - 90) / 5 = 1.349
  assert.equal(robustZScore(100, flat?.mad ?? 0, 90), 1.349);

  assert.equal(robustStats([]), null);
  assert.equal(robustStats([0, -5, Number.NaN]), null);
});

function rawListing(overrides: Partial<RawListing> & { sourceId: string; title: string; price: number }): RawListing {
  return {
    source: 'ebay',
    url: `https://example.test/${overrides.sourceId}`,
    currency: 'USD',
    location: 'Miami, FL, US',
    sellerName: 'vendedor',
    sellerReputation: 95,
    sellerReviews: 100,
    ...overrides,
  };
}

test('dedupe: id externo distinto pero título y precio casi iguales se descarta', () => {
  const now = new Date('2027-01-01T12:00:00.000Z');
  const a = normalizeRawListing(
    rawListing({ sourceId: 'a', title: 'iPhone 13 128GB como nuevo', price: 299 }),
    now,
  );
  const b = normalizeRawListing(
    rawListing({ sourceId: 'b', title: 'Apple iPhone 13 128GB  como nuevo', price: 299.5 }),
    now,
  );
  const c = normalizeRawListing(
    rawListing({ sourceId: 'c', title: 'iPhone 13 128GB como nuevo', price: 399 }),
    now,
  );
  const d = normalizeRawListing(
    rawListing({ sourceId: 'd', title: 'MacBook Air M1 256GB como nuevo', price: 299 }),
    now,
  );

  assert.equal(titleSimilarity(a.title, b.title), 1);
  assert.equal(areDuplicates(a, b), true);
  // Diferencia de precio > 2%: son anuncios distintos.
  assert.equal(areDuplicates(a, c), false);
  // Distinto modelo: no son duplicados.
  assert.equal(areDuplicates(a, d), false);

  const { kept, duplicates } = dedupeListings([a, b, c, d], []);
  assert.equal(duplicates.length, 1);
  assert.equal(duplicates[0].sourceId, 'b');
  assert.deepEqual(kept.map((listing) => listing.sourceId).sort(), ['a', 'c', 'd']);

  // También deduplica contra anuncios existentes de distinto id externo.
  const existing = [normalizeRawListing(rawListing({ sourceId: 'old', title: 'iPhone 13 128GB como nuevo', price: 300 }), now)];
  const againstExisting = dedupeListings([a, c], existing);
  assert.equal(againstExisting.duplicates.length, 1);
  assert.equal(againstExisting.duplicates[0].sourceId, 'a');

  // Mismo id externo no se trata como duplicado de sí mismo (se actualiza).
  assert.equal(areDuplicates(a, { ...a, price: 100 }), false);
  // Distinta fuente: mismo título y precio no se dedupe entre marketplaces.
  const otherSource = normalizeRawListing(
    rawListing({ source: 'mercadolibre', sourceId: 'ml-1', title: 'iPhone 13 128GB como nuevo', price: 299 }),
    now,
  );
  assert.equal(areDuplicates(a, otherSource), false);
});

test('calibración sobre los datos guardados: precisión >= 0.5 y cobertura de gangas', async () => {
  const store = new MemoryStore();
  await store.ensureReady();
  const report = await evaluateCalibration(store, { writeTelemetry: false });

  assert.ok(report.models >= 5, 'se exige histórico de al menos 5 modelos');
  assert.ok(report.samples >= 20, 'debe haber muestras suficientes guardadas');
  assert.ok(report.defaultMetrics.positives > 0, 'debe haber gangas verdaderas');
  assert.ok(
    report.defaultMetrics.precision >= 0.5,
    `precisión ${report.defaultMetrics.precision} por debajo de 0.5`,
  );
  assert.ok(report.defaultMetrics.coverage >= 0.5, 'cobertura baja de gangas verdaderas');
  assert.ok(report.defaultMetrics.falsePositiveRate <= 0.1, 'demasiados falsos positivos');
  assert.equal(report.skippedNoStats, 0);

  // El barrido incluye el umbral por defecto y umbrales alternativos.
  assert.ok(report.sweep.length >= 4);
  assert.ok(report.sweep.some((metric) => metric.threshold === report.defaultThreshold));
});

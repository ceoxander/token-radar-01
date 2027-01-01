import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildModelKey,
  cleanTitle,
  detectCurrency,
  inferCategory,
  parsePrice,
  slugifyQuery,
} from '../lib/normalize';
import { applyScore, median, scoreOptionsFromConfig, medianForModel } from '../lib/scoring';
import type { Listing, PricePoint } from '../lib/types';

test('parsePrice entiende formatos de México, España y EE. UU.', () => {
  assert.equal(parsePrice('$1,299.00'), 1299);
  assert.equal(parsePrice('1.299,00 EUR'), 1299);
  assert.equal(parsePrice('299 €'), 299);
  assert.equal(parsePrice('$ 8,750'), 8750);
  assert.equal(parsePrice('12,50'), 12.5);
  assert.equal(parsePrice('sin precio'), null);
  assert.equal(parsePrice('0'), null);
});

test('detectCurrency reconoce símbolos y códigos', () => {
  assert.equal(detectCurrency('EUR 299,00', 'USD'), 'EUR');
  assert.equal(detectCurrency('$ 1,299 MXN', 'USD'), 'MXN');
  assert.equal(detectCurrency('US$ 99', 'EUR'), 'USD');
  assert.equal(detectCurrency('sin símbolo', 'USD'), 'USD');
});

test('cleanTitle y buildModelKey agrupan el mismo modelo aunque cambie el texto', () => {
  assert.equal(buildModelKey('iPhone 13 128GB como nuevo'), 'iphone 13 128 gb');
  assert.equal(buildModelKey('Apple iPhone 13 128 GB excelente estado'), 'iphone 13 128 gb');
  assert.equal(buildModelKey('MacBook Air M1 256 GB usado'), 'macbook air m1 256 gb');
  assert.equal(buildModelKey('PlayStation 5 Sony con caja'), 'playstation 5');
  assert.equal(cleanTitle('  iPhone 13 128GB como nuevo  '), 'iphone 13 128gb');
  assert.equal(slugifyQuery('iPhone 13 128gb'), 'iphone-13-128gb');
});

test('inferCategory clasifica títulos típicos', () => {
  assert.equal(inferCategory('iPhone 13 128GB'), 'smartphone');
  assert.equal(inferCategory('MacBook Air M1 256GB'), 'laptop');
  assert.equal(inferCategory('PlayStation 5'), 'consola');
  assert.equal(inferCategory('RTX 3060 12GB'), 'gpu');
  assert.equal(inferCategory('AirPods Pro 2'), 'audio');
});

test('median calcula con impar y par', () => {
  assert.equal(median([10, 30, 20]), 20);
  assert.equal(median([10, 20, 30, 40]), 25);
  assert.equal(median([]), null);
});

function fakeListing(price: number, reputation: number | null): Listing {
  const now = new Date().toISOString();
  return {
    id: 'ebay:1',
    source: 'ebay',
    sourceId: '1',
    url: 'https://example.test/1',
    title: 'iPhone 13 128GB como nuevo',
    modelKey: 'iphone 13 128 gb',
    category: 'smartphone',
    location: null,
    sellerName: 'vendedor',
    sellerReputation: reputation,
    sellerReviews: 10,
    imageUrl: null,
    condition: 'usado',
    price,
    currency: 'USD',
    observedAt: now,
    firstSeenAt: now,
    lastSeenAt: now,
    median: null,
    sampleSize: 0,
    discountPct: null,
    grossMargin: null,
    estimatedMargin: null,
    isDeal: false,
    reputationOk: false,
    status: 'active',
    alertedAt: null,
  };
}

test('applyScore marca ganga solo con descuento suficiente y reputación aceptable', () => {
  const opts = scoreOptionsFromConfig();
  const good = applyScore(fakeListing(250, 90), 420, 10, opts);
  assert.equal(good.isDeal, true);
  assert.ok((good.discountPct ?? 0) > 0.35);
  assert.ok((good.estimatedMargin ?? 0) > 0);

  const lowRep = applyScore(fakeListing(250, 40), 420, 10, opts);
  assert.equal(lowRep.isDeal, false);

  const noRep = applyScore(fakeListing(250, null), 420, 10, opts);
  assert.equal(noRep.isDeal, false);

  const fewSamples = applyScore(fakeListing(250, 90), 420, 2, opts);
  assert.equal(fewSamples.isDeal, false);

  const normalPrice = applyScore(fakeListing(410, 90), 420, 10, opts);
  assert.equal(normalPrice.isDeal, false);
});

test('medianForModel filtra por modelo, moneda y ventana', () => {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const points: PricePoint[] = [
    { listingId: 'a', modelKey: 'iphone 13 128 gb', source: 'ebay', price: 400, currency: 'USD', observedAt: new Date().toISOString() },
    { listingId: 'b', modelKey: 'iphone 13 128 gb', source: 'ebay', price: 420, currency: 'USD', observedAt: new Date().toISOString() },
    { listingId: 'c', modelKey: 'iphone 13 128 gb', source: 'ebay', price: 440, currency: 'USD', observedAt: new Date().toISOString() },
    { listingId: 'd', modelKey: 'iphone 13 128 gb', source: 'ebay', price: 999, currency: 'MXN', observedAt: new Date().toISOString() },
    { listingId: 'e', modelKey: 'macbook air m1 256 gb', source: 'ebay', price: 10, currency: 'USD', observedAt: new Date().toISOString() },
  ];
  const result = medianForModel(points, 'iphone 13 128 gb', 'USD', since);
  assert.equal(result?.median, 420);
  assert.equal(result?.sampleSize, 3);
  assert.equal(medianForModel(points, 'iphone 13 128 gb', 'EUR', since), null);
});

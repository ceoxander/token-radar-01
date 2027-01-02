import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  loadCategories,
  modelPriceFloor,
  parseCategories,
  resolveCategory,
  zThresholdForCategory,
} from '../lib/categories';
import { normalizeRawListing } from '../lib/scoring';

const CATEGORIES_FILE = path.join(process.cwd(), 'config', 'categories.yaml');

test('categories.yaml real: tech es la primera categoría con keywords, rango, zonas y umbral z', () => {
  const yamlText = fs.readFileSync(CATEGORIES_FILE, 'utf8');
  const categories = parseCategories(yamlText);
  assert.ok(categories.length >= 1);
  const tech = categories[0];
  assert.equal(tech.id, 'tech');
  assert.equal(tech.name, 'Tecnología');
  assert.equal(tech.enabled, true);
  assert.ok(tech.keywords.includes('iphone'));
  assert.equal(tech.priceMin, 20);
  assert.equal(tech.priceMax, 8000);
  assert.deepEqual(tech.zones, ['MX', 'ES', 'US', 'GLOBAL']);
  assert.equal(tech.zThreshold, 3.0);
});

test('resolveCategory: clasifica por título/modelo, respeta rango de precio y zona', () => {
  const categories = parseCategories(fs.readFileSync(CATEGORIES_FILE, 'utf8'));
  const iphone = resolveCategory(
    { title: 'iPhone 13 128GB como nuevo', modelKey: 'iphone 13 128 gb', price: 350, zone: 'MX' },
    categories,
  );
  assert.equal(iphone?.id, 'tech');

  // Por debajo del rango mínimo (20) → no pertenece a la categoría.
  const tooCheap = resolveCategory(
    { title: 'iPhone 13 funda', modelKey: 'iphone 13', price: 5, zone: 'MX' },
    categories,
  );
  assert.equal(tooCheap, null);

  // Zona no permitida.
  const wrongZone = resolveCategory(
    { title: 'PlayStation 5', modelKey: 'playstation 5', price: 300, zone: 'JP' },
    categories,
  );
  assert.equal(wrongZone, null);

  // Título sin palabras clave.
  const unknown = resolveCategory(
    { title: 'Bicicleta de montaña', modelKey: 'bicicleta montana', price: 300, zone: 'MX' },
    categories,
  );
  assert.equal(unknown, null);
});

test('gate F5: añadir una categoría nueva solo con YAML (sin tocar código)', () => {
  const yamlText = `
categories:
  - id: tech
    name: Tecnología
    enabled: true
    keywords: [iphone, macbook, playstation]
    models: [iphone]
    price_range: { min: 20, max: 8000 }
    zones: [MX, ES, US, GLOBAL]
    z_threshold: 3.0
  - id: camaras
    name: Cámaras y fotografía
    enabled: true
    keywords: [leica, sony a7, canon eos, fujifilm]
    models: [leica q2]
    price_range: { min: 100, max: 6000 }
    zones: [ES, MX, GLOBAL]
    z_threshold: 2.5
`;
  const categories = parseCategories(yamlText);
  assert.equal(categories.length, 2);

  const tempFile = path.join(os.tmpdir(), `mh-categories-${process.pid}.yaml`);
  fs.writeFileSync(tempFile, yamlText, 'utf8');
  const previousFile = process.env.CATEGORIES_FILE;
  process.env.CATEGORIES_FILE = tempFile;
  try {
    const loaded = loadCategories();
    assert.equal(loaded.length, 2);
    assert.ok(loaded.some((item) => item.id === 'camaras'));

    const camera = resolveCategory(
      { title: 'Leica Q2 como nueva', modelKey: 'leica q2', price: 2400, zone: 'ES' },
      loaded,
    );
    assert.equal(camera?.id, 'camaras');
    assert.equal(camera?.name, 'Cámaras y fotografía');
    assert.equal(camera?.zThreshold, 2.5);
    assert.equal(zThresholdForCategory('camaras'), 2.5);

    // Un iPhone sigue cayendo en tech.
    const phone = resolveCategory(
      { title: 'iPhone 14 256GB', modelKey: 'iphone 14 256', price: 600, zone: 'ES' },
      loaded,
    );
    assert.equal(phone?.id, 'tech');
  } finally {
    if (previousFile === undefined) delete process.env.CATEGORIES_FILE;
    else process.env.CATEGORIES_FILE = previousFile;
    fs.rmSync(tempFile, { force: true });
  }
});

test('normalizeRawListing usa la categoría del YAML y respeta el rango de precio', () => {
  const now = new Date('2027-01-01T00:00:00.000Z');
  const listing = normalizeRawListing(
    {
      source: 'mercadolibre',
      sourceId: 'ml-1',
      url: 'https://example.com/ml-1',
      title: 'MacBook Air M1 256GB',
      price: 500,
      currency: 'USD',
      location: 'Ciudad de México, MX',
      sellerName: 'vendedor',
      sellerReputation: 95,
    },
    now,
  );
  assert.equal(listing.category, 'tech');
  assert.equal(listing.zone, 'MX');

  // El título de un accesorio barato no entra en tech (precio < 20) → heurística legacy.
  const accessory = normalizeRawListing(
    {
      source: 'ebay',
      sourceId: 'eb-1',
      url: 'https://example.com/eb-1',
      title: 'Funda iPhone 13',
      price: 5,
      currency: 'USD',
      location: 'Madrid, ES',
    },
    now,
  );
  assert.notEqual(accessory.category, 'tech');
});

test('modelPriceFloor: piso por modelo desde el YAML (sin min_prices queda vacío)', () => {
  const categories = parseCategories(fs.readFileSync(CATEGORIES_FILE, 'utf8'));
  assert.equal(modelPriceFloor('iPad Air', categories)?.keyword, 'ipad');
  assert.equal(modelPriceFloor('iPad Air', categories)?.floor, 60);
  assert.equal(modelPriceFloor('MacBook Air M1 256GB', categories)?.floor, 150);
  assert.equal(modelPriceFloor('Bicicleta de montaña', categories), null);

  const minimal = parseCategories('categories:\n  - id: tech\n    keywords: [iphone]\n');
  assert.deepEqual(minimal[0].minPrices, []);
  assert.equal(modelPriceFloor('iPhone 13', minimal), null);
});

test('config inválida o inexistente no rompe la carga', () => {
  assert.deepEqual(loadCategories('/ruta/que/no/existe.yaml'), []);
  const categories = parseCategories('categories:\n  - id: ""\n  - name: sin id\n');
  assert.deepEqual(categories, []);
});

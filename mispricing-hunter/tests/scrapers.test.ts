import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { parseEbayApi, parseEbayHtml, parseEbaySellerInfo, cleanEbayUrl } from '../src/scrapers/ebay';
import { mercadoLibreSource } from '../src/scrapers/mercadolibre';
import { parseMercadoLibreApi, parseMercadoLibreHtml, cleanMeliUrl } from '../src/scrapers/mercadolibre';
import { parseWallapopApi, parseWallapopHtml } from '../src/scrapers/wallapop';
import { parseFbMarketplaceHtml } from '../src/scrapers/fbmarketplace';
import { parseVintedHtml, parseVintedSellerRating } from '../src/scrapers/vinted';
import { MemoryStore } from '../lib/store/memory';
import { normalizeRawListing } from '../lib/scoring';

const FIXTURES = path.join(process.cwd(), 'tests', 'fixtures');
const meliHtml = fs.readFileSync(path.join(FIXTURES, 'mercadolibre-search.html'), 'utf8');
const ebayHtml = fs.readFileSync(path.join(FIXTURES, 'ebay-search.html'), 'utf8');
const vintedHtml = fs.readFileSync(path.join(FIXTURES, 'vinted-search.html'), 'utf8');

test('MercadoLibre parsea el fixture HTML real: título, precio, vendedor, reputación y URL limpia', () => {
  const listings = parseMercadoLibreHtml(meliHtml, 'MXN', 30);
  assert.equal(listings.length, 3);

  const first = listings[0];
  assert.equal(first.source, 'mercadolibre');
  assert.equal(first.sourceId, 'MLM-1234567890');
  assert.equal(first.title, 'Apple iPhone 13 128 GB como nuevo');
  assert.equal(first.price, 8750);
  assert.equal(first.currency, 'MXN');
  assert.equal(first.sellerName, 'TECHSTORE_MX');
  assert.equal(first.sellerReputation, 95);
  assert.equal(first.location, 'Ciudad de México');
  assert.equal(first.url, 'https://articulo.mercadolibre.com.mx/MLM-1234567890-iphone-13-128gb-como-nuevo-_JM');
  assert.equal(first.imageUrl, 'https://http2.mlstatic.com/D_NQ_NP_900001-MLM.jpg');

  const second = listings[1];
  assert.equal(second.sourceId, 'MLM-2234567890');
  assert.equal(second.price, 7199);
  assert.equal(second.sellerReputation, 94);

  // El fixture incluye una funda: el parser la devuelve y el filtro de calidad de la fase 2 la descarta.
  assert.equal(listings[2].price, 199);
  assert.equal(cleanMeliUrl('https://x.test/MLM-1?utm_source=a#hash'), 'https://x.test/MLM-1');
});

test('MercadoLibre: si cambia el selector de tarjetas el test de layout falla (parse devuelve 0)', () => {
  const broken = meliHtml
    .replace(/ui-search-layout__item/g, 'ui-search-layout__item-v2')
    .replace(/poly-card/g, 'poly-card-v2');
  const listings = parseMercadoLibreHtml(broken, 'MXN', 30);
  assert.equal(listings.length, 0, 'El layout roto debe producir 0 anuncios (revisar selector o adaptador)');
  // El contrato Source.parse también devuelve 0 con el fixture roto.
  const viaSource = mercadoLibreSource.parse(
    { via: 'html', body: broken, notes: [], blocked: false, latencyMs: 0 },
    { query: 'iphone 13 128gb', maxResults: 30 },
  );
  assert.equal(viaSource.length, 0);
});

test('MercadoLibre parsea la respuesta de la API oficial', () => {
  const api = JSON.stringify({
    results: [
      {
        id: 'MLM111111',
        title: 'iPhone 13 128 GB como nuevo',
        permalink: 'https://articulo.mercadolibre.com.mx/MLM-111111',
        price: 8999,
        currency_id: 'MXN',
        condition: 'used',
        thumbnail: 'https://http2.mlstatic.com/x.jpg',
        address: { city_name: 'Ciudad de México', state_name: 'Distrito Federal' },
        seller: {
          nickname: 'TIENDA_TEST',
          seller_reputation: { level_id: '5_green', power_seller_status: 'gold', transactions: { total: 120 } },
        },
      },
    ],
  });
  const listings = parseMercadoLibreApi(api, 'MLM', 30);
  assert.equal(listings.length, 1);
  assert.equal(listings[0].sourceId, 'MLM111111');
  assert.equal(listings[0].price, 8999);
  assert.equal(listings[0].sellerReputation, 93);
  assert.equal(listings[0].sellerReviews, 120);
  assert.equal(listings[0].location, 'Ciudad de México, Distrito Federal');
});

test('eBay parsea el fixture HTML real: omite "Shop on eBay", limpia URL y extrae vendedor', () => {
  const listings = parseEbayHtml(ebayHtml, 'USD', 30);
  assert.equal(listings.length, 2);

  const first = listings[0];
  assert.equal(first.source, 'ebay');
  assert.equal(first.sourceId, '123456789012');
  assert.equal(first.title, 'Apple iPhone 13 128GB Unlocked - Excellent');
  assert.equal(first.price, 299.99);
  assert.equal(first.currency, 'USD');
  assert.equal(first.condition, 'Pre-Owned');
  assert.equal(first.sellerName, 'top_seller_99');
  assert.equal(first.sellerReputation, 99.2);
  assert.equal(first.sellerReviews, 1523);
  assert.equal(first.location, 'United States');
  assert.equal(first.url, 'https://www.ebay.com/itm/123456789012');

  const second = listings[1];
  assert.equal(second.sourceId, '345678901234');
  assert.equal(second.price, 389.5);
  assert.equal(second.sellerName, 'phone_deals');
  assert.equal(second.sellerReputation, 97.5);

  assert.deepEqual(parseEbaySellerInfo(''), { sellerName: null, reputation: null, reviews: null });
  assert.equal(cleanEbayUrl('https://www.ebay.com/itm/123?utm_source=x&_trkparms=y#h'), 'https://www.ebay.com/itm/123');
});

test('eBay: si cambia el selector de tarjetas el test de layout falla (parse devuelve 0)', () => {
  const broken = ebayHtml.replace(/class="s-item"/g, 'class="s-item-v2"');
  const listings = parseEbayHtml(broken, 'USD', 30);
  assert.equal(listings.length, 0, 'El layout roto debe producir 0 anuncios (revisar selector o adaptador)');
});

test('eBay parsea la respuesta del Browse API oficial', () => {
  const api = JSON.stringify({
    itemSummaries: [
      {
        itemId: 'v1|123456789012|0',
        title: 'iPhone 13 128GB unlocked',
        itemWebUrl: 'https://www.ebay.com/itm/123456789012',
        price: { value: '279.99', currency: 'USD' },
        condition: 'Pre-owned',
        itemLocation: { city: 'Miami', country: 'US' },
        seller: { username: 'seller_us', feedbackPercentage: '98.4', feedbackScore: 320 },
        image: { imageUrl: 'https://i.ebayimg.com/x.jpg' },
        // Añade un campo extra para comprobar que no rompe el parser.
        extra: true,
      },
    ],
  });
  const listings = parseEbayApi(api, 'USD', 30);
  assert.equal(listings.length, 1);
  assert.equal(listings[0].sourceId, 'v1|123456789012|0');
  assert.equal(listings[0].price, 279.99);
  assert.equal(listings[0].sellerReputation, 98.4);
  assert.equal(listings[0].sellerName, 'seller_us');
  assert.equal(listings[0].location, 'Miami, US');
});

test('Wallapop parsea el JSON del buscador y el JSON embebido en HTML', () => {
  const api = JSON.stringify({
    search_objects: [
      {
        id: 'wp1',
        title: 'iPhone 13 128 GB como nuevo',
        price: 350,
        currency: 'EUR',
        web_slug: 'iphone-13-128gb-como-nuevo-abc',
        location: { city: 'Madrid', country_code: 'ES', latitude: 40.4, longitude: -3.7 },
        user: { micro_name: 'lucia', score: 5, reviews: 12 },
        images: [{ urls: { large: 'https://cdn.wallapop.com/x.jpg' } }],
      },
      { id: 'wp2', title: 'PS5', price: 300, flags: { sold: true } },
    ],
  });
  const listings = parseWallapopApi(api, 30);
  assert.equal(listings.length, 1);
  assert.equal(listings[0].price, 350);
  assert.equal(listings[0].currency, 'EUR');
  assert.equal(listings[0].sellerReputation, 100);
  assert.equal(listings[0].url, 'https://www.wallapop.com/item/iphone-13-128gb-como-nuevo-abc');
  assert.equal(listings[0].location, 'Madrid, ES');

  const embeddedHtml = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
    props: { pageProps: { items: [{ id: 'wp3', title: 'MacBook Air M1 256GB', price: 520, web_slug: 'macbook-air-m1' }] } },
  })}</script></body></html>`;
  const htmlListings = parseWallapopHtml(embeddedHtml, 30);
  assert.equal(htmlListings.length, 1);
  assert.equal(htmlListings[0].sourceId, 'wp3');
});

test('Facebook Marketplace solo procesa HTML público con tarjetas y precio', () => {
  const html = `<html><body>
    <div role="group"><a href="/marketplace/item/1234567890/">iPhone 13 128GB</a><span>$280</span></div>
    <div role="group"><a href="/marketplace/item/9999999999/">Sin precio</a></div>
  </body></html>`;
  const listings = parseFbMarketplaceHtml(html, 30);
  assert.equal(listings.length, 1);
  assert.equal(listings[0].sourceId, '1234567890');
  assert.equal(listings[0].price, 280);
  assert.equal(listings[0].url, 'https://www.facebook.com/marketplace/item/1234567890/');
});

test('Vinted parsea el fixture HTML real: título limpio, precio EUR y URL del anuncio', () => {
  const listings = parseVintedHtml(vintedHtml, 30);
  assert.equal(listings.length, 3);

  const first = listings[0];
  assert.equal(first.source, 'vinted');
  assert.equal(first.sourceId, '11395306412');
  assert.equal(first.title, 'caja de iPhone 14');
  assert.equal(first.price, 5);
  assert.equal(first.currency, 'EUR');
  assert.equal(first.condition, 'Bueno');
  assert.equal(first.url, 'https://www.vinted.es/items/11395306412-caja-de-iphone-14');
  assert.match(first.imageUrl ?? '', /^https:\/\/images1\.vinted\.net\//);

  const second = listings[1];
  assert.equal(second.sourceId, '11395183447');
  assert.equal(second.title, 'Cargador iPhone MagSafe');
  assert.equal(second.price, 22);
});

test('Vinted: si cambia el enlace de los anuncios el parser devuelve 0 (revisar selector)', () => {
  const broken = vintedHtml.replace(/href="\/items\//g, 'href="/productos/');
  assert.equal(parseVintedHtml(broken, 30).length, 0);
});

test('Vinted lee la valoración del vendedor de la página del anuncio (0-100)', () => {
  const html = '<div role="group" aria-label="Este miembro tiene una valoración total de 4.8 sobre 5"></div>';
  assert.equal(parseVintedSellerRating(html), 96);
  assert.equal(parseVintedSellerRating('<div>Sin valoraciones</div>'), null);
});

test('Idempotencia: dos ejecuciones seguidas con el mismo fixture no duplican filas', async () => {
  const store = new MemoryStore({ seed: false });
  const now = new Date('2027-01-01T12:00:00.000Z');

  // Ejecución 1
  const listings = parseMercadoLibreHtml(meliHtml, 'MXN', 30).map((raw) =>
    normalizeRawListing(raw, now, null),
  );
  await store.upsertListings(listings);
  const points = listings.map((listing) => ({
    listingId: listing.id,
    modelKey: listing.modelKey,
    source: listing.source,
    zone: listing.zone,
    price: listing.price,
    currency: listing.currency,
    observedAt: now.toISOString(),
  }));
  await store.addPricePoints(points);

  const countAfterFirst = (await store.getListings({ includeBought: true })).length;
  const pointsAfterFirst = (await store.getRecentPricePoints('2000-01-01T00:00:00.000Z')).length;
  assert.equal(countAfterFirst, 3);
  assert.equal(pointsAfterFirst, 3);

  // Ejecución 2 con la misma entrada
  const listings2 = parseMercadoLibreHtml(meliHtml, 'MXN', 30).map((raw) =>
    normalizeRawListing(raw, new Date('2027-01-01T13:00:00.000Z'), null),
  );
  await store.upsertListings(listings2);
  await store.addPricePoints(
    listings2.map((listing) => ({
      listingId: listing.id,
      modelKey: listing.modelKey,
      source: listing.source,
      zone: listing.zone,
      price: listing.price,
      currency: listing.currency,
      observedAt: listing.observedAt,
    })),
  );

  const countAfterSecond = (await store.getListings({ includeBought: true })).length;
  const pointsAfterSecond = (await store.getRecentPricePoints('2000-01-01T00:00:00.000Z')).length;
  assert.equal(countAfterSecond, 3, 'La misma entrada no debe duplicar anuncios');
  assert.equal(pointsAfterSecond, 3, 'El mismo día no debe duplicar puntos de precio');

  // El id externo es la clave única (source:sourceId).
  const ids = (await store.getListings({ includeBought: true })).map((listing) => listing.id).sort();
  assert.deepEqual(ids, [
    'mercadolibre:MLM-1234567890',
    'mercadolibre:MLM-2234567890',
    'mercadolibre:MLM-3234567890',
  ]);
});

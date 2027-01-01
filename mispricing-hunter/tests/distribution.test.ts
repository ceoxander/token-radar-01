import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyDigest,
  buildStartReply,
  formatPublicStats,
  parseStartCommand,
  selectTopDeals,
  subscriptionLink,
  type PublicHitStats,
} from '../lib/distribution';
import { formatMoney } from '../lib/normalize';
import type { Listing } from '../lib/types';

function makeListing(overrides: Partial<Listing>): Listing {
  const now = new Date().toISOString();
  return {
    id: 'demo:1',
    source: 'demo',
    sourceId: '1',
    url: 'https://example.com/anuncio',
    title: 'iPhone 13 128GB',
    modelKey: 'iphone 13 128 gb',
    category: 'tech',
    zone: 'MX',
    location: 'CDMX',
    sellerName: 'Vendedor',
    sellerReputation: 95,
    sellerReviews: 100,
    imageUrl: null,
    condition: 'usado',
    price: 500,
    currency: 'USD',
    observedAt: now,
    firstSeenAt: now,
    lastSeenAt: now,
    median: 800,
    mad: 40,
    sampleSize: 10,
    robustZ: 5.0,
    discountPct: 0.375,
    grossMargin: 300,
    estimatedMargin: 696,
    isDeal: true,
    reputationOk: true,
    status: 'active',
    alertedAt: null,
    ...overrides,
  };
}

const STATS: PublicHitStats = {
  soldCount: 4,
  profitableSold: 3,
  realizedPnl: 420.5,
  dealsAlerted: 12,
  activeDeals: 15,
};

test('selectTopDeals: elige 3 gangas activas ordenadas por z robusto', () => {
  const listings = [
    makeListing({ id: 'demo:low', title: 'Baja', robustZ: 3.1 }),
    makeListing({ id: 'demo:high', title: 'Alta', robustZ: 9.2 }),
    makeListing({ id: 'demo:mid', title: 'Media', robustZ: 6.0 }),
    makeListing({ id: 'demo:no-deal', title: 'No ganga', robustZ: 12, isDeal: false }),
    makeListing({ id: 'demo:bought', title: 'Comprada', robustZ: 20, status: 'bought' }),
  ];
  const top = selectTopDeals(listings, 3);
  assert.deepEqual(
    top.map((item) => item.id),
    ['demo:high', 'demo:mid', 'demo:low'],
  );
});

test('buildDailyDigest: incluye 3 gangas, mediana, margen, fuente y contador público', () => {
  const listings = [
    makeListing({ id: 'demo:1', title: 'iPhone 13 128GB', robustZ: 8.0 }),
    makeListing({ id: 'demo:2', title: 'MacBook Air M1', robustZ: 6.5, url: 'https://example.com/mac' }),
    makeListing({ id: 'demo:3', title: 'PlayStation 5', robustZ: 5.0, url: 'https://example.com/ps5' }),
    makeListing({ id: 'demo:4', title: 'RTX 3060', robustZ: 4.0 }),
  ];
  const text = buildDailyDigest(listings, STATS, 3);
  assert.match(text, /Las 3 mejores gangas de hoy/);
  assert.match(text, /1\. iPhone 13 128GB/);
  assert.match(text, /2\. MacBook Air M1/);
  assert.match(text, /3\. PlayStation 5/);
  assert.ok(!text.includes('RTX 3060'));
  assert.match(text, /-38%/);
  assert.match(text, /Margen estimado/);
  assert.match(text, /Demo/);
  assert.match(text, /Contador público de aciertos: 4 operaciones cerradas · 3 con ganancia/);
});

test('buildDailyDigest: sin gangas devuelve mensaje neutro', () => {
  const text = buildDailyDigest([], STATS, 3);
  assert.match(text, /no hay gangas activas/i);
});

test('formatPublicStats: resume operaciones, aciertos y P&L', () => {
  const text = formatPublicStats(STATS);
  assert.match(text, /4 operaciones cerradas/);
  assert.match(text, /3 con ganancia/);
  assert.ok(text.includes(formatMoney(STATS.realizedPnl, 'USD')));
});

test('buildStartReply y subscriptionLink: enlace de suscripción y contador', () => {
  const previousCheckout = process.env.LEMONSQUEEZY_CHECKOUT_URL_PRO;
  const previousApp = process.env.APP_URL;
  delete process.env.LEMONSQUEEZY_CHECKOUT_URL_PRO;
  process.env.APP_URL = 'https://misprice.example.com/';
  assert.equal(subscriptionLink(), 'https://misprice.example.com/#precios');

  process.env.LEMONSQUEEZY_CHECKOUT_URL_PRO = 'https://tienda.lemonsqueezy.com/checkout/pro';
  assert.equal(subscriptionLink(), 'https://tienda.lemonsqueezy.com/checkout/pro');

  const reply = buildStartReply(subscriptionLink(), STATS);
  assert.match(reply, /Suscríbete aquí/);
  assert.match(reply, /https:\/\/tienda\.lemonsqueezy\.com\/checkout\/pro/);
  assert.match(reply, /Planes: Gratis \(2 alertas\/día\), Pro \(25\/día\) y Negocio \(100\/día\)/);
  assert.match(reply, /Contador público de aciertos/);

  if (previousCheckout === undefined) delete process.env.LEMONSQUEEZY_CHECKOUT_URL_PRO;
  else process.env.LEMONSQUEEZY_CHECKOUT_URL_PRO = previousCheckout;
  if (previousApp === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = previousApp;
});

test('parseStartCommand: acepta /start, /start payload y /start@bot; ignora otros textos', () => {
  assert.deepEqual(parseStartCommand({ message: { chat: { id: 12345 }, text: '/start' } }), {
    chatId: '12345',
    payload: null,
  });
  assert.deepEqual(parseStartCommand({ message: { chat: { id: -100999 }, text: '/start pro' } }), {
    chatId: '-100999',
    payload: 'pro',
  });
  assert.deepEqual(parseStartCommand({ message: { chat: { id: 7 }, text: '/start@MispriceBot promo' } }), {
    chatId: '7',
    payload: 'promo',
  });
  assert.equal(parseStartCommand({ message: { chat: { id: 7 }, text: 'hola' } }), null);
  assert.equal(parseStartCommand({ message: { chat: { id: 7 }, text: '/startle' } }), null);
  assert.equal(parseStartCommand({ edited_message: { chat: { id: 7 }, text: '/start' } }), null);
  assert.equal(parseStartCommand(null), null);
});

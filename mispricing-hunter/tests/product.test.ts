import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../lib/session';
import { alertsRemaining, checkoutUrlForPlan, normalizePlan, PLAN_LIMITS } from '../lib/plans';
import { parseLemonEvent, verifyLemonSignature } from '../lib/lemonsqueezy';
import { MemoryStore } from '../lib/store/memory';
import type { Subscription } from '../lib/types';

test('sesión: el token firmado se verifica y caduca', () => {
  const secret = 'secreto-de-prueba';
  const token = signSessionToken({ sub: 'u1', email: 'a@b.com', exp: Date.now() + 60_000 }, secret);
  const payload = verifySessionToken(token, secret);
  assert.equal(payload?.email, 'a@b.com');

  // Firma con otro secreto → inválido.
  assert.equal(verifySessionToken(token, 'otro-secreto'), null);
  // Token manipulado → inválido.
  assert.equal(verifySessionToken(`${token}x`, secret), null);
  // Expirado → inválido.
  const expired = signSessionToken({ sub: 'u1', email: 'a@b.com', exp: Date.now() - 1 }, secret);
  assert.equal(verifySessionToken(expired, secret), null);
});

test('contraseñas: hash scrypt y verificación', () => {
  const stored = hashPassword('clave-segura');
  assert.ok(stored.includes(':'));
  assert.equal(verifyPassword('clave-segura', stored), true);
  assert.equal(verifyPassword('clave-mala', stored), false);
  assert.equal(verifyPassword('clave-segura', 'formato-invalido'), false);
});

test('planes: límites diarios de alertas y normalización', () => {
  assert.equal(PLAN_LIMITS.free.alertsPerDay, 2);
  assert.equal(PLAN_LIMITS.pro.alertsPerDay, 25);
  assert.equal(PLAN_LIMITS.business.alertsPerDay, 100);
  assert.equal(alertsRemaining('free', 0), 2);
  assert.equal(alertsRemaining('free', 2), 0);
  assert.equal(alertsRemaining('free', 99), 0);
  assert.equal(alertsRemaining('pro', 5), 20);
  assert.equal(normalizePlan('PRO'), 'pro');
  assert.equal(normalizePlan('Negocio'), 'business');
  assert.equal(normalizePlan('raro'), 'free');
  assert.equal(normalizePlan(undefined), 'free');

  const previous = process.env.LEMONSQUEEZY_CHECKOUT_URL_PRO;
  process.env.LEMONSQUEEZY_CHECKOUT_URL_PRO = 'https://ejemplo.lemonsqueezy.com/checkout/pro';
  assert.equal(checkoutUrlForPlan('pro'), 'https://ejemplo.lemonsqueezy.com/checkout/pro');
  assert.equal(checkoutUrlForPlan('free'), null);
  if (previous === undefined) delete process.env.LEMONSQUEEZY_CHECKOUT_URL_PRO;
  else process.env.LEMONSQUEEZY_CHECKOUT_URL_PRO = previous;
});

test('webhook Lemon Squeezy: firma HMAC válida e inválida', () => {
  const secret = 'whsec_prueba';
  const body = '{"meta":{"event_name":"order_created"},"data":{"id":"1"}}';
  const good = createHmac('sha256', secret).update(body).digest('hex');
  assert.equal(verifyLemonSignature(body, good, secret), true);
  assert.equal(verifyLemonSignature(body, 'deadbeef', secret), false);
  assert.equal(verifyLemonSignature(body, good, 'otro'), false);
  assert.equal(verifyLemonSignature(body, null, secret), false);
  // Cuerpo alterado tras firmar → inválido.
  assert.equal(verifyLemonSignature(`${body} `, good, secret), false);
});

test('webhook Lemon Squeezy: traduce order_created y subscription_updated', () => {
  const order = parseLemonEvent({
    meta: { event_name: 'order_created', custom_data: { plan: 'pro' } },
    data: {
      id: 'order-1',
      type: 'orders',
      attributes: { user_email: 'Comprador@Ejemplo.com', status: 'paid', first_order_item: { variant_name: 'Pro' } },
    },
  });
  assert.equal(order.handled, true);
  if (order.handled) {
    assert.equal(order.update?.email, 'comprador@ejemplo.com');
    assert.equal(order.update?.plan, 'pro');
    assert.equal(order.update?.status, 'active');
  }

  const cancelled = parseLemonEvent({
    meta: { event_name: 'subscription_cancelled' },
    data: {
      id: 'sub-9',
      type: 'subscriptions',
      attributes: { user_email: 'x@y.com', status: 'cancelled', variant_name: 'Negocio' },
    },
  });
  assert.equal(cancelled.handled, true);
  if (cancelled.handled) {
    assert.equal(cancelled.update?.plan, 'business');
    assert.equal(cancelled.update?.status, 'cancelled');
    assert.equal(cancelled.update?.providerSubscriptionId, 'sub-9');
  }

  // Evento no gestionado → ignored.
  assert.deepEqual(parseLemonEvent({ meta: { event_name: 'license_key_created' } }), { handled: false });
  // Evento gestionado sin email → update null.
  const noEmail = parseLemonEvent({ meta: { event_name: 'order_created' }, data: { attributes: {} } });
  assert.deepEqual(noEmail, { handled: true, update: null });
});

test('suscripciones en el almacén: alta, actualización de plan y listado', async () => {
  const store = new MemoryStore({ seed: false });
  const now = new Date().toISOString();
  const base: Subscription = {
    id: '',
    email: 'Demo@Ejemplo.com',
    userId: 'demo-demo@ejemplo.com',
    plan: 'free',
    status: 'active',
    provider: 'signup',
    providerSubscriptionId: null,
    telegramChatId: null,
    currentPeriodEnd: null,
    createdAt: now,
    updatedAt: now,
  };
  const created = await store.upsertSubscription(base);
  assert.equal(created.email, 'demo@ejemplo.com');
  assert.ok(created.id.length > 0);
  assert.equal((await store.getSubscription('DEMO@ejemplo.com'))?.plan, 'free');

  const upgraded = await store.upsertSubscription({
    ...created,
    plan: 'pro',
    provider: 'lemonsqueezy',
    providerSubscriptionId: 'sub-1',
    status: 'active',
  });
  assert.equal(upgraded.id, created.id);
  assert.equal(upgraded.plan, 'pro');
  assert.equal(upgraded.providerSubscriptionId, 'sub-1');
  const all = await store.listSubscriptions();
  assert.equal(all.length, 1);
});

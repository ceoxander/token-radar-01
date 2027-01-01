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
import { parseStripeEvent, verifyStripeSignature } from '../lib/stripe';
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

  const previous = process.env.STRIPE_PAYMENT_LINK_PRO;
  process.env.STRIPE_PAYMENT_LINK_PRO = 'https://buy.stripe.com/test_pro';
  assert.equal(checkoutUrlForPlan('pro'), 'https://buy.stripe.com/test_pro');
  assert.equal(checkoutUrlForPlan('free'), null);
  if (previous === undefined) delete process.env.STRIPE_PAYMENT_LINK_PRO;
  else process.env.STRIPE_PAYMENT_LINK_PRO = previous;
});

test('webhook Stripe: firma HMAC válida e inválida', () => {
  const secret = 'whsec_prueba';
  const body = '{"type":"checkout.session.completed"}';
  const ts = Math.floor(Date.now() / 1000);
  const good = `t=${ts},v1=${createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}`;
  assert.equal(verifyStripeSignature(body, good, secret), true);
  assert.equal(verifyStripeSignature(body, `t=${ts},v1=deadbeef`, secret), false);
  assert.equal(verifyStripeSignature(body, good, 'otro'), false);
  assert.equal(verifyStripeSignature(body, null, secret), false);
  // Cuerpo alterado tras firmar → inválido.
  assert.equal(verifyStripeSignature(`${body} `, good, secret), false);
  // Marca de tiempo vieja → inválida.
  const oldTs = ts - 10_000;
  const old = `t=${oldTs},v1=${createHmac('sha256', secret).update(`${oldTs}.${body}`).digest('hex')}`;
  assert.equal(verifyStripeSignature(body, old, secret), false);
});

test('webhook Stripe: traduce checkout y eventos de suscripción', () => {
  const checkout = parseStripeEvent({
    type: 'checkout.session.completed',
    data: {
      object: {
        mode: 'subscription',
        amount_total: 900,
        customer_details: { email: 'Comprador@Ejemplo.com' },
        subscription: 'sub_123',
      },
    },
  });
  assert.equal(checkout.handled, true);
  if (checkout.handled) {
    assert.equal(checkout.update?.email, 'comprador@ejemplo.com');
    assert.equal(checkout.update?.plan, 'pro');
    assert.equal(checkout.update?.status, 'active');
    assert.equal(checkout.update?.providerSubscriptionId, 'sub_123');
  }

  const cancelled = parseStripeEvent({
    type: 'customer.subscription.deleted',
    data: {
      object: {
        id: 'sub_123',
        status: 'canceled',
        items: { data: [{ price: { unit_amount: 1500 }, current_period_end: 1769000000 }] },
      },
    },
  });
  assert.equal(cancelled.handled, true);
  if (cancelled.handled) {
    assert.equal(cancelled.update?.email, null);
    assert.equal(cancelled.update?.plan, 'business');
    assert.equal(cancelled.update?.status, 'cancelled');
    assert.equal(cancelled.update?.providerSubscriptionId, 'sub_123');
    assert.ok(cancelled.update?.currentPeriodEnd?.startsWith('2026-'));
  }

  // Evento no gestionado → ignored.
  assert.deepEqual(parseStripeEvent({ type: 'charge.succeeded' }), { handled: false });
  // Evento gestionado sin objeto → update null.
  assert.deepEqual(parseStripeEvent({ type: 'customer.subscription.updated' }), { handled: true, update: null });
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
    provider: 'stripe',
    providerSubscriptionId: 'sub-1',
    status: 'active',
  });
  assert.equal(upgraded.id, created.id);
  assert.equal(upgraded.plan, 'pro');
  assert.equal(upgraded.providerSubscriptionId, 'sub-1');
  const all = await store.listSubscriptions();
  assert.equal(all.length, 1);
});

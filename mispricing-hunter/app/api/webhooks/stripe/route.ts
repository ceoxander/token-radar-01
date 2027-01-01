// Webhook firmado de Stripe: 200 si la firma es válida, 401 si es inválida.
// Eventos soportados: checkout.session.completed y customer.subscription.* (created, updated, deleted).

import { NextRequest, NextResponse } from 'next/server';
import { parseStripeEvent, verifyStripeSignature } from '@/lib/stripe';
import { getStore } from '@/lib/store';
import type { Subscription } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const secret = (process.env.STRIPE_WEBHOOK_SECRET ?? '').trim();
  if (!secret) {
    return NextResponse.json({ error: 'Webhook no configurado (STRIPE_WEBHOOK_SECRET)' }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get('stripe-signature');
  if (!verifyStripeSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: 'Firma inválida' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const parsed = parseStripeEvent(body);
  if (!parsed.handled) {
    return NextResponse.json({ ok: true, received: true, ignored: true });
  }
  const update = parsed.update;
  if (!update) {
    return NextResponse.json({ error: 'Evento sin datos de suscripción' }, { status: 400 });
  }

  try {
    const store = getStore();
    // El email llega en checkout.session.completed; los eventos de suscripción
    // se asocian al usuario por el id de suscripción ya guardado.
    const existing = update.email
      ? await store.getSubscription(update.email)
      : ((await store.listSubscriptions()).find(
          (sub) =>
            update.providerSubscriptionId !== null && sub.providerSubscriptionId === update.providerSubscriptionId,
        ) ?? null);
    const email = (update.email ?? existing?.email ?? '').trim().toLowerCase();
    if (!email) {
      return NextResponse.json({
        ok: true,
        received: true,
        ignored: true,
        reason: 'Suscripción sin email conocido todavía',
      });
    }

    const now = new Date().toISOString();
    const subscription: Subscription = {
      id: existing?.id ?? '',
      email,
      userId: existing?.userId ?? null,
      plan: update.plan ?? existing?.plan ?? 'pro',
      status: update.status,
      provider: 'stripe',
      providerSubscriptionId: update.providerSubscriptionId ?? existing?.providerSubscriptionId ?? null,
      telegramChatId: existing?.telegramChatId ?? null,
      currentPeriodEnd: update.currentPeriodEnd ?? existing?.currentPeriodEnd ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    const saved = await store.upsertSubscription(subscription);
    return NextResponse.json({
      ok: true,
      received: true,
      event: update.eventName,
      subscription: { email: saved.email, plan: saved.plan, status: saved.status },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    return NextResponse.json({ error: `No se pudo guardar la suscripción: ${message}` }, { status: 500 });
  }
}

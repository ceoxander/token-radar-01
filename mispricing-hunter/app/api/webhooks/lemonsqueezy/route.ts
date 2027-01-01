// Webhook firmado de Lemon Squeezy: 200 si la firma es válida, 401 si es inválida.
// Eventos soportados: order_created y subscription_* (created, updated, cancelled, resumed, expired, paused…).

import { NextRequest, NextResponse } from 'next/server';
import { parseLemonEvent, verifyLemonSignature } from '@/lib/lemonsqueezy';
import { getStore } from '@/lib/store';
import type { Subscription } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const secret = (process.env.LEMONSQUEEZY_WEBHOOK_SECRET ?? '').trim();
  if (!secret) {
    return NextResponse.json({ error: 'Webhook no configurado (LEMONSQUEEZY_WEBHOOK_SECRET)' }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get('x-signature');
  if (!verifyLemonSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: 'Firma inválida' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const parsed = parseLemonEvent(body);
  if (!parsed.handled) {
    return NextResponse.json({ ok: true, received: true, ignored: true });
  }
  if (!parsed.update) {
    return NextResponse.json({ error: 'Evento sin email de usuario' }, { status: 400 });
  }

  try {
    const store = getStore();
    const update = parsed.update;
    const existing = await store.getSubscription(update.email);
    const now = new Date().toISOString();
    const subscription: Subscription = {
      id: existing?.id ?? '',
      email: update.email,
      userId: existing?.userId ?? null,
      plan: update.plan,
      status: update.status,
      provider: 'lemonsqueezy',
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

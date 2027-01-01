// Verificación de firma y traducción de eventos de Lemon Squeezy.
// Firma: X-Signature = HMAC-SHA256 hexadecimal del cuerpo crudo con el signing secret.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { normalizePlan, type PlanId } from './plans';

export type LemonSubscriptionStatus = 'active' | 'cancelled' | 'past_due';

export function verifyLemonSignature(
  rawBody: string,
  signature: string | null | undefined,
  secret: string,
): boolean {
  if (!secret || !signature) return false;
  try {
    const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature.trim().toLowerCase(), 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export interface LemonSubscriptionUpdate {
  email: string;
  plan: PlanId;
  status: LemonSubscriptionStatus;
  providerSubscriptionId: string | null;
  currentPeriodEnd: string | null;
  eventName: string;
}

export type LemonParseResult =
  | { handled: false }
  | { handled: true; update: LemonSubscriptionUpdate | null };

interface LemonBody {
  meta?: {
    event_name?: string;
    custom_data?: Record<string, unknown> | null;
  };
  data?: {
    id?: string | number;
    type?: string;
    attributes?: Record<string, unknown>;
  };
}

const SUBSCRIPTION_EVENTS = new Set([
  'subscription_created',
  'subscription_updated',
  'subscription_cancelled',
  'subscription_resumed',
  'subscription_expired',
  'subscription_paused',
  'subscription_unpaused',
  'order_created',
]);

function mapStatus(eventName: string, rawStatus: unknown): LemonSubscriptionStatus {
  if (eventName === 'subscription_cancelled' || eventName === 'subscription_expired') return 'cancelled';
  if (eventName === 'order_created') return 'active';
  const status = typeof rawStatus === 'string' ? rawStatus.toLowerCase() : '';
  if (status === 'active' || status === 'on_trial' || status === 'resumed' || status === 'unpaused') return 'active';
  if (status === 'cancelled' || status === 'expired') return 'cancelled';
  if (status === 'past_due' || status === 'unpaid' || status === 'paused') return 'past_due';
  return 'active';
}

function pickPlan(attributes: Record<string, unknown>, customData: Record<string, unknown> | null | undefined): PlanId {
  const candidates = [
    customData?.plan,
    customData?.plan_id,
    attributes.variant_name,
    attributes.product_name,
    attributes.first_order_item && typeof attributes.first_order_item === 'object'
      ? (attributes.first_order_item as Record<string, unknown>).variant_name
      : undefined,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      const normalized = normalizePlan(candidate);
      if (normalized !== 'free') return normalized;
    }
  }
  return 'pro';
}

function text(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number') return String(value);
  return null;
}

/** Traduce un webhook de Lemon Squeezy a una actualización de suscripción. */
export function parseLemonEvent(body: unknown): LemonParseResult {
  if (!body || typeof body !== 'object') return { handled: false };
  const payload = body as LemonBody;
  const eventName = payload.meta?.event_name;
  if (typeof eventName !== 'string' || !SUBSCRIPTION_EVENTS.has(eventName)) return { handled: false };

  const attributes = payload.data?.attributes ?? {};
  const customData = payload.meta?.custom_data ?? null;
  const email =
    text(attributes.user_email) ??
    text(attributes.email) ??
    text(customData?.email) ??
    text(customData?.user_email);
  if (!email) return { handled: true, update: null };

  const plan = pickPlan(attributes, customData);
  const status = mapStatus(eventName, attributes.status);
  const providerSubscriptionId =
    text(attributes.subscription_id) ??
    (payload.data?.type === 'subscriptions' ? text(payload.data?.id) : null) ??
    text(payload.data?.id);
  const periodEnd =
    text(attributes.renews_at) ?? text(attributes.ends_at) ?? text(attributes.current_period_end) ?? null;

  return {
    handled: true,
    update: {
      email: email.toLowerCase(),
      plan,
      status,
      providerSubscriptionId,
      currentPeriodEnd: periodEnd,
      eventName,
    },
  };
}

// Verificación de firma y traducción de eventos de Stripe.
// Firma: cabecera Stripe-Signature con t=<timestamp>,v1=<HMAC-SHA256 hex de "<t>.<cuerpo>">.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { normalizePlan, planFromAmount, type PlanId } from './plans';
import type { SubscriptionStatus } from './types';

const DEFAULT_TOLERANCE_SECONDS = 300;

export function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string,
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
): boolean {
  if (!secret || !signatureHeader) return false;
  let timestamp: string | null = null;
  const signatures: string[] = [];
  for (const part of signatureHeader.split(',')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === 't') timestamp = value;
    else if (key === 'v1' && value) signatures.push(value.toLowerCase());
  }
  if (!timestamp || signatures.length === 0) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  if (toleranceSeconds > 0 && Math.abs(Math.floor(Date.now() / 1000) - ts) > toleranceSeconds) return false;
  try {
    const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest('hex');
    const a = Buffer.from(expected, 'utf8');
    return signatures.some((sig) => {
      const b = Buffer.from(sig, 'utf8');
      return a.length === b.length && timingSafeEqual(a, b);
    });
  } catch {
    return false;
  }
}

export interface StripeSubscriptionUpdate {
  /** Email del comprador; null en eventos de suscripción (se busca por id de suscripción). */
  email: string | null;
  /** Plan detectado por importe o metadatos; null si no se puede deducir. */
  plan: PlanId | null;
  status: SubscriptionStatus;
  providerSubscriptionId: string | null;
  currentPeriodEnd: string | null;
  eventName: string;
}

export type StripeParseResult =
  | { handled: false }
  | { handled: true; update: StripeSubscriptionUpdate | null };

const HANDLED_EVENTS = new Set([
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
]);

type StripeObject = Record<string, unknown>;

interface StripeBody {
  type?: string;
  data?: { object?: StripeObject };
}

function text(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function record(value: unknown): StripeObject | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as StripeObject) : null;
}

function amount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Convierte una marca de tiempo de Stripe (segundos) o ISO a ISO; null si no es válida. */
function toIso(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const date = new Date(value * 1000);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return null;
}

/** Acepta nombres tipo "Pro" o "Negocio"; devuelve null si no es un plan de pago. */
function planFromText(value: unknown): PlanId | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const normalized = normalizePlan(value);
  return normalized === 'free' ? null : normalized;
}

function mapStatus(eventName: string, rawStatus: unknown): SubscriptionStatus {
  if (eventName === 'customer.subscription.deleted') return 'cancelled';
  const status = typeof rawStatus === 'string' ? rawStatus.toLowerCase() : '';
  if (status === 'active' || status === 'trialing') return 'active';
  if (status === 'canceled' || status === 'incomplete_expired') return 'cancelled';
  if (status === 'past_due' || status === 'unpaid' || status === 'paused' || status === 'incomplete') {
    return 'past_due';
  }
  return 'active';
}

/** Traduce un webhook de Stripe a una actualización de suscripción. */
export function parseStripeEvent(body: unknown): StripeParseResult {
  if (!body || typeof body !== 'object') return { handled: false };
  const payload = body as StripeBody;
  const eventName = payload.type;
  if (typeof eventName !== 'string' || !HANDLED_EVENTS.has(eventName)) return { handled: false };
  const object = record(payload.data?.object);
  if (!object) return { handled: true, update: null };

  if (eventName === 'checkout.session.completed') {
    const customerDetails = record(object.customer_details);
    const metadata = record(object.metadata);
    const email = text(customerDetails?.email) ?? text(object.customer_email) ?? text(metadata?.email);
    const plan =
      planFromText(metadata?.plan) ??
      planFromAmount(amount(object.amount_total)) ??
      planFromText(metadata?.plan_name);
    return {
      handled: true,
      update: {
        email: email ? email.toLowerCase() : null,
        plan,
        status: 'active',
        providerSubscriptionId: text(object.subscription),
        currentPeriodEnd: null,
        eventName,
      },
    };
  }

  // customer.subscription.created | updated | deleted
  const metadata = record(object.metadata);
  const items = record(object.items);
  const firstItem = Array.isArray(items?.data) ? record(items?.data[0]) : null;
  const price = record(firstItem?.price) ?? record(object.plan);
  const unitAmount = amount(price?.unit_amount) ?? amount(price?.amount);
  const plan =
    planFromText(metadata?.plan) ??
    planFromAmount(unitAmount) ??
    planFromText(price?.nickname) ??
    planFromText(metadata?.plan_name);
  const email = text(metadata?.email) ?? text(object.customer_email);

  return {
    handled: true,
    update: {
      email: email ? email.toLowerCase() : null,
      plan,
      status: mapStatus(eventName, object.status),
      providerSubscriptionId: text(object.id),
      currentPeriodEnd: toIso(object.current_period_end) ?? toIso(firstItem?.current_period_end),
      eventName,
    },
  };
}

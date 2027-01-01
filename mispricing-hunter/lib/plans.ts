// Planes de suscripción y límites de alertas por plan.

export type PlanId = 'free' | 'pro' | 'business';

export interface PlanInfo {
  id: PlanId;
  label: string;
  priceUsd: number;
  alertsPerDay: number;
}

export const PLAN_LIMITS: Record<PlanId, PlanInfo> = {
  free: { id: 'free', label: 'Gratis', priceUsd: 0, alertsPerDay: 2 },
  pro: { id: 'pro', label: 'Pro', priceUsd: 9, alertsPerDay: 25 },
  business: { id: 'business', label: 'Negocio', priceUsd: 15, alertsPerDay: 100 },
};

export const PLAN_ORDER: PlanId[] = ['free', 'pro', 'business'];

export function isPlanId(value: unknown): value is PlanId {
  return value === 'free' || value === 'pro' || value === 'business';
}

/** Normaliza cualquier entrada al plan gratuito si no es un plan válido. */
export function normalizePlan(value: unknown): PlanId {
  if (typeof value !== 'string') return 'free';
  const clean = value.trim().toLowerCase();
  if (isPlanId(clean)) return clean;
  if (clean.includes('business') || clean.includes('negocio')) return 'business';
  if (clean.includes('pro')) return 'pro';
  return 'free';
}

/** Alertas que le quedan a un plan según las ya enviadas hoy. */
export function alertsRemaining(plan: PlanId, usedToday: number): number {
  const limit = PLAN_LIMITS[plan].alertsPerDay;
  const used = Number.isFinite(usedToday) && usedToday > 0 ? usedToday : 0;
  return Math.max(0, limit - used);
}

/** URL de checkout de Lemon Squeezy por plan (null para gratis o si no está configurada). */
export function checkoutUrlForPlan(plan: PlanId): string | null {
  if (plan === 'free') return null;
  const specific =
    plan === 'pro'
      ? process.env.LEMONSQUEEZY_CHECKOUT_URL_PRO
      : process.env.LEMONSQUEEZY_CHECKOUT_URL_BUSINESS;
  const raw = (specific || process.env.LEMONSQUEEZY_CHECKOUT_URL || '').trim();
  return raw || null;
}

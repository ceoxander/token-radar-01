// Distribución: digest diario de las 3 mejores gangas, respuesta /start y contador público de aciertos.

import { formatMoney } from './normalize';
import { checkoutUrlForPlan } from './plans';
import { SOURCE_LABELS } from './scoring';
import type { Listing } from './types';

export interface PublicHitStats {
  soldCount: number;
  profitableSold: number;
  realizedPnl: number;
  dealsAlerted: number;
  activeDeals: number;
}

/** Las mejores gangas activas por z-score robusto, descuento y margen. */
export function selectTopDeals(listings: Listing[], limit = 3): Listing[] {
  return listings
    .filter((listing) => listing.status === 'active' && listing.isDeal)
    .sort(
      (a, b) =>
        (b.robustZ ?? 0) - (a.robustZ ?? 0) ||
        (b.discountPct ?? 0) - (a.discountPct ?? 0) ||
        (b.estimatedMargin ?? 0) - (a.estimatedMargin ?? 0),
    )
    .slice(0, limit);
}

/** Texto del contador público de aciertos (se muestra en landing, digest y /start). */
export function formatPublicStats(stats: PublicHitStats): string {
  return `${stats.soldCount} operaciones cerradas · ${stats.profitableSold} con ganancia · ${formatMoney(stats.realizedPnl, 'USD')} verificados`;
}

/** Mensaje del digest diario con enlace, precio, mediana, descuento, margen y contador. */
export function buildDailyDigest(listings: Listing[], stats: PublicHitStats, limit = 3): string {
  const top = selectTopDeals(listings, limit);
  if (top.length === 0) {
    return 'Hoy no hay gangas activas por encima del umbral. Volvemos mañana.';
  }
  const lines: string[] = [`Las ${top.length} mejores gangas de hoy · Misprice Hunter`, ''];
  top.forEach((deal, index) => {
    const discount = deal.discountPct !== null ? Math.round(deal.discountPct * 100) : 0;
    const z = deal.robustZ !== null ? ` · z ${deal.robustZ.toFixed(1)}` : '';
    lines.push(`${index + 1}. ${deal.title}`);
    lines.push(
      `   ${formatMoney(deal.price, deal.currency)} · mediana ${formatMoney(deal.median, deal.currency)} (n=${deal.sampleSize}) · -${Math.max(0, discount)}%${z}`,
    );
    lines.push(
      `   Margen estimado: ${formatMoney(deal.estimatedMargin, deal.currency)} · ${SOURCE_LABELS[deal.source] ?? deal.source} · ${deal.zone}`,
    );
    lines.push(`   ${deal.url}`);
    lines.push('');
  });
  lines.push(`Contador público de aciertos: ${formatPublicStats(stats)}`);
  return lines.join('\n').trim();
}

/** Enlace de suscripción: checkout de Pro si está configurado; si no, planes de la landing. */
export function subscriptionLink(): string {
  const checkout = checkoutUrlForPlan('pro');
  if (checkout) return checkout;
  const appUrl = (process.env.APP_URL ?? '').trim() || 'http://localhost:3000';
  return `${appUrl.replace(/\/+$/, '')}/#precios`;
}

/** Respuesta del bot a /start con el enlace de suscripción y el contador público de aciertos. */
export function buildStartReply(link: string, stats: PublicHitStats): string {
  return [
    'Hola. Soy el bot de Misprice Hunter: detecto anuncios muy por debajo de la mediana de su modelo y su zona.',
    '',
    `Suscríbete aquí para recibir las mejores gangas por Telegram: ${link}`,
    'Planes: Gratis (2 alertas/día), Pro (25/día) y Negocio (100/día).',
    '',
    `Contador público de aciertos: ${formatPublicStats(stats)}`,
    '',
    'Comandos: /start',
  ].join('\n');
}

export interface StartCommand {
  chatId: string;
  payload: string | null;
}

/** Extrae el chat y el payload de un mensaje /start (o /start@bot payload) de Telegram. */
export function parseStartCommand(update: unknown): StartCommand | null {
  if (!update || typeof update !== 'object') return null;
  const message = (update as { message?: { chat?: { id?: number | string }; text?: string } }).message;
  if (!message || message.chat?.id === undefined || message.chat?.id === null) return null;
  if (typeof message.text !== 'string') return null;
  const parts = message.text.trim().split(/\s+/);
  if (!parts[0]) return null;
  const command = parts[0].replace(/@\w+$/, '').toLowerCase();
  if (command !== '/start') return null;
  return { chatId: String(message.chat.id), payload: parts[1] ?? null };
}

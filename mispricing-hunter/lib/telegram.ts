// Envío de alertas por Telegram Bot API.

import { getConfig } from './config';
import { formatMoney } from './normalize';
import { SOURCE_LABELS } from './scoring';

import type { Listing } from './types';

export interface TelegramResult {
  ok: boolean;
  error?: string;
}

/** Envía un mensaje de texto plano al chat indicado (o al TELEGRAM_CHAT_ID por defecto). */
export async function sendTelegramMessage(text: string, chatIdOverride?: string): Promise<TelegramResult> {
  const cfg = getConfig();
  const chatId = (chatIdOverride ?? '').trim() || cfg.telegramChatId;
  if (!cfg.telegramBotToken || !chatId) {
    return { ok: false, error: 'Telegram no configurado (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID)' };
  }

  try {
    const base = (process.env.TELEGRAM_API_BASE ?? 'https://api.telegram.org').replace(/\/+$/, '');
    const response = await fetch(`${base}/bot${cfg.telegramBotToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: false,
      }),
      cache: 'no-store',
    });
    const data = (await response.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    if (!response.ok || !data?.ok) {
      return { ok: false, error: data?.description ?? `HTTP ${response.status}` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Error de red' };
  }
}

/** Construye el texto de alerta con enlace, precio, mediana y margen estimado. */
export function formatDealAlert(listing: Listing, feePct: number): string {
  const discount = listing.discountPct !== null ? Math.round(listing.discountPct * 100) : 0;
  const reputation =
    listing.sellerReputation !== null ? ` · reputación ${Math.round(listing.sellerReputation)}/100` : '';
  const seller = listing.sellerName ? ` (${listing.sellerName}${reputation})` : reputation ? ` (${reputation.slice(3)})` : '';
  const location = listing.location ? `\n📍 ${listing.location}` : '';
  const condition = listing.condition ? ` · ${listing.condition}` : '';
  const gross = listing.median !== null ? listing.median - listing.price : null;

  return [
    `🔥 GANGA · -${discount}% vs mediana`,
    `📦 ${listing.title}${condition}`,
    `💵 Precio: ${formatMoney(listing.price, listing.currency)}`,
    `📊 Mediana ${listing.sampleSize} muestras: ${formatMoney(listing.median, listing.currency)}`,
    `💰 Margen estimado: ${formatMoney(listing.estimatedMargin, listing.currency)} (bruto ${formatMoney(gross, listing.currency)}, comisión ${Math.round(feePct * 100)}%)`,
    `🏪 ${SOURCE_LABELS[listing.source] ?? listing.source}${seller}${location}`,
    `🔗 ${listing.url}`,
  ].join('\n');
}

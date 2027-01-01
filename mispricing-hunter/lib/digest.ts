// Digest diario: las 3 mejores gangas activas al canal de Telegram.

import { getConfig } from './config';
import { buildDailyDigest, selectTopDeals } from './distribution';
import { getPublicHitStats } from './public';
import { getStore } from './store';
import { sendTelegramMessage } from './telegram';

export interface DigestResult {
  at: string;
  sent: boolean;
  count: number;
  skipped?: string;
  error?: string;
}

export async function runDailyDigest(): Promise<DigestResult> {
  const cfg = getConfig();
  const store = getStore();
  await store.ensureReady();
  const at = new Date().toISOString();

  const listings = await store.getListings({ limit: 2000, includeBought: true });
  const top = selectTopDeals(listings, 3);
  const stats = await getPublicHitStats();

  let result: DigestResult;
  if (top.length === 0) {
    result = { at, sent: false, count: 0, skipped: 'Sin gangas activas para el digest' };
  } else {
    const chatId = cfg.telegramChannelId || cfg.telegramChatId;
    if (!cfg.telegramBotToken || !chatId) {
      result = {
        at,
        sent: false,
        count: top.length,
        skipped: 'Telegram no configurado: define TELEGRAM_BOT_TOKEN y TELEGRAM_CHANNEL_ID (o TELEGRAM_CHAT_ID)',
      };
    } else {
      const text = buildDailyDigest(listings, stats, 3);
      const sentResult = await sendTelegramMessage(text, chatId);
      result = {
        at,
        sent: sentResult.ok,
        count: top.length,
        error: sentResult.ok ? undefined : sentResult.error,
      };
    }
  }

  await store.setMeta('lastDigestAt', at);
  await store.setMeta('lastDigestSummary', JSON.stringify(result));
  return result;
}

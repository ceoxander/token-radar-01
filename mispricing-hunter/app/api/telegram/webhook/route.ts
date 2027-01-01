// Webhook de Telegram: /start responde con el enlace de suscripción y el contador público de aciertos.
// Si TELEGRAM_WEBHOOK_SECRET está configurado, exige el header X-Telegram-Bot-Api-Secret-Token.

import { NextRequest, NextResponse } from 'next/server';
import { buildStartReply, parseStartCommand } from '@/lib/distribution';
import { subscriptionLink } from '@/lib/distribution';
import { getPublicHitStats } from '@/lib/public';
import { sendTelegramMessage } from '@/lib/telegram';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    ok: true,
    endpoint: 'telegram-webhook',
    webhookSecretConfigured: Boolean((process.env.TELEGRAM_WEBHOOK_SECRET ?? '').trim()),
  });
}

export async function POST(request: NextRequest) {
  const secret = (process.env.TELEGRAM_WEBHOOK_SECRET ?? '').trim();
  if (secret) {
    const header = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
    if (header !== secret) {
      return NextResponse.json({ error: 'Secreto de webhook inválido' }, { status: 401 });
    }
  }

  const update = await request.json().catch(() => null);
  const start = parseStartCommand(update);
  if (!start) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  try {
    const stats = await getPublicHitStats();
    const reply = buildStartReply(subscriptionLink(), stats);
    const result = await sendTelegramMessage(reply, start.chatId);
    if (!result.ok) {
      return NextResponse.json({ ok: true, replied: false, error: result.error }, { status: 502 });
    }
    return NextResponse.json({ ok: true, replied: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    return NextResponse.json({ error: `No se pudo responder /start: ${message}` }, { status: 500 });
  }
}

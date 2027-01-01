// Cron diario: publica en el canal de Telegram las 3 mejores gangas activas del día.
// Protegido con CRON_SECRET igual que /api/cron/scan.

import { NextRequest, NextResponse } from 'next/server';
import { getConfig } from '@/lib/config';
import { runDailyDigest } from '@/lib/digest';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function unauthorized(message: string) {
  return NextResponse.json({ error: message }, { status: 401 });
}

export async function GET(request: NextRequest) {
  const cfg = getConfig();
  if (cfg.cronSecret) {
    const header = request.headers.get('authorization') ?? '';
    const token = header.replace(/^Bearer\s+/i, '').trim();
    if (token !== cfg.cronSecret) return unauthorized('Token de cron inválido');
  } else if (cfg.mode === 'supabase' || cfg.dashboardPassword) {
    return unauthorized('CRON_SECRET no configurado');
  }

  try {
    const digest = await runDailyDigest();
    const status = digest.error && !digest.sent ? 502 : 200;
    return NextResponse.json({ digest }, { status });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    return NextResponse.json({ error: `El digest falló: ${message}` }, { status: 500 });
  }
}

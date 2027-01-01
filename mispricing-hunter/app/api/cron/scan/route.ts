import { NextRequest, NextResponse } from 'next/server';
import { getConfig } from '@/lib/config';
import { runPipeline } from '@/lib/pipeline';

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
    if (token !== cfg.cronSecret) {
      return unauthorized('Token de cron inválido');
    }
  } else if (cfg.mode === 'supabase' || cfg.dashboardPassword) {
    // En producción el cron debe ir firmado con CRON_SECRET.
    return unauthorized('CRON_SECRET no configurado');
  }
  // En demo local sin contraseña se permite el disparo para probar el cron.

  try {
    const summary = await runPipeline('cron');
    return NextResponse.json({ summary });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    return NextResponse.json({ error: `El escaneo falló: ${message}` }, { status: 500 });
  }
}

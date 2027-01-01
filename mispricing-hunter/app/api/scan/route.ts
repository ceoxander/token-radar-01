import { requirePanelAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { runPipeline } from '@/lib/pipeline';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST() {
  const access = await requirePanelAccess();
  if (!access.ok) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  try {
    const summary = await runPipeline('manual');
    return NextResponse.json({ summary });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    return NextResponse.json({ error: `El escaneo falló: ${message}` }, { status: 500 });
  }
}

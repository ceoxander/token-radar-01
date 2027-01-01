import { requirePanelAccess } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { getPriceHistory } from '@/lib/dashboard';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const access = await requirePanelAccess();
  if (!access.ok) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const model = request.nextUrl.searchParams.get('model')?.trim();
  const currency = request.nextUrl.searchParams.get('currency')?.trim() || undefined;
  if (!model) {
    return NextResponse.json({ error: 'Falta el parámetro model' }, { status: 400 });
  }
  try {
    const history = await getPriceHistory(model, currency);
    return NextResponse.json(history);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    return NextResponse.json({ error: `No se pudo cargar el histórico: ${message}` }, { status: 500 });
  }
}

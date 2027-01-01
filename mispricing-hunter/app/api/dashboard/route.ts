import { requirePanelAccess } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { getDashboardData } from '@/lib/dashboard';

export const dynamic = 'force-dynamic';

export async function GET() {
  const access = await requirePanelAccess();
  if (!access.ok) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  try {
    const data = await getDashboardData();
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    return NextResponse.json({ error: `No se pudo cargar el panel: ${message}` }, { status: 500 });
  }
}

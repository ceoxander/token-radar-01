import { NextResponse } from 'next/server';
import { getAuthMode, getCurrentUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'No autorizado', mode: getAuthMode() }, { status: 401 });
  }
  return NextResponse.json({ user, mode: getAuthMode() });
}

import { NextResponse } from 'next/server';
import packageJson from '../../../package.json';
import { getConfig } from '@/lib/config';
import type { HealthResponse } from '@/lib/types';

export const dynamic = 'force-dynamic';

/** Comprobación pública de salud: no requiere auth y no toca la base de datos. */
export function GET() {
  const body: HealthResponse = {
    status: 'ok',
    mode: getConfig().mode,
    time: new Date().toISOString(),
    version: packageJson.version,
  };
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
}

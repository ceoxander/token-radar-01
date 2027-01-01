// Panel privado: HTTP Basic Auth cuando DASHBOARD_PASSWORD está definido.
// Protege la página "/" y las rutas de datos; el cron tiene su propio CRON_SECRET.

import { NextRequest, NextResponse } from 'next/server';

const PROTECTED_API = ['/api/dashboard', '/api/history', '/api/purchases', '/api/scan'];

function isProtected(pathname: string): boolean {
  if (pathname === '/') return true;
  return PROTECTED_API.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function decodeBasic(header: string): { user: string; pass: string } | null {
  if (!header.startsWith('Basic ')) return null;
  try {
    const decoded = atob(header.slice(6).trim());
    const separator = decoded.indexOf(':');
    if (separator < 0) return null;
    return { user: decoded.slice(0, separator), pass: decoded.slice(separator + 1) };
  } catch {
    return null;
  }
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!isProtected(pathname)) return NextResponse.next();

  const password = process.env.DASHBOARD_PASSWORD ?? '';
  if (!password) return NextResponse.next();

  const expectedUser = process.env.DASHBOARD_USER?.trim() || 'admin';
  const credentials = decodeBasic(request.headers.get('authorization') ?? '');

  if (credentials && safeEqual(credentials.user, expectedUser) && safeEqual(credentials.pass, password)) {
    return NextResponse.next();
  }

  const isApi = pathname.startsWith('/api/');
  const response = isApi
    ? NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    : new NextResponse('No autorizado. Configura DASHBOARD_USER y DASHBOARD_PASSWORD para acceder.', {
        status: 401,
      });
  response.headers.set('WWW-Authenticate', 'Basic realm="Misprice Hunter", charset="UTF-8"');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export const config = {
  matcher: ['/', '/api/:path*'],
};

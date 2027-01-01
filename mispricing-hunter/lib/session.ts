// Tokens de sesión firmados (HMAC-SHA256) y hash de contraseñas para el modo demo.
// En modo Supabase la sesión la gestiona @supabase/ssr; estas funciones son puras y testeables.

import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'mh_session';

export interface SessionPayload {
  sub: string;
  email: string;
  /** Milisegundos epoch de caducidad. */
  exp: number;
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** Firma un token `payloadBase64Url.firmaBase64Url`. */
export function signSessionToken(payload: SessionPayload, secret: string): string {
  const data = toBase64Url(JSON.stringify(payload));
  const signature = toBase64Url(createHmac('sha256', secret).update(data).digest());
  return `${data}.${signature}`;
}

/** Verifica firma y caducidad. Devuelve null si el token no es válido. */
export function verifySessionToken(token: string, secret: string, nowMs: number = Date.now()): SessionPayload | null {
  try {
    const [data, signature] = token.split('.');
    if (!data || !signature) return null;
    const expected = toBase64Url(createHmac('sha256', secret).update(data).digest());
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const json = Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    const payload = JSON.parse(json) as SessionPayload;
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string' || typeof payload.exp !== 'number') {
      return null;
    }
    if (payload.exp <= nowMs) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Hash de contraseña con scrypt y sal aleatoria: `sal:hash`. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

/** Compara una contraseña con su hash almacenado en tiempo constante. */
export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [salt, expectedHex] = stored.split(':');
    if (!salt || !expectedHex) return false;
    const actual = scryptSync(password, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

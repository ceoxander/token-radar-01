// Autenticación del panel.
// - Con Supabase + SUPABASE_ANON_KEY: Supabase Auth (email/contraseña) y cookies vía @supabase/ssr.
// - Sin credenciales: modo demo local (usuarios en memoria del proceso + cookie HMAC firmada).
// - HTTP Basic Auth (DASHBOARD_USER/DASHBOARD_PASSWORD) sigue disponible como acceso del propietario.

import { timingSafeEqual } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getConfig } from './config';
import { normalizePlan, type PlanId } from './plans';
import {
  SESSION_COOKIE,
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './session';
import { getStore } from './store';
import type { AuthUser, Subscription } from './types';

export type AuthMode = 'supabase' | 'demo';

export interface AuthSuccess {
  ok: true;
  user: AuthUser;
  pendingConfirmation?: boolean;
}

export interface AuthFailure {
  ok: false;
  status: number;
  error: string;
}

export type AuthResult = AuthSuccess | AuthFailure;

interface DemoUser {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

interface AuthGlobal {
  __mhDemoUsers?: Map<string, DemoUser>;
}

function demoUsers(): Map<string, DemoUser> {
  const g = globalThis as unknown as AuthGlobal;
  if (!g.__mhDemoUsers) g.__mhDemoUsers = new Map();
  return g.__mhDemoUsers;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function authSecret(): string {
  return (process.env.AUTH_SECRET ?? '').trim() || 'mh-dev-secret-cambia-esto-en-produccion';
}

export function getAuthMode(): AuthMode {
  const cfg = getConfig();
  if (cfg.mode === 'supabase' && cfg.supabaseAnonKey) return 'supabase';
  return 'demo';
}

async function supabaseAuthClient() {
  const cfg = getConfig();
  const cookieStore = await cookies();
  return createServerClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          try {
            cookieStore.set(name, value, options);
          } catch {
            // En Server Components no se pueden escribir cookies; se ignora.
          }
        }
      },
    },
  });
}

async function planForEmail(email: string): Promise<PlanId> {
  try {
    const subscription = await getStore().getSubscription(email);
    if (subscription && subscription.status === 'active') return normalizePlan(subscription.plan);
  } catch {
    // Sin tabla o sin conexión: plan gratuito por defecto.
  }
  return 'free';
}

async function ensureFreeSubscription(email: string, userId: string | null): Promise<void> {
  try {
    const store = getStore();
    const existing = await store.getSubscription(email);
    if (existing) return;
    const now = new Date().toISOString();
    const subscription: Subscription = {
      id: '',
      email,
      userId,
      plan: 'free',
      status: 'active',
      provider: 'signup',
      providerSubscriptionId: null,
      telegramChatId: null,
      currentPeriodEnd: null,
      createdAt: now,
      updatedAt: now,
    };
    await store.upsertSubscription(subscription);
  } catch {
    // El alta no debe fallar si la tabla subscriptions aún no existe.
  }
}

async function setDemoSession(sub: string, email: string): Promise<void> {
  const cookieStore = await cookies();
  const token = signSessionToken({ sub, email, exp: Date.now() + SESSION_TTL_MS }, authSecret());
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.VERCEL === '1',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

/** Usuario autenticado por cookie de sesión (Supabase o demo) o null. */
export async function getCurrentUser(): Promise<AuthUser | null> {
  if (getAuthMode() === 'demo') {
    try {
      const cookieStore = await cookies();
      const token = cookieStore.get(SESSION_COOKIE)?.value;
      if (!token) return null;
      const payload = verifySessionToken(token, authSecret());
      if (!payload) return null;
      const email = normalizeEmail(payload.email);
      const plan = await planForEmail(email);
      return { id: payload.sub, email, plan };
    } catch {
      return null;
    }
  }

  try {
    const supabase = await supabaseAuthClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user?.email) return null;
    const email = normalizeEmail(data.user.email);
    const plan = await planForEmail(email);
    return { id: data.user.id, email, plan };
  } catch {
    return null;
  }
}

/** Alta con email y contraseña. En demo crea el usuario, la suscripción gratis e inicia sesión. */
export async function signUpUser(emailRaw: string, password: string): Promise<AuthResult> {
  const email = normalizeEmail(emailRaw);
  if (!EMAIL_RE.test(email)) return { ok: false, status: 400, error: 'Email inválido' };
  if (typeof password !== 'string' || password.length < 6) {
    return { ok: false, status: 400, error: 'La contraseña debe tener al menos 6 caracteres' };
  }

  if (getAuthMode() === 'supabase') {
    try {
      const supabase = await supabaseAuthClient();
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error) return { ok: false, status: 400, error: error.message };
      const userId = data.user?.id ?? null;
      await ensureFreeSubscription(email, userId);
      const plan = await planForEmail(email);
      return {
        ok: true,
        user: { id: userId ?? email, email, plan },
        pendingConfirmation: !data.session,
      };
    } catch (error) {
      return { ok: false, status: 500, error: error instanceof Error ? error.message : 'Error de Supabase Auth' };
    }
  }

  const users = demoUsers();
  if (users.has(email)) return { ok: false, status: 409, error: 'El email ya está registrado' };
  const user: DemoUser = {
    id: `demo-${email}`,
    email,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  };
  users.set(email, user);
  await ensureFreeSubscription(email, user.id);
  await setDemoSession(user.id, email);
  const plan = await planForEmail(email);
  return { ok: true, user: { id: user.id, email, plan } };
}

/** Inicio de sesión con email y contraseña. */
export async function signInUser(emailRaw: string, password: string): Promise<AuthResult> {
  const email = normalizeEmail(emailRaw);
  if (!EMAIL_RE.test(email) || typeof password !== 'string' || password.length === 0) {
    return { ok: false, status: 400, error: 'Indica email y contraseña válidos' };
  }

  if (getAuthMode() === 'supabase') {
    try {
      const supabase = await supabaseAuthClient();
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error || !data.user) {
        return { ok: false, status: 401, error: error?.message || 'Credenciales incorrectas' };
      }
      const plan = await planForEmail(email);
      return { ok: true, user: { id: data.user.id, email, plan } };
    } catch (error) {
      return { ok: false, status: 500, error: error instanceof Error ? error.message : 'Error de Supabase Auth' };
    }
  }

  const user = demoUsers().get(email);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return { ok: false, status: 401, error: 'Email o contraseña incorrectos' };
  }
  await setDemoSession(user.id, email);
  const plan = await planForEmail(email);
  return { ok: true, user: { id: user.id, email, plan } };
}

/** Cierra la sesión actual. */
export async function signOutUser(): Promise<void> {
  if (getAuthMode() === 'supabase') {
    try {
      const supabase = await supabaseAuthClient();
      await supabase.auth.signOut();
      return;
    } catch {
      // Continúa limpiando cookies locales.
    }
  }
  try {
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.VERCEL === '1',
      path: '/',
      maxAge: 0,
    });
  } catch {
    // Sin contexto de cookies.
  }
}

function safeEqualText(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** Comprueba HTTP Basic Auth cuando DASHBOARD_PASSWORD está configurado. */
export async function hasBasicAuthAccess(): Promise<boolean> {
  const cfg = getConfig();
  if (!cfg.dashboardPassword) return false;
  try {
    const header = (await headers()).get('authorization') ?? '';
    if (!header.startsWith('Basic ')) return false;
    const decoded = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8');
    const sep = decoded.indexOf(':');
    if (sep < 0) return false;
    const user = decoded.slice(0, sep);
    const pass = decoded.slice(sep + 1);
    return safeEqualText(user, cfg.dashboardUser) && safeEqualText(pass, cfg.dashboardPassword);
  } catch {
    return false;
  }
}

export interface PanelAccess {
  ok: boolean;
  user: AuthUser | null;
  via: 'session' | 'basic' | null;
}

/** Acceso al panel y a sus APIs: sesión de usuario o Basic Auth del propietario. */
export async function requirePanelAccess(): Promise<PanelAccess> {
  const user = await getCurrentUser();
  if (user) return { ok: true, user, via: 'session' };
  if (await hasBasicAuthAccess()) return { ok: true, user: null, via: 'basic' };
  return { ok: false, user: null, via: null };
}

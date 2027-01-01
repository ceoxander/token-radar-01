'use client';

import { useState, type FormEvent } from 'react';

interface AuthFormProps {
  initialMode: 'login' | 'signup';
  plan?: string | null;
}

export default function AuthForm({ initialMode, plan = null }: AuthFormProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = (await response.json().catch(() => null)) as
        | { user?: { email: string }; error?: string; pendingConfirmation?: boolean }
        | null;
      if (!response.ok) throw new Error(json?.error ?? `Error HTTP ${response.status}`);
      if (json?.pendingConfirmation) {
        setNotice('Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.');
        setBusy(false);
        setMode('login');
        return;
      }
      window.location.assign('/panel');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la solicitud');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-1 text-sm">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError(null);
          }}
          className={`flex-1 rounded-md px-3 py-1.5 font-medium transition ${
            mode === 'login' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Iniciar sesión
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setError(null);
          }}
          className={`flex-1 rounded-md px-3 py-1.5 font-medium transition ${
            mode === 'signup' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Crear cuenta
        </button>
      </div>

      {mode === 'signup' && plan && (
        <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2 text-xs text-emerald-200/90">
          Plan elegido: <strong className="uppercase">{plan}</strong>. Crea tu cuenta con este email y después completa el
          pago en Lemon Squeezy; el plan se activa automáticamente.
        </p>
      )}

      <div>
        <label htmlFor="email" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
          Email
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="tu@email.com"
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
        />
      </div>

      <div>
        <label htmlFor="password" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
          Contraseña
        </label>
        <input
          id="password"
          type="password"
          required
          minLength={mode === 'signup' ? 6 : undefined}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={mode === 'signup' ? 'Mínimo 6 caracteres' : 'Tu contraseña'}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
        />
      </div>

      {error && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{error}</p>}
      {notice && (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">{notice}</p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? 'Procesando…' : mode === 'signup' ? 'Crear cuenta gratis' : 'Entrar al panel'}
      </button>
    </form>
  );
}

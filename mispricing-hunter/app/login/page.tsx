import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import AuthForm from '@/components/AuthForm';
import { getCurrentUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';
// El login queda fuera de los buscadores.
export const metadata: Metadata = {
  title: 'Entrar',
  robots: { index: false, follow: false },
};
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; plan?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect('/panel');
  const params = await searchParams;
  const initialMode = params.mode === 'signup' ? 'signup' : 'login';
  const plan = typeof params.plan === 'string' ? params.plan : null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,#0f2a24_0%,#020617_45%)] px-4 py-12">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex items-center justify-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-sm font-bold tracking-tight text-emerald-300">
            MH
          </span>
          <span className="text-base font-semibold tracking-tight text-slate-50">Misprice Hunter</span>
        </Link>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <h1 className="text-lg font-semibold text-slate-50">
            {initialMode === 'signup' ? 'Crea tu cuenta' : 'Entra a tu panel'}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Accede a las gangas detectadas, tu histórico de precios y tu P&L.
          </p>
          <div className="mt-5">
            <AuthForm initialMode={initialMode} plan={plan} />
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-slate-500">
          <Link href="/" className="hover:text-slate-300">
            Volver a la portada
          </Link>
        </p>
      </div>
    </main>
  );
}

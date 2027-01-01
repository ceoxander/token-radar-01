import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Dashboard from '@/components/Dashboard';
import { requirePanelAccess } from '@/lib/auth';
import { getDashboardData } from '@/lib/dashboard';

export const dynamic = 'force-dynamic';
// El panel es privado: nunca debe indexarse.
export const metadata: Metadata = {
  title: 'Panel privado',
  robots: { index: false, follow: false },
};
export default async function PanelPage() {
  const access = await requirePanelAccess();
  if (!access.ok) redirect('/login');

  try {
    const data = await getDashboardData();
    return <Dashboard initialData={data} userEmail={access.user?.email ?? null} />;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-12">
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-slate-100">
          <h1 className="text-lg font-semibold">No se pudo cargar el panel</h1>
          <p className="mt-2 break-words text-sm text-rose-200">{message}</p>
          <div className="mt-4 space-y-1 text-xs text-slate-300">
            <p>Si acabas de conectar Supabase, ejecuta las migraciones SQL en orden:</p>
            <p>
              <code className="rounded bg-slate-900 px-1.5 py-0.5">supabase/migrations/0001_init.sql</code>
            </p>
            <p>
              <code className="rounded bg-slate-900 px-1.5 py-0.5">0002_calibration.sql</code> y{' '}
              <code className="rounded bg-slate-900 px-1.5 py-0.5">0003_subscriptions.sql</code>
            </p>
            <p className="pt-2">Revisa también SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY, o déjalas vacías para usar el modo demo.</p>
          </div>
        </div>
      </main>
    );
  }
}

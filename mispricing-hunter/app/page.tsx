import Link from 'next/link';
import { formatMoney } from '@/lib/normalize';
import { getPublicHomeData, type PublicHomeData } from '@/lib/public';

export const dynamic = 'force-dynamic';

const FALLBACK_DATA: PublicHomeData = {
  mode: 'demo',
  deals: [],
  stats: { activeDeals: 0, soldCount: 0, realizedPnl: 0, profitableSold: 0, dealsAlerted: 0 },
  plans: [],
};

const PLAN_FEATURES: Record<string, string[]> = {
  free: ['2 alertas al día por Telegram', '5 mejores gangas en la portada', 'Panel privado con P&L'],
  pro: ['25 alertas al día por Telegram', 'Alertas ordenadas por z-score robusto', 'Histórico de 30 días por modelo y zona'],
  business: ['100 alertas al día por Telegram', 'Varios destinatarios de Telegram', 'Soporte prioritario por email'],
};

export default async function HomePage() {
  let data = FALLBACK_DATA;
  try {
    data = await getPublicHomeData();
  } catch {
    data = FALLBACK_DATA;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-4 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-sm font-bold tracking-tight text-emerald-300">
              MH
            </span>
            <span className="text-base font-semibold tracking-tight text-slate-50">Misprice Hunter</span>
          </Link>
          <nav className="ml-auto flex items-center gap-4 text-sm text-slate-300">
            <a href="#demo" className="hidden hover:text-emerald-300 sm:inline">
              Gangas
            </a>
            <a href="#como" className="hidden hover:text-emerald-300 sm:inline">
              Cómo funciona
            </a>
            <a href="#precios" className="hover:text-emerald-300">
              Precios
            </a>
            <Link href="/login" className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 hover:border-slate-500">
              Entrar
            </Link>
            <Link
              href="/login?mode=signup"
              className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-emerald-950 hover:bg-emerald-400"
            >
              Empezar gratis
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pb-14 pt-16 sm:px-6 sm:pt-24">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              Detector de gangas en MercadoLibre, eBay y Wallapop
            </p>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-slate-50 sm:text-5xl">
              Encuentra anuncios muy por debajo de su precio de mercado antes que nadie.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Comparamos cada anuncio público contra la mediana y la dispersión real de su modelo y su zona en los
              últimos 30 días. Si el precio es una anomalía clara y el vendedor es fiable, te avisamos por Telegram con
              el margen estimado.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/login?mode=signup"
                className="rounded-lg bg-emerald-500 px-5 py-3 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-400"
              >
                Empezar gratis
              </Link>
              <Link
                href="/login"
                className="rounded-lg border border-slate-700 px-5 py-3 text-sm font-medium text-slate-200 transition hover:border-slate-500"
              >
                Ya tengo cuenta
              </Link>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Plan gratuito sin tarjeta. Alertas limitadas según tu plan; cancela cuando quieras.
            </p>
          </div>
        </section>

        {/* Demo: 5 mejores gangas */}
        <section id="demo" className="border-y border-slate-800/80 bg-slate-900/30">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-50">Las 5 mejores gangas detectadas</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Ordenadas por z-score robusto (cuánto se aleja el precio de la mediana de su modelo y zona).
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                  data.mode === 'demo'
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                    : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                }`}
              >
                {data.mode === 'demo' ? 'Datos demo' : 'Datos en vivo'}
              </span>
            </div>

            {data.mode === 'demo' && (
              <p className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2 text-xs text-amber-200/90">
                Modo demo: estas gangas son datos semilla representativos mientras se conectan las fuentes y Supabase.
              </p>
            )}

            {data.deals.length === 0 ? (
              <p className="mt-8 rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-400">
                Todavía no hay gangas activas. El escáner se ejecuta cada 10 minutos; vuelve pronto.
              </p>
            ) : (
              <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {data.deals.map((deal, index) => {
                  const discount = deal.discountPct !== null ? Math.round(deal.discountPct * 100) : null;
                  return (
                    <article
                      key={deal.id}
                      className={`flex flex-col rounded-xl border border-slate-800 bg-slate-950/70 p-5 ${
                        index === 0 ? 'md:col-span-2 lg:col-span-1 lg:border-emerald-500/40' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span className="rounded-full bg-slate-800 px-2 py-0.5 font-medium text-slate-300">
                          {deal.sourceLabel} · {deal.zone}
                        </span>
                        {discount !== null && (
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                            -{Math.max(0, discount)}% vs mediana
                          </span>
                        )}
                      </div>
                      <h3 className="mt-3 line-clamp-2 text-sm font-semibold leading-snug text-slate-100">
                        {deal.title}
                      </h3>
                      <p className="mt-3 text-2xl font-semibold tabular-nums text-emerald-300">
                        {formatMoney(deal.price, deal.currency)}
                      </p>
                      <dl className="mt-3 space-y-1 text-xs text-slate-400">
                        <div className="flex justify-between gap-2">
                          <dt>Mediana 30 días</dt>
                          <dd className="tabular-nums text-slate-300">
                            {formatMoney(deal.median, deal.currency)}
                            {deal.sampleSize > 0 && <span className="text-slate-500"> (n={deal.sampleSize})</span>}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt>Margen estimado</dt>
                          <dd className="tabular-nums text-slate-300">{formatMoney(deal.estimatedMargin, deal.currency)}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt>z robusto</dt>
                          <dd className="tabular-nums text-slate-300">
                            {deal.robustZ !== null ? deal.robustZ.toFixed(1) : '—'}
                          </dd>
                        </div>
                      </dl>
                      <a
                        href={deal.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-center text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                      >
                        Ver anuncio
                      </a>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Contador público de aciertos */}
            <div className="mt-8 grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:grid-cols-4">
              <Counter label="Gangas activas" value={String(data.stats.activeDeals)} />
              <Counter label="Operaciones cerradas" value={String(data.stats.soldCount)} />
              <Counter label="Aciertos (P&L positivo)" value={String(data.stats.profitableSold)} />
              <Counter label="Ganancia verificada" value={formatMoney(data.stats.realizedPnl, 'USD')} />
            </div>
          </div>
        </section>

        {/* Cómo funciona */}
        <section id="como" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-50">Cómo funciona</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            <Step
              number="01"
              title="Recopilamos precios públicos"
              body="Leemos anuncios públicos de MercadoLibre, eBay y Wallapop cada 10 minutos, con límite por dominio, respeto de robots y caché."
            />
            <Step
              number="02"
              title="Mediana, MAD y z-score robusto"
              body="Agrupamos por modelo, moneda y zona, calculamos mediana y MAD de 30 días y descartamos accesorios, lotes y anuncios para partes."
            />
            <Step
              number="03"
              title="Alerta con margen estimado"
              body="Si el z-score supera el umbral calibrado y el vendedor tiene buena reputación, recibes la alerta por Telegram con enlace y margen."
            />
          </div>
        </section>

        {/* Precios */}
        <section id="precios" className="border-t border-slate-800/80 bg-slate-900/30">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-50">Precios simples</h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-400">
              Empieza gratis y sube de plan cuando quieras más alertas al día. El pago se gestiona con Lemon Squeezy y
              el plan se activa automáticamente en tu cuenta por email.
            </p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {data.plans.map((plan) => {
                const featured = plan.id === 'pro';
                const ctaHref = plan.checkoutUrl ?? (plan.id === 'free' ? '/login?mode=signup' : `/login?mode=signup&plan=${plan.id}`);
                return (
                  <div
                    key={plan.id}
                    className={`flex flex-col rounded-xl border p-6 ${
                      featured
                        ? 'border-emerald-500/50 bg-emerald-500/[0.06]'
                        : 'border-slate-800 bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-semibold text-slate-100">{plan.label}</h3>
                      {featured && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                          Recomendado
                        </span>
                      )}
                    </div>
                    <p className="mt-4 text-3xl font-semibold tabular-nums text-slate-50">
                      {plan.priceUsd === 0 ? '0 USD' : `${plan.priceUsd} USD`}
                      <span className="text-sm font-normal text-slate-500"> /mes</span>
                    </p>
                    <ul className="mt-4 space-y-2 text-sm text-slate-300">
                      {(PLAN_FEATURES[plan.id] ?? []).map((feature) => (
                        <li key={feature} className="flex gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                    <a
                      href={ctaHref}
                      className={`mt-6 rounded-lg px-4 py-2.5 text-center text-sm font-semibold transition ${
                        featured
                          ? 'bg-emerald-500 text-emerald-950 hover:bg-emerald-400'
                          : 'border border-slate-700 text-slate-200 hover:border-slate-500'
                      }`}
                    >
                      {plan.id === 'free' ? 'Empezar gratis' : 'Suscribirme'}
                    </a>
                    {plan.id !== 'free' && !plan.checkoutUrl && (
                      <p className="mt-2 text-[11px] text-amber-300/80">
                        Checkout de Lemon Squeezy pendiente de configurar; al crear la cuenta te avisamos.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            {data.plans.length === 0 && (
              <p className="mt-6 text-sm text-slate-500">Los planes se cargan al iniciar la aplicación.</p>
            )}
          </div>
        </section>

        {/* CTA final */}
        <section className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-50">
            Deja que el mercado trabaje para ti.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-slate-400">
            Regístrate en local en segundos, activa tu plan y recibe las mejores gangas del día en tu Telegram.
          </p>
          <Link
            href="/login?mode=signup"
            className="mt-6 inline-block rounded-lg bg-emerald-500 px-6 py-3 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-400"
          >
            Crear cuenta gratis
          </Link>
        </section>
      </main>

      <footer className="border-t border-slate-800/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-slate-500 sm:px-6">
          <span>Misprice Hunter · detector de gangas con datos públicos de anuncios</span>
          <nav className="flex items-center gap-4">
            <Link href="/login" className="hover:text-slate-300">
              Entrar
            </Link>
            <Link href="/panel" className="hover:text-slate-300">
              Panel
            </Link>
            <a href="#precios" className="hover:text-slate-300">
              Precios
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

function Counter({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xl font-semibold tabular-nums text-slate-50">{value}</div>
      <div className="mt-0.5 text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
    </div>
  );
}

function Step({ number, title, body }: { number: string; title: string; body: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
      <span className="text-xs font-semibold tracking-widest text-emerald-400">{number}</span>
      <h3 className="mt-2 text-base font-semibold text-slate-100">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-slate-400">{body}</p>
    </div>
  );
}

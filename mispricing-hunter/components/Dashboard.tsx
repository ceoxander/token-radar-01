'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import ModelBars from '@/components/ModelBars';
import PriceChart from '@/components/PriceChart';
import { categoryLabel, formatMoney } from '@/lib/normalize';
import type {
  DashboardData,
  Listing,
  PriceHistoryResponse,
  Purchase,
  ScanSummary,
} from '@/lib/types';

const SOURCE_LABELS: Record<string, string> = {
  mercadolibre: 'MercadoLibre',
  wallapop: 'Wallapop',
  ebay: 'eBay',
  fbmarketplace: 'FB Marketplace',
  vinted: 'Vinted',
  demo: 'Demo',
  manual: 'Manual',
};

type SortKey =
  | 'title'
  | 'source'
  | 'price'
  | 'median'
  | 'discountPct'
  | 'estimatedMargin'
  | 'sellerReputation'
  | 'lastSeenAt';

interface SortState {
  key: SortKey;
  dir: 'asc' | 'desc';
}

function sortNullable(a: number | null, b: number | null, dir: number): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a - b) * dir;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const formatted = new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }).format(date);
  return `${formatted} UTC`;
}

function pickDefaultSelection(data: DashboardData): { modelKey: string; currency: string } | null {
  const model = data.models.find((item) => item.deals > 0) ?? data.models[0];
  return model ? { modelKey: model.modelKey, currency: model.currency } : null;
}

function dominantCurrency(listings: Listing[]): string {
  const counts = new Map<string, number>();
  for (const listing of listings) {
    if (listing.status !== 'active' || !listing.isDeal) continue;
    counts.set(listing.currency, (counts.get(listing.currency) ?? 0) + 1);
  }
  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  return sorted[0]?.[0] ?? 'USD';
}

export default function Dashboard({
  initialData,
  userEmail = null,
}: {
  initialData: DashboardData;
  userEmail?: string | null;
}) {
  const [data, setData] = useState<DashboardData>(initialData);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [dealsOnly, setDealsOnly] = useState(false);
  const [sort, setSort] = useState<SortState>({ key: 'discountPct', dir: 'desc' });

  const [selection, setSelection] = useState<{ modelKey: string; currency: string } | null>(() =>
    pickDefaultSelection(initialData),
  );
  const [history, setHistory] = useState<PriceHistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyTick, setHistoryTick] = useState(0);

  const [scanning, setScanning] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [buyTarget, setBuyTarget] = useState<Listing | null>(null);
  const [buyForm, setBuyForm] = useState({ buyPrice: '', extraCosts: '0', notes: '' });
  const [buyBusy, setBuyBusy] = useState(false);

  const [sellingId, setSellingId] = useState<string | null>(null);
  const [saleInput, setSaleInput] = useState('');
  const [purchaseBusy, setPurchaseBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch('/api/dashboard', { cache: 'no-store' });
      const json = (await response.json().catch(() => null)) as (DashboardData & { error?: string }) | null;
      if (!response.ok || !json) throw new Error(json?.error ?? `Error HTTP ${response.status}`);
      setData(json);
      setHistoryTick((tick) => tick + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el panel');
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Carga el histórico del modelo seleccionado.
  useEffect(() => {
    if (!selection) {
      setHistory(null);
      setHistoryLoading(false);
      return;
    }
    let cancelled = false;
    setHistoryLoading(true);
    const params = new URLSearchParams({ model: selection.modelKey, currency: selection.currency });
    fetch(`/api/history?${params.toString()}`, { cache: 'no-store' })
      .then(async (response) => {
        const json = (await response.json().catch(() => null)) as (PriceHistoryResponse & { error?: string }) | null;
        if (!response.ok || !json) throw new Error(json?.error ?? `Error HTTP ${response.status}`);
        if (!cancelled) setHistory(json);
      })
      .catch(() => {
        if (!cancelled) setHistory(null);
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selection, historyTick]);

  // El aviso inferior se cierra solo.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 9000);
    return () => clearTimeout(timer);
  }, [toast]);

  const runScan = useCallback(async () => {
    setScanning(true);
    setError(null);
    setToast(null);
    try {
      const response = await fetch('/api/scan', { method: 'POST' });
      const json = (await response.json().catch(() => null)) as
        | { summary?: ScanSummary; error?: string }
        | null;
      if (!response.ok || !json?.summary) throw new Error(json?.error ?? `Error HTTP ${response.status}`);
      const summary = json.summary;
      const parts = [
        `${summary.listingsScanned} anuncios`,
        `${summary.deals} gangas`,
        `${summary.newAlerts} alertas nuevas`,
      ];
      let detail = `Escaneo terminado: ${parts.join(' · ')}`;
      if (summary.telegram.sent > 0) detail += ` · Telegram enviadas: ${summary.telegram.sent}`;
      if (summary.telegram.skipped) detail += ` · ${summary.telegram.skipped}`;
      setToast(detail);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'El escaneo falló');
    } finally {
      setScanning(false);
    }
  }, [refresh]);

  const sources = useMemo(
    () => Array.from(new Set(data.listings.map((listing) => listing.source))).sort(),
    [data.listings],
  );
  const categories = useMemo(
    () => Array.from(new Set(data.listings.map((listing) => listing.category))).sort(),
    [data.listings],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const items = data.listings.filter((listing) => {
      if (sourceFilter !== 'all' && listing.source !== sourceFilter) return false;
      if (categoryFilter !== 'all' && listing.category !== categoryFilter) return false;
      if (dealsOnly && !listing.isDeal) return false;
      if (query) {
        const haystack = `${listing.title} ${listing.modelKey} ${listing.sellerName ?? ''} ${listing.location ?? ''}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    const dir = sort.dir === 'asc' ? 1 : -1;
    items.sort((a, b) => {
      switch (sort.key) {
        case 'title':
          return a.title.localeCompare(b.title) * dir;
        case 'source':
          return a.source.localeCompare(b.source) * dir;
        case 'price':
          return (a.price - b.price) * dir;
        case 'median':
          return sortNullable(a.median, b.median, dir);
        case 'discountPct':
          return sortNullable(a.discountPct, b.discountPct, dir);
        case 'estimatedMargin':
          return sortNullable(a.estimatedMargin, b.estimatedMargin, dir);
        case 'sellerReputation':
          return sortNullable(a.sellerReputation, b.sellerReputation, dir);
        case 'lastSeenAt':
          return (new Date(a.lastSeenAt).getTime() - new Date(b.lastSeenAt).getTime()) * dir;
      }
    });
    return items;
  }, [data.listings, search, sourceFilter, categoryFilter, dealsOnly, sort]);

  const toggleSort = (key: SortKey) => {
    setSort((previous) =>
      previous.key === key
        ? { key, dir: previous.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'title' || key === 'source' ? 'asc' : 'desc' },
    );
  };

  const selectModel = (modelKey: string, currency: string) => {
    setSelection({ modelKey, currency });
  };

  const summary = data.summary;
  const degradedSources = Object.values(data.sourceStatus ?? {}).filter(
    (status) => status.source !== 'demo' && (status.status === 'degraded' || status.status === 'blocked'),
  );
  const kpiCurrency = dominantCurrency(data.listings) || data.config.defaultCurrency;
  const openPurchases = data.purchases.filter((purchase) => purchase.status === 'open');
  const expectedOpen = openPurchases.reduce((sum, purchase) => sum + (purchase.expectedProfit ?? 0), 0);
  const investedOpen = openPurchases.reduce(
    (sum, purchase) => sum + purchase.buyPrice + purchase.extraCosts,
    0,
  );

  // ---------------------------------------------------------------------
  // Compra y P&L
  // ---------------------------------------------------------------------
  const openBuy = (listing: Listing) => {
    setBuyTarget(listing);
    setBuyForm({ buyPrice: String(listing.price), extraCosts: '0', notes: '' });
  };

  const submitBuy = async (event: FormEvent) => {
    event.preventDefault();
    if (!buyTarget) return;
    const buyPrice = Number(buyForm.buyPrice);
    const extraCosts = Number(buyForm.extraCosts || '0');
    if (!Number.isFinite(buyPrice) || buyPrice <= 0) {
      setError('El precio de compra debe ser mayor que 0.');
      return;
    }
    if (!Number.isFinite(extraCosts) || extraCosts < 0) {
      setError('Los costos extra no pueden ser negativos.');
      return;
    }
    setBuyBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: buyTarget.id,
          buyPrice,
          extraCosts,
          notes: buyForm.notes,
        }),
      });
      const json = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(json?.error ?? `Error HTTP ${response.status}`);
      setBuyTarget(null);
      setToast(`Compra registrada: ${buyTarget.title}`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la compra');
    } finally {
      setBuyBusy(false);
    }
  };

  const patchPurchase = async (id: string, body: Record<string, unknown>) => {
    setPurchaseBusy(id);
    setError(null);
    try {
      const response = await fetch(`/api/purchases/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(json?.error ?? `Error HTTP ${response.status}`);
      setSellingId(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la compra');
    } finally {
      setPurchaseBusy(null);
    }
  };

  const confirmSale = async (purchase: Purchase) => {
    const salePrice = Number(saleInput);
    if (!Number.isFinite(salePrice) || salePrice < 0) {
      setError('Indica un precio de venta válido (0 o más).');
      return;
    }
    await patchPurchase(purchase.id, { status: 'sold', salePrice });
  };

  const lastScan = data.meta.lastScanAt;

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,#0f2a24_0%,#020617_45%)]">
      {/* Cabecera */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-sm font-bold tracking-tight text-emerald-300">
              MH
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-50">Misprice Hunter</h1>
              <p className="text-xs text-slate-400">Anuncios por debajo de la mediana de mercado</p>
            </div>
            <span
              className={`ml-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                data.mode === 'demo'
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              {data.mode === 'demo' ? 'Modo demo' : 'Supabase'}
            </span>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <a href="/" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-300 transition hover:border-slate-500 hover:text-slate-100">
              Inicio
            </a>
            {userEmail && <span className="hidden md:inline">{userEmail}</span>}
            <span className="hidden sm:inline">Último escaneo: {formatDateTime(lastScan)}</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 ${
                data.telegramConfigured
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  data.telegramConfigured ? 'bg-emerald-400' : 'bg-slate-500'
                }`}
              />
              Telegram {data.telegramConfigured ? 'activo' : 'sin configurar'}
            </span>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing || scanning}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {refreshing ? 'Actualizando…' : 'Actualizar'}
            </button>
            <button
              type="button"
              onClick={() => void runScan()}
              disabled={scanning || refreshing}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-emerald-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {scanning ? 'Escaneando fuentes…' : 'Escanear ahora'}
            </button>
            <button
              type="button"
              onClick={() => {
                void fetch('/api/auth/logout', { method: 'POST' }).finally(() => window.location.assign('/'));
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300"
            >
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {data.mode === 'demo' && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 text-xs text-amber-200/90">
            <strong className="font-semibold text-amber-200">Modo demo:</strong> datos semilla sintéticos en USD para
            probar el panel sin credenciales. Añade <code className="rounded bg-slate-900 px-1">SUPABASE_URL</code> y{' '}
            <code className="rounded bg-slate-900 px-1">SUPABASE_SERVICE_ROLE_KEY</code> para usar anuncios reales y
            persistencia. Las compras del modo demo viven en memoria.
          </div>
        )}

        {degradedSources.length > 0 && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 text-xs text-amber-200/90">
            <strong className="font-semibold text-amber-200">Fuentes degradadas en el último escaneo:</strong>{' '}
            {degradedSources
              .map((status) => {
                const label = SOURCE_LABELS[status.source] ?? status.source;
                const reason = status.status === 'blocked' ? 'bloqueada' : '0 anuncios';
                return `${label}: ${reason}`;
              })
              .join(' · ')}
            . Revisa el resumen del escaneo o TELEMETRY.md.
          </div>
        )}

        {error && (
          <div className="flex items-start justify-between gap-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-xs text-rose-300 underline">
              Cerrar
            </button>
          </div>
        )}

        {/* KPIs */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <KpiCard
            label="Gangas activas"
            value={String(summary.activeDeals)}
            hint={`${summary.activeListings} anuncios activos`}
            accent="emerald"
          />
          <KpiCard
            label="Descuento medio"
            value={summary.avgDealDiscount !== null ? `-${Math.round(summary.avgDealDiscount * 100)}%` : '—'}
            hint={`z robusto ≥ ${data.config.dealZThreshold} · rep ≥ ${Math.round(data.config.minSellerReputation)}`}
          />
          <KpiCard
            label="Margen potencial"
            value={formatMoney(summary.potentialMargin, kpiCurrency)}
            hint="gangas activas, comisión incluida"
          />
          <KpiCard
            label="P&L realizado"
            value={formatMoney(summary.realizedPnl, kpiCurrency)}
            hint={`${summary.soldCount} venta${summary.soldCount === 1 ? '' : 's'} cerrada${summary.soldCount === 1 ? '' : 's'}`}
            tone={summary.realizedPnl > 0 ? 'positive' : summary.realizedPnl < 0 ? 'negative' : undefined}
          />
          <KpiCard
            label="Compras abiertas"
            value={String(summary.openPurchases)}
            hint={`esperado ${formatMoney(expectedOpen, kpiCurrency)}`}
          />
        </section>

        {/* Tabla de anuncios */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="flex flex-wrap items-end gap-3 border-b border-slate-800 px-4 py-4 sm:px-5">
            <div className="min-w-[200px] flex-1">
              <label htmlFor="search" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Buscar
              </label>
              <input
                id="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Título, modelo, vendedor, ciudad…"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="source" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Fuente
              </label>
              <select
                id="source"
                value={sourceFilter}
                onChange={(event) => setSourceFilter(event.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="all">Todas</option>
                {sources.map((source) => (
                  <option key={source} value={source}>
                    {SOURCE_LABELS[source] ?? source}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="category" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Categoría
              </label>
              <select
                id="category"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                <option value="all">Todas</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {categoryLabel(category)}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200">
              <input
                type="checkbox"
                checked={dealsOnly}
                onChange={(event) => setDealsOnly(event.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              Solo gangas
            </label>
            <div className="ml-auto text-xs text-slate-500">
              {filtered.length} de {data.listings.length} anuncios
            </div>
          </div>

          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wide text-slate-500">
                  <SortableTh label="Anuncio" sortKey="title" sort={sort} onSort={toggleSort} />
                  <SortableTh label="Fuente" sortKey="source" sort={sort} onSort={toggleSort} />
                  <SortableTh label="Precio" sortKey="price" sort={sort} onSort={toggleSort} align="right" />
                  <SortableTh label="Mediana 30d" sortKey="median" sort={sort} onSort={toggleSort} align="right" />
                  <SortableTh label="Descuento" sortKey="discountPct" sort={sort} onSort={toggleSort} align="right" />
                  <SortableTh label="Margen est." sortKey="estimatedMargin" sort={sort} onSort={toggleSort} align="right" />
                  <SortableTh label="Vendedor" sortKey="sellerReputation" sort={sort} onSort={toggleSort} />
                  <SortableTh label="Visto" sortKey="lastSeenAt" sort={sort} onSort={toggleSort} />
                  <th className="px-4 py-2.5 text-right font-medium sm:px-5">Acción</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-5 py-12 text-center text-sm text-slate-500">
                      No hay anuncios con estos filtros.
                    </td>
                  </tr>
                )}
                {filtered.map((listing) => {
                  const isSelected =
                    selection?.modelKey === listing.modelKey && selection?.currency === listing.currency;
                  const discount = listing.discountPct !== null ? Math.round(listing.discountPct * 100) : null;
                  return (
                    <tr
                      key={listing.id}
                      className={`border-b border-slate-800/60 align-top transition last:border-0 ${
                        listing.status === 'bought'
                          ? 'bg-sky-500/[0.04]'
                          : isSelected
                            ? 'bg-emerald-500/[0.04]'
                            : 'hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="max-w-[320px] px-4 py-3 sm:px-5">
                        <button
                          type="button"
                          onClick={() => selectModel(listing.modelKey, listing.currency)}
                          className="block text-left font-medium text-slate-100 hover:text-emerald-300"
                          title="Ver histórico de este modelo"
                        >
                          {listing.title}
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          {listing.isDeal && (
                            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300">
                              GANGA
                            </span>
                          )}
                          {!listing.isDeal &&
                            listing.discountPct !== null &&
                            listing.discountPct >= data.config.dealDiscountThreshold &&
                            !listing.reputationOk && (
                              <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                                reputación baja
                              </span>
                            )}
                          {listing.status === 'bought' && (
                            <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-sky-300">comprado</span>
                          )}
                          <span className="rounded bg-slate-800 px-1.5 py-0.5">{listing.modelKey}</span>
                          <span>{categoryLabel(listing.category)}</span>
                          {listing.location && <span>· {listing.location}</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400 sm:px-5">
                        {SOURCE_LABELS[listing.source] ?? listing.source}
                        {listing.condition && (
                          <div className="mt-0.5 text-[11px] text-slate-500">{listing.condition}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-100 sm:px-5">
                        {formatMoney(listing.price, listing.currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-300 sm:px-5">
                        {listing.median !== null ? (
                          <>
                            {formatMoney(listing.median, listing.currency)}
                            <div className="text-[11px] font-normal text-slate-500">n={listing.sampleSize}</div>
                          </>
                        ) : (
                          <span className="text-xs text-slate-600">sin historial</span>
                        )}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-semibold tabular-nums sm:px-5 ${
                          listing.isDeal ? 'text-emerald-300' : discount !== null && discount >= 35 ? 'text-amber-300' : 'text-slate-400'
                        }`}
                      >
                        {discount !== null ? `-${Math.max(0, discount)}%` : '—'}
                        {listing.robustZ !== null && (
                          <div className="text-[11px] font-normal text-slate-500">z {listing.robustZ.toFixed(1)}</div>
                        )}
                      </td>
                      <td
                        className={`px-4 py-3 text-right tabular-nums sm:px-5 ${
                          listing.isDeal ? 'font-semibold text-emerald-300' : 'text-slate-400'
                        }`}
                      >
                        {formatMoney(listing.estimatedMargin, listing.currency)}
                      </td>
                      <td className="px-4 py-3 sm:px-5">
                        <SellerReputation reputation={listing.sellerReputation} reviews={listing.sellerReviews} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-400 sm:px-5">
                        {formatDateTime(listing.lastSeenAt)}
                      </td>
                      <td className="px-4 py-3 text-right sm:px-5">
                        {listing.status === 'bought' ? (
                          <span className="text-xs text-sky-300">En compras</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openBuy(listing)}
                            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
                          >
                            Comprar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Gráficos */}
        <section className="grid gap-4 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5 lg:col-span-2">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-100">Mediana por modelo</h2>
              <span className="text-[11px] text-slate-500">clic para ver histórico</span>
            </div>
            <ModelBars models={data.models} selected={selection} onSelect={setSelection} />
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5 lg:col-span-3">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-100">Histórico de precios</h2>
              <span className="text-[11px] text-slate-500">media diaria de anuncios del modelo</span>
            </div>
            <PriceChart history={history} loading={historyLoading} />
          </div>
        </section>

        {/* Compras y P&L */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/50">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-4 sm:px-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Compras y P&L</h2>
              <p className="text-xs text-slate-500">
                Registra lo que compras y a cuánto lo vendes. Comisión de reventa aplicada: {Math.round(data.config.resaleFeePct * 100)}%.
              </p>
            </div>
            <div className="flex flex-wrap gap-4 text-xs">
              <div>
                <div className="text-slate-500">Invertido abierto</div>
                <div className="font-semibold tabular-nums text-slate-200">{formatMoney(investedOpen, kpiCurrency)}</div>
              </div>
              <div>
                <div className="text-slate-500">Ganancia esperada</div>
                <div className="font-semibold tabular-nums text-emerald-300">{formatMoney(expectedOpen, kpiCurrency)}</div>
              </div>
              <div>
                <div className="text-slate-500">P&L realizado</div>
                <div
                  className={`font-semibold tabular-nums ${
                    summary.realizedPnl > 0 ? 'text-emerald-300' : summary.realizedPnl < 0 ? 'text-rose-300' : 'text-slate-200'
                  }`}
                >
                  {formatMoney(summary.realizedPnl, kpiCurrency)}
                </div>
              </div>
            </div>
          </div>

          {data.purchases.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              Aún no has registrado compras. Pulsa <span className="text-slate-300">Comprar</span> en una ganga para
              medir tu acierto real.
            </div>
          ) : (
            <div className="thin-scroll overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-2.5 font-medium sm:px-5">Producto</th>
                    <th className="px-4 py-2.5 text-right font-medium sm:px-5">Costo total</th>
                    <th className="px-4 py-2.5 text-right font-medium sm:px-5">Mediana esperada</th>
                    <th className="px-4 py-2.5 font-medium sm:px-5">Estado</th>
                    <th className="px-4 py-2.5 text-right font-medium sm:px-5">Ganancia</th>
                    <th className="px-4 py-2.5 text-right font-medium sm:px-5">ROI</th>
                    <th className="px-4 py-2.5 text-right font-medium sm:px-5">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {data.purchases.map((purchase) => {
                    const cost = purchase.buyPrice + purchase.extraCosts;
                    const busy = purchaseBusy === purchase.id;
                    return (
                      <tr key={purchase.id} className="border-b border-slate-800/60 align-top last:border-0">
                        <td className="max-w-[300px] px-4 py-3 sm:px-5">
                          {purchase.url ? (
                            <a
                              href={purchase.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium text-slate-100 hover:text-emerald-300"
                            >
                              {purchase.title}
                            </a>
                          ) : (
                            <span className="font-medium text-slate-100">{purchase.title}</span>
                          )}
                          <div className="mt-1 text-[11px] text-slate-500">
                            {SOURCE_LABELS[purchase.source] ?? purchase.source} · {purchase.modelKey} ·{' '}
                            {formatDateTime(purchase.boughtAt)}
                          </div>
                          {purchase.notes && (
                            <div className="mt-1 text-[11px] text-slate-400">{purchase.notes}</div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-200 sm:px-5">
                          {formatMoney(cost, purchase.currency)}
                          <div className="text-[11px] text-slate-500">
                            compra {formatMoney(purchase.buyPrice, purchase.currency)}
                            {purchase.extraCosts > 0 && ` + extra ${formatMoney(purchase.extraCosts, purchase.currency)}`}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-300 sm:px-5">
                          {formatMoney(purchase.expectedMedian, purchase.currency)}
                        </td>
                        <td className="px-4 py-3 sm:px-5">
                          <StatusBadge status={purchase.status} />
                          {purchase.status === 'sold' && purchase.salePrice !== null && (
                            <div className="mt-1 text-[11px] text-slate-500">
                              vendido en {formatMoney(purchase.salePrice, purchase.currency)}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums sm:px-5">
                          {purchase.status === 'sold' ? (
                            <span
                              className={
                                (purchase.netProfit ?? 0) > 0
                                  ? 'font-semibold text-emerald-300'
                                  : (purchase.netProfit ?? 0) < 0
                                    ? 'font-semibold text-rose-300'
                                    : 'text-slate-300'
                              }
                            >
                              {formatMoney(purchase.netProfit, purchase.currency)}
                            </span>
                          ) : purchase.status === 'open' ? (
                            <span className="text-slate-300">
                              {formatMoney(purchase.expectedProfit, purchase.currency)}
                              <div className="text-[11px] text-slate-500">esperado</div>
                            </span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-300 sm:px-5">
                          {purchase.roiPct !== null ? `${purchase.roiPct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-4 py-3 text-right sm:px-5">
                          {purchase.status === 'open' && sellingId !== purchase.id && (
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setSellingId(purchase.id);
                                  setSaleInput(
                                    purchase.expectedMedian !== null ? String(Math.round(purchase.expectedMedian)) : '',
                                  );
                                }}
                                className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
                              >
                                Marcar vendida
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void patchPurchase(purchase.id, { status: 'cancelled' })}
                                className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-400 transition hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-50"
                              >
                                Cancelar
                              </button>
                            </div>
                          )}
                          {purchase.status === 'open' && sellingId === purchase.id && (
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={saleInput}
                                onChange={(event) => setSaleInput(event.target.value)}
                                placeholder="Precio venta"
                                className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-right text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void confirmSale(purchase)}
                                className="rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-semibold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-50"
                              >
                                {busy ? '…' : 'Confirmar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSellingId(null)}
                                className="text-xs text-slate-400 underline"
                              >
                                Cerrar
                              </button>
                            </div>
                          )}
                          {purchase.status === 'sold' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void patchPurchase(purchase.id, { status: 'open' })}
                              className="text-xs text-slate-400 underline hover:text-slate-200 disabled:opacity-50"
                            >
                              Reabrir
                            </button>
                          )}
                          {purchase.status === 'cancelled' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void patchPurchase(purchase.id, { status: 'open' })}
                              className="text-xs text-slate-400 underline hover:text-slate-200 disabled:opacity-50"
                            >
                              Reabrir
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="pb-4 pt-2 text-center text-[11px] text-slate-600">
          Misprice Hunter · scraping de datos públicos con límite por dominio · revisa GRAY.md antes de monetizar
        </footer>
      </main>

      {/* Modal de registro de compra */}
      {buyTarget && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Registrar compra"
          onClick={(event) => {
            if (event.target === event.currentTarget && !buyBusy) setBuyTarget(null);
          }}
        >
          <form
            onSubmit={(event) => void submitBuy(event)}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl"
          >
            <h2 className="text-base font-semibold text-slate-50">Registrar compra</h2>
            <p className="mt-1 text-sm text-slate-300">{buyTarget.title}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
              <span>Precio detectado: {formatMoney(buyTarget.price, buyTarget.currency)}</span>
              <span>Mediana: {formatMoney(buyTarget.median, buyTarget.currency)}</span>
              <span className="text-emerald-300">
                Margen estimado: {formatMoney(buyTarget.estimatedMargin, buyTarget.currency)}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="buyPrice" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                  Precio de compra ({buyTarget.currency})
                </label>
                <input
                  id="buyPrice"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={buyForm.buyPrice}
                  onChange={(event) => setBuyForm((form) => ({ ...form, buyPrice: event.target.value }))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="extraCosts" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                  Costos extra (envío, etc.)
                </label>
                <input
                  id="extraCosts"
                  type="number"
                  min="0"
                  step="0.01"
                  value={buyForm.extraCosts}
                  onChange={(event) => setBuyForm((form) => ({ ...form, extraCosts: event.target.value }))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-3">
              <label htmlFor="notes" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Notas (opcional)
              </label>
              <textarea
                id="notes"
                rows={2}
                value={buyForm.notes}
                onChange={(event) => setBuyForm((form) => ({ ...form, notes: event.target.value }))}
                placeholder="Estado, vendedor, acuerdos de envío…"
                className="w-full resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={buyBusy}
                onClick={() => setBuyTarget(null)}
                className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={buyBusy}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-60"
              >
                {buyBusy ? 'Guardando…' : 'Registrar compra'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Aviso inferior */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-30 max-w-md rounded-xl border border-emerald-500/40 bg-slate-900/95 px-4 py-3 text-sm text-slate-100 shadow-xl">
          <div className="flex items-start gap-3">
            <span className="flex-1">{toast}</span>
            <button type="button" onClick={() => setToast(null)} className="text-xs text-slate-400 underline">
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  hint,
  accent,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  accent?: 'emerald';
  tone?: 'positive' | 'negative';
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-4 py-3.5">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div
        className={`mt-1 text-2xl font-semibold tabular-nums tracking-tight ${
          accent === 'emerald'
            ? 'text-emerald-300'
            : tone === 'positive'
              ? 'text-emerald-300'
              : tone === 'negative'
                ? 'text-rose-300'
                : 'text-slate-50'
        }`}
      >
        {value}
      </div>
      <div className="mt-0.5 text-[11px] text-slate-500">{hint}</div>
    </div>
  );
}

function SortableTh({
  label,
  sortKey,
  sort,
  onSort,
  align = 'left',
}: {
  label: string;
  sortKey: SortKey;
  sort: SortState;
  onSort: (key: SortKey) => void;
  align?: 'left' | 'right';
}) {
  const active = sort.key === sortKey;
  return (
    <th className={`px-4 py-2.5 font-medium sm:px-5 ${align === 'right' ? 'text-right' : 'text-left'}`}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 uppercase tracking-wide transition hover:text-slate-200 ${
          active ? 'text-emerald-300' : ''
        }`}
      >
        {label}
        <span className="text-[9px]">{active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
      </button>
    </th>
  );
}

function SellerReputation({ reputation, reviews }: { reputation: number | null; reviews: number | null }) {
  if (reputation === null) {
    return <span className="text-xs text-slate-600">sin dato</span>;
  }
  const good = reputation >= 70;
  const width = Math.max(4, Math.min(100, reputation));
  return (
    <div className="min-w-[84px]">
      <div className="flex items-baseline gap-1.5">
        <span className={`text-xs font-semibold tabular-nums ${good ? 'text-emerald-300' : 'text-amber-300'}`}>
          {Math.round(reputation)}
        </span>
        <span className="text-[10px] text-slate-500">/100</span>
        {reviews !== null && reviews > 0 && <span className="text-[10px] text-slate-500">· {reviews} reseñas</span>}
      </div>
      <div className="mt-1 h-1 w-20 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full ${good ? 'bg-emerald-500/70' : 'bg-amber-500/70'}`}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: Purchase['status'] }) {
  const styles: Record<Purchase['status'], string> = {
    open: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    sold: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    cancelled: 'bg-slate-700/40 text-slate-400 border-slate-700',
  };
  const labels: Record<Purchase['status'], string> = {
    open: 'Abierta',
    sold: 'Vendida',
    cancelled: 'Cancelada',
  };
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${styles[status]}`}>
      {labels[status]}
    </span>
  );
}

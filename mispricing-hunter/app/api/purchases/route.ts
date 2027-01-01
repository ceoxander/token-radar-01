import { requirePanelAccess } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { getStore } from '@/lib/store';

export const dynamic = 'force-dynamic';

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function POST(request: NextRequest) {
  const access = await requirePanelAccess();
  if (!access.ok) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ error: 'Cuerpo JSON inválido' }, { status: 400 });
    }

    const store = getStore();
    await store.ensureReady();

    const listingId = typeof body.listingId === 'string' && body.listingId ? body.listingId : null;
    const buyPrice = toNumber(body.buyPrice);
    const extraCosts = toNumber(body.extraCosts ?? 0) ?? 0;
    const notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null;

    if (buyPrice === null || buyPrice <= 0) {
      return NextResponse.json({ error: 'buyPrice debe ser un número mayor que 0' }, { status: 400 });
    }
    if (extraCosts < 0) {
      return NextResponse.json({ error: 'extraCosts no puede ser negativo' }, { status: 400 });
    }

    let title = typeof body.title === 'string' ? body.title.trim() : '';
    let modelKey = typeof body.modelKey === 'string' ? body.modelKey.trim() : '';
    let source = typeof body.source === 'string' ? body.source.trim() : 'manual';
    let url = typeof body.url === 'string' && body.url ? body.url : null;
    let currency = typeof body.currency === 'string' && body.currency ? body.currency : 'USD';
    let expectedMedian = toNumber(body.expectedMedian);

    // Si la compra viene de un anuncio, se completan los datos con el anuncio guardado.
    if (listingId) {
      const listing = await store.getListing(listingId);
      if (!listing) {
        return NextResponse.json({ error: 'El anuncio indicado no existe' }, { status: 404 });
      }
      title = listing.title;
      modelKey = listing.modelKey;
      source = listing.source;
      url = listing.url;
      currency = listing.currency;
      expectedMedian = listing.median ?? expectedMedian;
    }

    if (!title || !modelKey) {
      return NextResponse.json({ error: 'Faltan title y modelKey' }, { status: 400 });
    }

    const created = await store.createPurchase({
      id: '',
      listingId,
      title,
      modelKey,
      source,
      url,
      buyPrice,
      extraCosts,
      currency,
      expectedMedian,
      status: 'open',
      salePrice: null,
      soldAt: null,
      boughtAt: new Date().toISOString(),
      notes,
      netProfit: null,
      roiPct: null,
      expectedProfit: null,
    });

    if (listingId) {
      await store.setListingStatus(listingId, 'bought');
    }

    return NextResponse.json({ purchase: created }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    return NextResponse.json({ error: `No se pudo registrar la compra: ${message}` }, { status: 500 });
  }
}

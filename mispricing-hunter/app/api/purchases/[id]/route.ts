import { requirePanelAccess } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { getStore } from '@/lib/store';
import type { PurchaseStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const VALID_STATUS: PurchaseStatus[] = ['open', 'sold', 'cancelled'];

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const access = await requirePanelAccess();
  if (!access.ok) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ error: 'Cuerpo JSON inválido' }, { status: 400 });
    }

    const store = getStore();
    await store.ensureReady();
    const current = await store.getPurchase(id);
    if (!current) {
      return NextResponse.json({ error: 'Compra no encontrada' }, { status: 404 });
    }

    const patch: Record<string, unknown> = {};
    let nextStatus: PurchaseStatus = current.status;

    if (body.status !== undefined) {
      if (!VALID_STATUS.includes(body.status as PurchaseStatus)) {
        return NextResponse.json({ error: 'status inválido (open | sold | cancelled)' }, { status: 400 });
      }
      nextStatus = body.status as PurchaseStatus;
      patch.status = nextStatus;
    }

    if (body.extraCosts !== undefined) {
      const extraCosts = toNumber(body.extraCosts);
      if (extraCosts === null || extraCosts < 0) {
        return NextResponse.json({ error: 'extraCosts debe ser un número mayor o igual a 0' }, { status: 400 });
      }
      patch.extraCosts = extraCosts;
    }

    if (body.notes !== undefined) {
      patch.notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null;
    }

    if (body.expectedMedian !== undefined) {
      const expectedMedian = toNumber(body.expectedMedian);
      if (body.expectedMedian !== null && expectedMedian === null) {
        return NextResponse.json({ error: 'expectedMedian debe ser un número o null' }, { status: 400 });
      }
      patch.expectedMedian = expectedMedian;
    }

    if (nextStatus === 'sold') {
      const salePrice = toNumber(body.salePrice ?? current.salePrice);
      if (salePrice === null || salePrice < 0) {
        return NextResponse.json({ error: 'Para marcar como vendida indica salePrice (>= 0)' }, { status: 400 });
      }
      patch.salePrice = salePrice;
      patch.soldAt = new Date().toISOString();
    } else if (nextStatus === 'open') {
      patch.salePrice = null;
      patch.soldAt = null;
    } else if (nextStatus === 'cancelled') {
      patch.salePrice = null;
      patch.soldAt = null;
    }

    const updated = await store.updatePurchase(id, patch);
    if (!updated) {
      return NextResponse.json({ error: 'Compra no encontrada' }, { status: 404 });
    }

    // Al cancelar una compra, el anuncio vuelve a estar activo.
    if (nextStatus === 'cancelled' && current.status !== 'cancelled' && current.listingId) {
      await store.setListingStatus(current.listingId, 'active');
    }

    return NextResponse.json({ purchase: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    return NextResponse.json({ error: `No se pudo actualizar la compra: ${message}` }, { status: 500 });
  }
}

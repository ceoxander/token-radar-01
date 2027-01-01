// Cálculo de P&L para las compras registradas.

import { getConfig } from './config';
import type { Purchase } from './types';

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Añade campos derivados (ganancia realizada, ROI y ganancia esperada). */
export function withPnl(purchase: Purchase, feePct: number = getConfig().resaleFeePct): Purchase {
  const cost = purchase.buyPrice + purchase.extraCosts;
  const netSale = (price: number) => price * (1 - feePct);
  const sold = purchase.status === 'sold' && purchase.salePrice !== null;
  const netProfit = sold && purchase.salePrice !== null ? round2(netSale(purchase.salePrice) - cost) : null;
  const roiPct = netProfit !== null && cost > 0 ? round2((netProfit / cost) * 100) : null;
  const expectedProfit =
    purchase.status === 'open' && purchase.expectedMedian !== null
      ? round2(netSale(purchase.expectedMedian) - cost)
      : null;

  return { ...purchase, netProfit, roiPct, expectedProfit };
}

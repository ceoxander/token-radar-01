// Límite de peticiones por dominio: 1 petición cada N milisegundos.
// Usa una cola por host guardada en globalThis para sobrevivir a recargas en desarrollo.

import { getConfig } from './config';

interface RateState {
  last: Map<string, number>;
  chains: Map<string, Promise<void>>;
}

function state(): RateState {
  const g = globalThis as { __mhRateState?: RateState };
  if (!g.__mhRateState) {
    g.__mhRateState = { last: new Map(), chains: new Map() };
  }
  return g.__mhRateState;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Espera lo necesario para que la siguiente petición al host respete el intervalo.
 * Las llamadas concurrentes al mismo host se encadenan en orden.
 */
export async function waitForDomain(host: string): Promise<void> {
  const cfg = getConfig();
  const interval = Math.max(0, cfg.domainRateLimitMs);
  if (interval === 0) return;

  const s = state();
  const previous = s.chains.get(host) ?? Promise.resolve();

  const current = previous
    .catch(() => undefined)
    .then(async () => {
      const last = s.last.get(host) ?? 0;
      const wait = last + interval - Date.now();
      if (wait > 0) await sleep(wait);
      s.last.set(host, Date.now());
    });

  s.chains.set(host, current);
  await current;
}

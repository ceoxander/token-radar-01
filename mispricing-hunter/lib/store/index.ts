// Selector del almacén: Supabase si hay credenciales, memoria (demo) si no.

import { getConfig } from '../config';
import type { Store } from '../types';
import { MemoryStore } from './memory';
import { SupabaseStore } from './supabase';

interface StoreGlobal {
  __mhStore?: Store;
  __mhStoreKey?: string;
}

export function getStore(): Store {
  const cfg = getConfig();
  const key =
    cfg.mode === 'supabase'
      ? `supabase:${cfg.supabaseUrl}:${cfg.supabaseServiceRoleKey.slice(-6)}`
      : 'demo';
  const g = globalThis as unknown as StoreGlobal;
  if (g.__mhStore && g.__mhStoreKey === key) return g.__mhStore;

  const store: Store =
    cfg.mode === 'supabase'
      ? new SupabaseStore(cfg.supabaseUrl, cfg.supabaseServiceRoleKey)
      : new MemoryStore();
  g.__mhStore = store;
  g.__mhStoreKey = key;
  return store;
}

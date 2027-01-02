// Categorías (verticales) definidas por YAML: modelo/palabras clave, rango de precio, zonas y umbral z.
// Añadir una categoría nueva no requiere tocar código: basta editar config/categories.yaml.

import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';

export interface ModelMinPrice {
  keyword: string;
  floor: number;
}

export interface CategoryConfig {
  id: string;
  name: string;
  keywords: string[];
  models: string[];
  priceMin: number;
  priceMax: number;
  zones: string[];
  zThreshold: number | null;
  enabled: boolean;
  // Piso de precio por palabra clave (ej. ipad: 60). Por debajo se trata como accesorio o pieza.
  minPrices: ModelMinPrice[];
}

export interface CategoryInput {
  title: string;
  modelKey: string;
  price: number;
  zone: string;
}

function defaultCategoriesFile(): string {
  return (process.env.CATEGORIES_FILE ?? '').trim() || path.join(process.cwd(), 'config', 'categories.yaml');
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => text(item)).filter(Boolean);
}

function finiteNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Parsea el YAML de categorías. Ignora entradas sin `id`. */
export function parseCategories(yamlText: string): CategoryConfig[] {
  const parsed = parseYaml(yamlText) as unknown;
  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { categories?: unknown }).categories)
      ? ((parsed as { categories: unknown[] }).categories)
      : [];

  const seen = new Set<string>();
  const result: CategoryConfig[] = [];
  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const id = text(item.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const priceRange =
      item.price_range && typeof item.price_range === 'object'
        ? (item.price_range as Record<string, unknown>)
        : {};
    const zRaw = item.z_threshold;
    const zParsed = zRaw === null || zRaw === undefined || zRaw === '' ? null : finiteNumber(zRaw, Number.NaN);
    const zones = stringList(item.zones).map((zone) => zone.toUpperCase());
    const minPricesRaw =
      item.min_prices && typeof item.min_prices === 'object'
        ? (item.min_prices as Record<string, unknown>)
        : {};
    const minPrices: ModelMinPrice[] = Object.entries(minPricesRaw)
      .map(([keyword, value]) => ({ keyword: normalizeText(keyword), floor: finiteNumber(value, Number.NaN) }))
      .filter((entry) => entry.keyword !== '' && Number.isFinite(entry.floor) && entry.floor > 0);
    result.push({
      id,
      name: text(item.name) || id,
      keywords: stringList(item.keywords),
      models: stringList(item.models),
      priceMin: finiteNumber(priceRange.min, 0),
      priceMax: finiteNumber(priceRange.max, Number.POSITIVE_INFINITY),
      zones,
      zThreshold: zParsed !== null && Number.isFinite(zParsed) ? zParsed : null,
      enabled: item.enabled !== false,
      minPrices,
    });
  }
  return result;
}

/** Carga las categorías del YAML activo (`CATEGORIES_FILE` o `config/categories.yaml`). */
export function loadCategories(filePath?: string): CategoryConfig[] {
  const target = filePath?.trim() || defaultCategoriesFile();
  try {
    return parseCategories(fs.readFileSync(target, 'utf8'));
  } catch {
    return [];
  }
}

/** Resuelve la categoría de un anuncio por palabra clave/modelo, rango de precio y zona. */
export function resolveCategory(input: CategoryInput, categories?: CategoryConfig[]): CategoryConfig | null {
  const list = categories ?? loadCategories();
  const zone = (input.zone || 'GLOBAL').toUpperCase();
  const haystack = normalizeText(`${input.title} ${input.modelKey}`);
  let best: { category: CategoryConfig; score: number } | null = null;

  for (const category of list) {
    if (!category.enabled) continue;
    if (input.price < category.priceMin || input.price > category.priceMax) continue;
    // zones vacío = todas las zonas; 'GLOBAL' es una zona válida para anuncios sin ubicación.
    if (category.zones.length > 0 && !category.zones.includes(zone)) continue;
    const tokens = [...category.keywords, ...category.models].map(normalizeText).filter(Boolean);
    let score = 0;
    if (tokens.length === 0) {
      score = 1; // categoría comodín sin palabras clave: solo exige rango y zona
    } else {
      for (const token of tokens) {
        if (haystack.includes(token)) score += 1;
      }
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { category, score };
    }
  }
  return best?.category ?? null;
}

/**
 * Piso de precio razonable para el título según `min_prices` del YAML.
 * Devuelve la coincidencia con el piso más alto, o null si el título no tiene piso.
 */
export function modelPriceFloor(input: string, categories?: CategoryConfig[]): ModelMinPrice | null {
  const haystack = normalizeText(input)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!haystack) return null;
  let best: ModelMinPrice | null = null;
  for (const category of categories ?? loadCategories()) {
    if (!category.enabled) continue;
    for (const entry of category.minPrices) {
      if (haystack.includes(entry.keyword) && (!best || entry.floor > best.floor)) {
        best = entry;
      }
    }
  }
  return best;
}

/** Umbral z específico de una categoría, o null si usa el global. */
export function zThresholdForCategory(categoryId: string | null | undefined): number | null {
  if (!categoryId) return null;
  const category = loadCategories().find((item) => item.id === categoryId);
  return category && category.enabled ? category.zThreshold : null;
}

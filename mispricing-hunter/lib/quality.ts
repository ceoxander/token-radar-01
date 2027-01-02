// Filtro de calidad: descarta accesorios, "para partes", lotes y envío no incluido.
// Evita falsos positivos que inflarían el margen estimado.

import { modelPriceFloor } from './categories';

export interface QualityResult {
  allowed: boolean;
  reason?: string;
}

const ACCESSORY_FIRST_WORDS = [
  'funda', 'estuche', 'carcasa', 'case', 'protector', 'mica', 'cable', 'correa',
  'soporte', 'adaptador', 'repuesto', 'cargador', 'charger', 'cover', 'battery', 'bateria',
];

const PARTS_PATTERNS = [
  /\bpara partes?\b/, /\bpara repuestos?\b/, /\bpara piezas?\b/, /\bfor parts\b/,
  /\bno funciona\b/, /\bno enciende\b/, /\bpantalla rota\b/, /\bpantalla estrellada\b/,
  /\bbroken\b/, /\bas is\b/,
];

const LOT_PATTERNS = [
  /^lote\b/, /\blote de\b/, /\bpor lote\b/, /\blote completo\b/, /\bpack de \d+\b/,
  /\bal por mayor\b/, /\bwholesale\b/, /\bjob lot\b/,
];

const SHIPPING_PATTERNS = [
  /\benvio no incluido\b/, /\benvio aparte\b/, /\bgastos de envio a parte\b/,
  /\bprecio sin envio\b/, /\bno incluye envio\b/, /\bshipping not included\b/,
  /\bplus shipping\b/, /\benvio por cuenta\b/,
];

const ACCESSORY_PHRASES = [
  /\bprotector de pantalla\b/, /\bscreen protector\b/, /\bcaja vacia\b/,
  /\bsolo funda\b/, /\bsolo cargador\b/, /\bcase only\b/, /\bempty box\b/,
];

function stripAccents(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Devuelve si un título es apto para el detector y el motivo cuando se descarta. */
export function checkQuality(title: string, price?: number | null): QualityResult {
  const normalized = stripAccents(title.toLowerCase())
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return { allowed: false, reason: 'título vacío' };

  for (const pattern of LOT_PATTERNS) {
    if (pattern.test(normalized)) return { allowed: false, reason: 'lote' };
  }
  for (const pattern of PARTS_PATTERNS) {
    if (pattern.test(normalized)) return { allowed: false, reason: 'para partes' };
  }
  for (const pattern of SHIPPING_PATTERNS) {
    if (pattern.test(normalized)) return { allowed: false, reason: 'envío no incluido' };
  }
  for (const pattern of ACCESSORY_PHRASES) {
    if (pattern.test(normalized)) return { allowed: false, reason: 'accesorio' };
  }

  // Accesorio cuando la palabra aparece al inicio del título ("Funda iPhone 13…").
  // "iPhone 13 128GB con funda" sí se permite porque el producto principal va primero.
  const firstTwoWords = normalized.split(' ').slice(0, 2).join(' ');
  for (const word of ACCESSORY_FIRST_WORDS) {
    if (new RegExp(`(^|\\s)${word}(\\s|$)`).test(firstTwoWords)) {
      return { allowed: false, reason: 'accesorio' };
    }
  }

  // Piso de precio por modelo (config/categories.yaml): un "iPad Air" a 15 € suele
  // ser una funda o una pieza, no el producto. Solo se aplica si se conoce el precio.
  if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
    const floor = modelPriceFloor(normalized);
    if (floor && price < floor.floor) {
      return { allowed: false, reason: `precio bajo para ${floor.keyword} (posible accesorio)` };
    }
  }

  return { allowed: true };
}

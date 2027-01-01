// Limpieza y normalización de anuncios: precios, títulos, modelo y categoría.

/**
 * Convierte un texto de precio en número.
 * Acepta formatos como "$1.299,00", "1,299.00 USD", "299 €" o "1 299 €".
 */
export function parsePrice(input: string | null | undefined): number | null {
  if (!input) return null;
  let text = String(input).replace(/\u00a0/g, ' ').trim();
  if (!text) return null;

  // Quita texto de moneda y palabras sueltas.
  text = text.replace(/[^\d.,\s-]/g, ' ').trim();

  // Deja solo el primer bloque numérico con separadores.
  const match = text.match(/-?\d[\d.,\s]*\d|-?\d/);
  if (!match) return null;
  let raw = match[0].replace(/\s+/g, '');
  if (!raw) return null;

  const lastComma = raw.lastIndexOf(',');
  const lastDot = raw.lastIndexOf('.');
  const hasComma = lastComma >= 0;
  const hasDot = lastDot >= 0;

  if (hasComma && hasDot) {
    // El separador decimal es el que aparece más a la derecha.
    if (lastComma > lastDot) {
      raw = raw.replace(/\./g, '').replace(',', '.');
    } else {
      raw = raw.replace(/,/g, '');
    }
  } else if (hasComma) {
    // "1,299" con 3 decimales es separador de miles; "299,50" es decimal.
    const parts = raw.split(',');
    if (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3) {
      raw = parts.join('');
    } else {
      raw = raw.replace(/,/g, '.');
    }
  } else if (hasDot) {
    const parts = raw.split('.');
    if (parts.length > 2) {
      raw = parts.join('');
    } else if (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3) {
      // "1.299" en formato europeo es 1299; "299.00" es decimal.
      // Si el precio base es pequeño (<= 3 dígitos) asumimos miles europeos.
      raw = parts.join('');
    }
  }

  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100;
}

/** Detecta la moneda a partir de un símbolo o código visible. */
export function detectCurrency(text: string | null | undefined, fallback = 'USD'): string {
  if (!text) return fallback;
  const t = text.toUpperCase();
  if (/US\$|USD|US\$S|U\$S/.test(t)) return 'USD';
  if (/MXN|MX\$|MEX\$/.test(t)) return 'MXN';
  if (/ARS|AR\$/.test(t)) return 'ARS';
  if (/COP|COL\$/.test(t)) return 'COP';
  if (/CLP|CL\$/.test(t)) return 'CLP';
  if (/PEN|S\/\.?/.test(t)) return 'PEN';
  if (/BRL|R\$/.test(t)) return 'BRL';
  if (/UYU|\$U/.test(t)) return 'UYU';
  if (/GBP|£/.test(t)) return 'GBP';
  if (/EUR|€/.test(t)) return 'EUR';
  if (/\$/.test(t)) return fallback === 'USD' ? 'USD' : fallback;
  return fallback;
}

/** Formatea un precio con su moneda para el panel. */
export function formatMoney(value: number | null | undefined, currency = 'USD'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  try {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${value.toFixed(0)} ${currency}`;
  }
}

// Frases de marketing que no identifican el modelo.
const NOISE_PHRASES = [
  'como nuevo', 'como nueva', 'excelente estado', 'estado impecable', 'impecable',
  'poco uso', 'buen estado', 'buena estado', 'seminuevo', 'semi nuevo', 'casi nuevo',
  'reacondicionado', 'reacondicionada', 'usado', 'usada', 'nuevo', 'nueva', 'sellado',
  'envio gratis', 'envío gratis', 'envio', 'envío', 'gratis', 'entrega inmediata',
  'entrega personal', 'pago contra entrega', 'contra entrega', 'mensajeria', 'mensajería',
  'factura', 'factura original', 'garantia', 'garantía', 'con caja', 'sin caja',
  'caja original', 'completo', 'completa', 'incluye', 'accesorios', 'cargador',
  'original', 'originales', 'liberado', 'liberada', 'desbloqueado', 'desbloqueada',
  'libre', 'se vende', 'vendo', 'urge', 'urgente', 'remato', 'remate', 'oferta',
  'promocion', 'promoción', 'liquidacion', 'liquidación', 'barato', 'barata',
  'bateria', 'batería', 'batería al', 'regalo', 'ideal', 'perfecto', 'funciona perfecto',
  'pantalla', 'sin detalle', 'sin detalles', 'detalle', 'detalles', 'estuche', 'funda',
  'color', 'azul', 'negro', 'negra', 'blanco', 'blanca', 'rojo', 'roja', 'verde',
  'gris', 'plata', 'dorado', 'dorada', 'titanio', 'titanium', 'celular', 'telefono',
  'teléfono', 'laptop', 'computadora', 'consola', 'videojuego', 'tarjeta de video',
];

// Alias de marca que se eliminan para unificar el modelo.
const BRAND_ALIASES: Array<[RegExp, string]> = [
  [/^apple\s+iphone\b/, 'iphone'],
  [/^iphone\s+de\s+apple\b/, 'iphone'],
  [/^samsung\s+galaxy\b/, 'galaxy'],
  [/^galaxy\s+samsung\b/, 'galaxy'],
  [/^sony\s+playstation\b/, 'playstation'],
  [/^playstation\s+sony\b/, 'playstation'],
  [/^microsoft\s+xbox\b/, 'xbox'],
  [/^nintendo\s+switch\b/, 'switch'],
  [/^nvidia\s+(geforce\s+)?rtx\b/, 'rtx'],
  [/^nvidia\s+(geforce\s+)?gtx\b/, 'gtx'],
  [/^amd\s+radeon\b/, 'radeon'],
  [/^valve\s+steam\s+deck\b/, 'steam deck'],
  [/^apple\s+(macbook)\b/, '$1'],
  [/^apple\s+(ipad)\b/, '$1'],
  [/^apple\s+(airpods)\b/, '$1'],
  [/^apple\s+watch\b/, 'watch'],
];

function stripAccents(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Limpia un título: minúsculas, sin acentos, sin frases de marketing. */
export function cleanTitle(title: string): string {
  let text = stripAccents(title.toLowerCase());
  text = text.replace(/[^a-z0-9+\s/]/g, ' ');

  for (const phrase of NOISE_PHRASES) {
    const cleanPhrase = stripAccents(phrase.toLowerCase());
    const escaped = cleanPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, 'g'), ' ');
  }

  text = text.replace(/\s+/g, ' ').trim();
  for (const [pattern, replacement] of BRAND_ALIASES) {
    text = text.replace(pattern, replacement);
  }
  // Quita marcas sueltas para unificar "PlayStation 5 Sony" con "Sony PlayStation 5".
  text = text.replace(/\b(sony|nintendo|microsoft|samsung|nvidia|valve|apple|amd)\b/g, ' ');
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Extrae la clave del modelo: primeras 5 palabras significativas del título limpio.
 * Ejemplos: "iPhone 13 128GB como nuevo" -> "iphone 13 128 gb";
 * "MacBook Air M1 256 GB" -> "macbook air m1 256 gb".
 */
export function buildModelKey(title: string): string {
  const cleaned = cleanTitle(title);
  // Separa número y unidad: "128gb" -> "128 gb", "m1" se queda igual.
  const expanded = cleaned.replace(/(\d+)([a-z]{2,})/g, '$1 $2');
  const tokens = expanded
    .split(/\s+/)
    .map((token) => token.replace(/^\/+|\/+$/g, ''))
    .filter((token) => token.length > 0)
    .filter((token) => !['por', 'para', 'con', 'sin', 'de', 'la', 'el', 'y', 'en', 'a', 'the', 'and'].includes(token));

  const picked: string[] = [];
  for (const token of tokens) {
    // Descarta palabras sueltas de una letra que no sean números.
    if (token.length < 2 && !/^\d+$/.test(token)) continue;
    picked.push(token);
    if (picked.length >= 5) break;
  }
  return picked.join(' ') || 'sin modelo';
}

/** Infiere una categoría amplia a partir del título. */
export function inferCategory(title: string): string {
  const t = stripAccents(title.toLowerCase());
  if (/\b(iphone|galaxy|xiaomi|redmi|pixel|huawei|motorola|celular|smartphone|telefono)\b/.test(t)) return 'smartphone';
  if (/\b(macbook|laptop|notebook|thinkpad|chromebook|portatil|ultrabook)\b/.test(t)) return 'laptop';
  if (/\b(playstation|ps5|ps4|xbox|nintendo|switch|consola)\b/.test(t)) return 'consola';
  if (/\b(rtx|gtx|radeon|geforce|gpu|tarjeta de video)\b/.test(t)) return 'gpu';
  if (/\b(airpods|audifonos|auriculares|headphones|bocina|bose|jbl)\b/.test(t)) return 'audio';
  if (/\b(ipad|tablet|galaxy tab)\b/.test(t)) return 'tablet';
  if (/\b(apple watch|smartwatch|reloj)\b/.test(t)) return 'wearable';
  if (/\b(steam deck|handheld|rog ally)\b/.test(t)) return 'portatil';
  return 'otros';
}

/** Etiquetas legibles de las categorías. */
export function categoryLabel(category: string): string {
  const labels: Record<string, string> = {
    smartphone: 'Smartphone',
    laptop: 'Laptop',
    consola: 'Consola',
    gpu: 'GPU',
    audio: 'Audio',
    tablet: 'Tablet',
    wearable: 'Wearable',
    portatil: 'Portátil',
    otros: 'Otros',
  };
  return labels[category] ?? category;
}

/** Normaliza un slug para URLs de búsqueda de MercadoLibre. */
export function slugifyQuery(query: string): string {
  return stripAccents(query.toLowerCase())
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-');
}

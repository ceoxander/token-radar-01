// Normalización de zona geográfica: código de país de 2 letras o GLOBAL.
// La mediana y el MAD se calculan por modelo + moneda + zona.

const COUNTRY_CODES = new Set([
  'MX', 'ES', 'US', 'AR', 'CO', 'CL', 'PE', 'UY', 'BR', 'GB', 'DE', 'FR', 'IT', 'CA', 'AU',
]);

const PLACE_PATTERNS: Array<[RegExp, string]> = [
  [/mexico|cdmx|ciudad de mexico|guadalajara|monterrey|puebla|queretaro|tijuana|merida|cancun/, 'MX'],
  [/espana|madrid|barcelona|valencia|sevilla|bilbao|malaga|zaragoza/, 'ES'],
  [/united states|estados unidos|usa|miami|los angeles|new york|nueva york|chicago|houston|seattle|austin/, 'US'],
  [/argentina|buenos aires|cordoba|rosario/, 'AR'],
  [/colombia|bogota|medellin|cali/, 'CO'],
  [/chile|santiago/, 'CL'],
  [/peru|lima/, 'PE'],
  [/uruguay|montevideo/, 'UY'],
  [/brasil|brazil|sao paulo|rio de janeiro/, 'BR'],
  [/united kingdom|reino unido|london|manchester/, 'GB'],
  [/germany|alemania|berlin|munich/, 'DE'],
  [/france|francia|paris|lyon/, 'FR'],
  [/italy|italia|milan|roma/, 'IT'],
  [/canada|toronto|vancouver|montreal/, 'CA'],
  [/australia|sydney|melbourne/, 'AU'],
];

function stripAccents(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Devuelve la zona de un anuncio a partir de su ubicación.
 * Ejemplos: "Miami, FL, US" -> "US"; "Madrid, ES" -> "ES"; "Ciudad de México, MX" -> "MX".
 */
export function normalizeZone(location: string | null | undefined, fallback = 'GLOBAL'): string {
  if (!location) return fallback;
  const clean = stripAccents(location.toLowerCase()).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;

  // 1. Código de país explícito como palabra suelta (se revisa de derecha a izquierda).
  const tokens = clean.split(' ').map((token) => token.toUpperCase());
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (COUNTRY_CODES.has(tokens[i])) return tokens[i];
  }

  // 2. Nombre de país o ciudad conocida.
  for (const [pattern, code] of PLACE_PATTERNS) {
    if (pattern.test(clean)) return code;
  }
  return fallback;
}

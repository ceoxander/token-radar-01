// Comprobación opcional de robots.txt (RESPECT_ROBOTS=true).
// Se cachea por host durante una hora. Si no se puede leer robots.txt, se permite la URL.

interface RobotsRule {
  allow: boolean;
  path: string;
}

interface RobotsEntry {
  rules: RobotsRule[];
  expiresAt: number;
}

function cache(): Map<string, RobotsEntry> {
  const g = globalThis as { __mhRobotsCache?: Map<string, RobotsEntry> };
  if (!g.__mhRobotsCache) g.__mhRobotsCache = new Map();
  return g.__mhRobotsCache;
}

const BOT_TOKEN = 'mispricehunter';

function parseRobots(body: string): RobotsRule[] {
  const rules: RobotsRule[] = [];
  let applies = false;
  let inRules = false;

  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === 'user-agent') {
      const agent = value.toLowerCase();
      if (inRules) {
        // Nuevo bloque de user-agent después de reglas.
        applies = false;
        inRules = false;
      }
      if (agent === '*' || BOT_TOKEN.includes(agent) || agent.includes(BOT_TOKEN)) {
        applies = true;
      }
    } else if (field === 'allow' || field === 'disallow') {
      inRules = true;
      if (!applies) continue;
      if (field === 'disallow' && value === '') continue;
      rules.push({ allow: field === 'allow', path: value });
    }
  }
  return rules;
}

async function loadRobots(origin: string): Promise<RobotsRule[] | null> {
  const cacheMap = cache();
  const cached = cacheMap.get(origin);
  if (cached && cached.expiresAt > Date.now()) return cached.rules;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(`${origin}/robots.txt`, {
      headers: { 'User-Agent': 'MispriceHunterBot/1.0 (+contacto en README)' },
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);
    if (!response.ok) {
      cacheMap.set(origin, { rules: [], expiresAt: Date.now() + 60 * 60 * 1000 });
      return [];
    }
    const rules = parseRobots(await response.text());
    cacheMap.set(origin, { rules, expiresAt: Date.now() + 60 * 60 * 1000 });
    return rules;
  } catch {
    // Si robots.txt falla, no bloqueamos la petición.
    cacheMap.set(origin, { rules: [], expiresAt: Date.now() + 10 * 60 * 1000 });
    return null;
  }
}

/** Devuelve true si robots.txt permite visitar la URL (regla de coincidencia más larga). */
export async function isAllowedByRobots(url: string): Promise<boolean> {
  try {
    const parsed = new URL(url);
    const rules = await loadRobots(parsed.origin);
    if (!rules || rules.length === 0) return true;

    const path = `${parsed.pathname}${parsed.search}`;
    let best: RobotsRule | null = null;
    for (const rule of rules) {
      const pattern = rule.path.replace(/\*/g, '');
      const matches = rule.path.includes('*')
        ? new RegExp(`^${rule.path.split('*').map(escapeRegex).join('.*')}`).test(path)
        : path.startsWith(pattern);
      if (!matches) continue;
      if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) {
        best = rule;
      }
    }
    return best ? best.allow : true;
  } catch {
    return true;
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

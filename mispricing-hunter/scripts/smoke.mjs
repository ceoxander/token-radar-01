#!/usr/bin/env node
// Smoke test del despliegue: comprueba /, /api/health y /panel.
// Uso: node scripts/smoke.mjs [URL_BASE]
// La URL también se puede pasar con SMOKE_BASE_URL o APP_URL.
// Sale con código 1 si alguna comprobación falla.

const base = (process.argv[2] || process.env.SMOKE_BASE_URL || process.env.APP_URL || 'http://localhost:3000')
  .trim()
  .replace(/\/+$/, '');

const TIMEOUT_MS = 15_000;
const results = [];

function ok(name, detail) {
  results.push({ name, pass: true, detail });
  console.log(`OK   ${name} — ${detail}`);
}

function fail(name, detail) {
  results.push({ name, pass: false, detail });
  console.error(`FALLA ${name} — ${detail}`);
}

async function request(path, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(`${base}${path}`, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function checkHome() {
  try {
    const res = await request('/', { redirect: 'manual' });
    if (res.status !== 200) {
      fail('GET /', `esperaba 200 y recibí ${res.status}`);
      return;
    }
    const html = await res.text();
    if (!html.includes('<html') || !html.includes('Misprice Hunter')) {
      fail('GET /', 'la respuesta no parece la landing (falta HTML o el nombre del sitio)');
      return;
    }
    ok('GET /', `200, ${html.length} bytes`);
  } catch (error) {
    fail('GET /', error instanceof Error ? error.message : String(error));
  }
}

async function checkHealth() {
  try {
    const res = await request('/api/health', { headers: { accept: 'application/json' } });
    if (res.status !== 200) {
      fail('GET /api/health', `esperaba 200 y recibí ${res.status}`);
      return;
    }
    const body = await res.json().catch(() => null);
    if (!body || body.status !== 'ok' || !body.mode || !body.version) {
      fail('GET /api/health', `respuesta inesperada: ${JSON.stringify(body)}`);
      return;
    }
    ok('GET /api/health', `200, mode=${body.mode}, version=${body.version}`);
  } catch (error) {
    fail('GET /api/health', error instanceof Error ? error.message : String(error));
  }
}

async function checkPanel() {
  try {
    // Sin sesión el panel redirige a /login (307/302). Con sesión responde 200.
    const res = await request('/panel', { redirect: 'manual' });
    const location = res.headers.get('location') ?? '';
    if (res.status === 200) {
      ok('GET /panel', '200 (con sesión o acceso permitido)');
      return;
    }
    if ([301, 302, 303, 307, 308].includes(res.status) && location.includes('/login')) {
      ok('GET /panel', `${res.status} → ${location}`);
      return;
    }
    fail('GET /panel', `esperaba 200 o redirección a /login; recibí ${res.status} ${location}`);
  } catch (error) {
    fail('GET /panel', error instanceof Error ? error.message : String(error));
  }
}

console.log(`Smoke test contra ${base}`);
await checkHome();
await checkHealth();
await checkPanel();

const failed = results.filter((item) => !item.pass);
if (failed.length > 0) {
  console.error(`\n${failed.length} de ${results.length} comprobaciones fallaron.`);
  process.exit(1);
}
console.log(`\nTodas las comprobaciones pasaron (${results.length}/${results.length}).`);

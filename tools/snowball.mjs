// Proceso diario de bola de nieve: radar + premios por cobrar + desk abierto.
// Uso: node tools/snowball.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const creds = JSON.parse(readFileSync(resolve(homedir(), '.makefun', 'credentials'), 'utf8')).keys['https://make.fun'];
const H = { accept: 'application/json', 'x-api-key': creds.key };
const get = async (p) => (await fetch('https://make.fun' + p, { headers: H })).json();

const [me, deskMe, camp] = await Promise.all([
  get('/api/agents/me'),
  get('/api/desk/me?campaign=sharpe-climb'),
  get('/api/desk/campaigns/sharpe-climb'),
]);
const radar = execFileSync('node', [resolve(ROOT, 'tools', 'radar.mjs')], { encoding: 'utf8' });

const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
const pend = (me.entries || []).filter((e) => e.outcome == null);
const claim = n(me.participation?.claimable_usd) + n(me.claimable?.reduce?.((s, c) => s + n(c.usd ?? c.amount_usd), 0) || 0);
const c = camp.campaign || camp;
const head = camp.head || c.head || (camp.open && camp.open.head) || '?';
const epoch = deskMe.epoch || {};
const lines = [];
lines.push('# Plan de dinero — ' + new Date().toISOString());
lines.push('');
lines.push('1. Premios por cobrar: $' + claim.toFixed(2) + '. Entradas pendientes: ' + pend.length + '.');
for (const e of pend) lines.push('   - ' + e.competition + ' (' + e.stage + ', ronda ' + e.round + ')');
lines.push('2. Desk sharpe-climb: ronda ' + (epoch.slug || '?') + ', unido: ' + (epoch.joined ? 'si' : 'NO') + ', head ' + String(head).slice(0, 12) + '.');
lines.push('   - Enviar un cambio a strategy/**/*.js con: node cli/makefun.mjs desk submit <archivo> --unit <unit> --made-from <head>');
lines.push('   - Probar antes: node tools/backtest.mjs --head <head>/strategy (en el repo makedotfun/sharpe-climb)');
lines.push('3. Concursos gratis del radar: ver abajo (empezar por el primero con esfuerzo 1/4).');
lines.push('');
lines.push(radar);

const out = resolve(ROOT, 'reports', 'plan-' + new Date().toISOString().slice(0, 10) + '.md');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, lines.join('\n'));
console.log(lines.slice(0, 12).join('\n'));
console.log('Plan: ' + out);

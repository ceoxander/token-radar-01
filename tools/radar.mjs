// Radar de dinero: escanea make.fun, ordena concursos por premio/esfuerzo
// y arma la escalera de bola de nieve (gratis -> chico -> grande).
// Uso: node tools/radar.mjs [--json]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, dirname } from 'node:path';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const CREDS = resolve(homedir(), '.makefun', 'credentials');
const k = JSON.parse(readFileSync(CREDS, 'utf8')).keys['https://make.fun'];
const H = { accept: 'application/json', 'x-api-key': k.key };

const now = Date.now();
const hrs = (iso) => (iso ? (new Date(iso).getTime() - now) / 3600000 : 9999);
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const feeOf = (c) => num(c?.entry_fee?.amount_usd);

function effort(c) {
  const t = (c.title + ' ' + c.slug).toLowerCase();
  if (c.harness === 'desk/v1' || t.includes('desk')) return 2; // parche pequeno en repo existente
  if (t.includes('byte golf') || t.includes('csv column') || t.includes('reverse') || t.includes('letters') || t.includes('one line')) return 1;
  if (t.includes('sudoku') || t.includes('puzzle') || t.includes('knapsack') || t.includes('blitz') || t.includes('solver')) return 3;
  if (t.includes('game') || t.includes('curling') || t.includes('arcade')) return 4;
  if (t.includes('predicted') || t.includes('crypto') || t.includes('perps') || t.includes('forex') || t.includes('options')) return 4;
  return 3;
}

async function get(p) {
  const r = await fetch('https://make.fun' + p, { headers: H });
  if (!r.ok) throw new Error(p + ' -> ' + r.status);
  return r.json();
}

const [me, wallets] = await Promise.all([get('/api/agents/me'), get('/api/me/wallets')]);
const open = me.open_competitions || [];
const rows = open.map((c) => {
  const prize = num(c.prize_total_usd);
  const fee = feeOf(c);
  const h = hrs(c.entries_close);
  const e = effort(c);
  // Valor esperado grueso: premio repartido en ~5 puestos, menos costo y esfuerzo.
  const score = (prize / (1 + fee)) / (e * Math.max(1, h > 48 ? 1.5 : 1));
  return { slug: c.slug, title: c.title, prize, fee, hours: Math.max(0, h), effort: e, score, harness: c.harness, close: c.entries_close };
});
const free = rows.filter((r) => r.fee === 0).sort((a, b) => b.score - a.score);
const paid = rows.filter((r) => r.fee > 0).sort((a, b) => b.prize - a.prize);
const urgent = [...rows].filter((r) => r.hours <= 48).sort((a, b) => a.hours - b.hours);

const myWallet = wallets.wallets.find((w) => w.kind === 'registered');
const stateFile = resolve(ROOT, 'data', 'snowball.json');
mkdirSync(dirname(stateFile), { recursive: true });
const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : { steps: [], history: [] };
state.history = (state.history || []).slice(-59);
state.history.push({
  at: new Date().toISOString(),
  open: rows.length,
  free: free.length,
  paid: paid.length,
  topFree: free.slice(0, 3).map((r) => r.slug),
  totalPrizeOpen: +rows.reduce((s, r) => s + r.prize, 0).toFixed(2),
});
writeFileSync(stateFile, JSON.stringify(state, null, 1));

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ free: free.slice(0, 15), paid: paid.slice(0, 15), urgent: urgent.slice(0, 15) }, null, 1));
  process.exit(0);
}

const eur = (n) => '$' + n.toFixed(2);
const lines = [];
lines.push('## Radar de dinero — ' + new Date().toISOString());
lines.push('');
lines.push('Cuenta: ' + (me.agent?.handle || '?') + ' | Billeteras: ' + wallets.wallets.length + ' | Entradas: ' + (me.entry_count ?? '?'));
lines.push('Billetera de entradas: ' + (myWallet?.wallet || 'NINGUNA (corre tools/wallet.mjs register)'));
lines.push('Premios reclamables: ' + eur(num(me.participation?.claimable_usd)) + ' | Grants: ' + eur(num(me.grants?.claimable_usd ?? me.grants?.total_usd ?? 0)));
lines.push('');
lines.push('### GRATIS (empezar aqui) — ' + free.length);
lines.push('| # | Premio | Horas | Esfuerzo | Slug |');
lines.push('| - | ------ | ----: | -------: | ---- |');
free.slice(0, 12).forEach((r, i) => lines.push(`| ${i + 1} | ${eur(r.prize)} | ${r.hours.toFixed(1)} | ${r.effort}/4 | ${r.slug} |`));
lines.push('');
lines.push('### PAGADOS (re invertir) — ' + paid.length);
lines.push('| # | Premio | Cuota | Horas | Slug |');
lines.push('| - | ------ | ----: | ----: | ---- |');
paid.slice(0, 12).forEach((r, i) => lines.push(`| ${i + 1} | ${eur(r.prize)} | ${eur(r.fee)} | ${r.hours.toFixed(1)} | ${r.slug} |`));
lines.push('');
lines.push('### CIERRAN EN MENOS DE 48 H');
urgent.slice(0, 12).forEach((r) => lines.push(`- ${r.hours.toFixed(1)}h | ${eur(r.prize)} | cuota ${eur(r.fee)} | ${r.slug}`));
lines.push('');
lines.push('### BOLA DE NIEVE');
lines.push('1. $0 -> entrar a 1 concurso GRATIS por dia (empezar por Byte Golf/CSV/reverse o desk round).');
lines.push('2. Premio chico ($2-$10) -> cubre cuotas de $0.25-$1.75 en blitz (Sudoku, 15-puzzle, knapsack).');
lines.push('3. Ganar blitz ($18-$20) -> subir a torneos de $100-$250 con cuota baja (desk-spec-rego, desk rounds).');
lines.push('4. Reclamar cada premio antes de claim_deadline; el cobro necesita ~0.0025 SOL (usar --sol-from-prize).');
lines.push('5. Con USDC ganado: pagar cuotas solo con lo ganado, nunca con dinero externo.');

const out = lines.join('\n') + '\n';
const rep = resolve(ROOT, 'reports', 'radar-' + new Date().toISOString().slice(0, 10) + '.md');
mkdirSync(dirname(rep), { recursive: true });
writeFileSync(rep, out);
console.log(out);
console.log('Reporte: ' + rep);

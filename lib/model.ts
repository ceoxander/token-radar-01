// The token radar's model: one sealed snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug on the watchlist (the floor, never a ceiling) and adds the 160 largest
// rankable pre-token protocols below the floor: those early rows are the launches the radar exists to
// find. A protocol is pre-token when its record carries no market cap, no CoinGecko id and no symbol.
// Protocols whose token already trades are kept apart and shown with the market's own value.
//
// Implied value is a peer-trained, robustly fitted function of the snapshot's own figures:
//
//   fit      = Huber regression of log(mcap/tvl) on log(tvl), growth and log(age) over live peers
//   prior    = 0.30 x (1 + growth x 0.70) x (0.60 + age/1095 x 0.40)   [the house prior]
//   multiple = fit ^ 0.65 x prior ^ 0.35, clamped to [0.005, 2.00]
//   implied  = tvl_usd x multiple
//
// The fit is shrunk toward the house prior so a single noisy peer cannot dominate it. Each row also
// carries an 80% bootstrap interval from 120 resamples of the peer set, a peer comparison from the
// same category, and the model's held-out validation numbers. No protocol name is special-cased.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.3,
  growth_weight: 0.7,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-10';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** Bootstrap resamples of the peer set, for the per-row interval. */
export const BOOTSTRAP_SAMPLES = 120;

/** Deterministic seed for the bootstrap, so two runs write the same bytes. */
export const BOOTSTRAP_SEED = 0x5eed1234;

/** The share of a row's implied value that survives a total TVL wipeout, as a buffer for volatility. */
const VALUE_FLOOR_USD = 1;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** Peer comparison attached to a board row. */
export interface PeerStats {
  scope: 'category' | 'all';
  count: number;
  median_multiple: number | null;
  median_tvl_usd: number | null;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  peers: PeerStats;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    fit_multiple: number;
    prior_multiple: number;
    blended_multiple: number;
    bootstrap_low_multiple: number;
    bootstrap_high_multiple: number;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  peer_count: number;
  peer_median_multiple: number | null;
  peer_median_tvl_usd: number | null;
  growth_multiplier: number;
  maturity_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Held-out validation of the fitted model. */
export interface HoldoutFold {
  fold: string;
  train_n: number;
  test_n: number;
  spearman: number;
  median_log_error: number;
  within_2x_pct: number;
}

/** The fitted model's audit trail. */
export interface ModelFit {
  method: string;
  target: string;
  training_n: number;
  coefficients: {
    intercept: number;
    log_tvl: number;
    growth: number;
    log_age: number;
  };
  winsor: {
    log_tvl_min: number;
    log_tvl_max: number;
    log_age_min: number;
    log_age_max: number;
  };
  blend: { fit: number; prior: number };
  multiple_clamp: [number, number];
  holdout: {
    folds: HoldoutFold[];
    mean_spearman: number;
    mean_median_log_error: number;
    mean_within_2x_pct: number;
  };
  bootstrap: { samples: number; seed: number; interval: string };
  peer_comparison: string;
}

/** Accounting for all 758 protocols in the snapshot. */
export interface UniverseAccounting {
  total: number;
  ranked: number;
  watchlist: number;
  early: number;
  pre_token_total: number;
  pre_token_held_back: number;
  held_back: { reason: string; count: number }[];
  live_total: number;
  live_shown: number;
}

/** Everything the dashboard needs: the board, the live set, the model and its audit. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  model_fit: ModelFit;
  universe: UniverseAccounting;
  watchlist_size: number;
  universe_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The three multipliers and the implied value one protocol gets under the house prior. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const base = protocol.tvl_usd * model.base_multiple;
  const implied = Math.max(VALUE_FLOOR_USD, Math.round(base * growthMult * maturityMult));
  return { implied, growthPct, growthMult, maturityMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Exchange-run products are not independent launches. */
const EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

/** Product categories and names that are a wrapped, staked or bridged form of another asset. */
const PRODUCT = /\b(wrapped|staked|staking|restaked|liquid staking)\b/i;
const BRIDGE_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool, not a wrapped/staked/bridged product. */
export function isRankable(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    p.category !== 'CEX' &&
    !BRIDGE_CATS.has(p.category ?? '') &&
    !VERSIONED.test(p.name) &&
    !EXCHANGE.test(p.name) &&
    !PRODUCT.test(p.name)
  );
}

/** The reason a pre-token protocol is not on the board, or null when it is ranked. */
export function heldBackReason(p: SnapshotProtocol, ranked: Set<string>): string | null {
  if (!isPreToken(p)) return null;
  if (ranked.has(p.slug)) return null;
  if (isRankable(p)) return 'below the early-TV L cutoff';
  if (p.category === 'CEX') return 'centralised-exchange product';
  if (VERSIONED.test(p.name)) return 'versioned pool of another protocol';
  if (EXCHANGE.test(p.name)) return 'exchange-run product';
  if (BRIDGE_CATS.has(p.category ?? '') || PRODUCT.test(p.name)) return 'wrapped, staked or bridged product';
  return 'not rankable';
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const watchlist = new Set(snapshot.watchlist);
  const rankedSlugs = new Set(chosen.keys());
  const livePeers = snapshot.protocols.filter((p) => !isPreToken(p) && p.category !== 'CEX' && p.tvl_usd > 0 && (p.mcap_usd ?? 0) > 0);

  const fit = fitHuber(livePeers, snapshot.as_of);
  const fullMultiples = new Map<string, number>();
  for (const p of chosen.values()) {
    fullMultiples.set(p.slug, blendedMultiple(p, fit.beta, fit.bounds, snapshot.as_of));
  }

  // Bootstrap intervals: resample the peer set, refit, predict every chosen protocol.
  const bootValues = new Map<string, number[]>();
  for (const p of chosen.values()) bootValues.set(p.slug, []);
  const rng = mulberry32(BOOTSTRAP_SEED);
  for (let b = 0; b < BOOTSTRAP_SAMPLES; b++) {
    const sample: SnapshotProtocol[] = [];
    for (let i = 0; i < livePeers.length; i++) {
      sample.push(livePeers[Math.floor(rng() * livePeers.length)]!);
    }
    const bootFit = fitHuber(sample, snapshot.as_of);
    for (const p of chosen.values()) {
      bootValues.get(p.slug)!.push(blendedMultiple(p, bootFit.beta, bootFit.bounds, snapshot.as_of));
    }
  }

  const scored = [...chosen.values()].map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const growthPct = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, finite(p.change_7d, 0)));
    const growthMult = 1 + (growthPct / 100) * MODEL.growth_weight;
    const ageForModel = age ?? MODEL.unknown_age_days;
    const maturityMult =
      MODEL.maturity_floor + (Math.min(Math.max(ageForModel, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
    const fitM = fitMultiple(p, fit.beta, fit.bounds, snapshot.as_of);
    const priorM = priorMultiple(p, snapshot.as_of);
    const blendedM = fullMultiples.get(p.slug)!;
    const boot = bootValues.get(p.slug)!.slice().sort((a, b) => a - b);
    const lowM = quantile(boot, 0.1);
    const highM = quantile(boot, 0.9);
    const lowI = Math.max(VALUE_FLOOR_USD, Math.round(p.tvl_usd * lowM));
    const highI = Math.max(VALUE_FLOOR_USD, Math.round(p.tvl_usd * highM));
    const implied = Math.max(VALUE_FLOOR_USD, Math.round(p.tvl_usd * blendedM));
    const lo = Math.min(lowI, implied, highI);
    const hi = Math.max(lowI, implied, highI);
    return {
      p,
      implied,
      low: lo,
      high: hi,
      growthPct,
      growthMult,
      maturityMult,
      age,
      fitM,
      priorM,
      blendedM,
      lowM,
      highM,
      peers: peerStats(p, livePeers),
    };
  });

  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    watchlist: watchlist.has(s.p.slug),
    age_days: s.age,
    implied_value_usd: s.implied,
    implied_low_usd: s.low,
    implied_high_usd: s.high,
    peers: s.peers,
    model: {
      base_multiple: MODEL.base_multiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
      fit_multiple: round4(s.fitM),
      prior_multiple: round4(s.priorM),
      blended_multiple: round4(s.blendedM),
      bootstrap_low_multiple: round4(s.lowM),
      bootstrap_high_multiple: round4(s.highM),
    },
    farm_steps: farmSteps(s.p, s.age, s.p.tvl_usd >= snapshot.floor_usd, s.peers).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How many chains the protocol runs on, in words for the plan. */
function chainSpread(p: SnapshotProtocol): string {
  if (p.chains.length <= 1) return chainOf(p);
  return `${chainOf(p)} (${p.chains.length} chains)`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(tvl: number): number {
  if (tvl >= 5_000_000_000) return 250;
  if (tvl >= 1_000_000_000) return 150;
  if (tvl >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open through the next points snapshot.`;
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) {
    return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and leave it in range for the next snapshot.`;
  }
  if (c.includes('bridge')) {
    return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds once inside its app.`;
  }
  if (c.includes('staking') || c.includes('restak')) {
    return `Stake $${capital} of the chain's staking asset through ${name} and keep the liquid receipt in the same wallet.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) {
    return `Deposit $${capital} of USDC as margin on ${name} and open one small, fully hedged position.`;
  }
  if (c.includes('prediction')) {
    return `Fund $${capital} and place one market position on ${name}, keeping the receipt in your farm wallet.`;
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) {
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares through the next snapshot.`;
  }
  if (c.includes('stable')) {
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold the balance.`;
  }
  if (c.includes('rwa')) {
    return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it in the farm wallet.`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active for the season.`;
  }
  if (c.includes('chain')) {
    return `Bridge $${capital} of USDC onto ${chain} through ${name}'s canonical route and use one app on the chain.`;
  }
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open through the next snapshot.`;
}

/**
 * A protocol's farm plan: eight steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age, model interval), never from a hand-written list.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, onWatchlist: boolean, peers: PeerStats): FarmStep[] {
  const chain = chainSpread(p);
  const capital = capitalFor(p.tvl_usd);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chainOf(p));
  const cadence = onWatchlist ? 'one qualifying action each week' : 'one qualifying action every two weeks';
  const gasSetup = capital >= 150 ? 8 : 4;
  const gasWeekly = 2;
  const gasTotal = gasSetup + gasWeekly * Math.ceil(hold / 7) + 5;
  const capitalDays = capital * hold;
  const risks: string[] = [];
  if (p.change_7d !== null && p.change_7d < -10) risks.push('negative 7-day momentum');
  if (age !== null && age < 90) risks.push('young record');
  if (p.tvl_usd < 100_000_000) risks.push('small TVL');
  if (p.chains.length > 3) risks.push('multi-chain surface');
  if (risks.length === 0) risks.push('smart-contract and bridge risk only');
  const peerNote =
    peers.count > 0 && peers.median_multiple !== null
      ? `Sector peers (n=${peers.count}) trade at a median ${peers.median_multiple.toFixed(2)}x TVL; treat the model's point as the prior, not a promise.`
      : 'No live peers in this category; the estimate leans on the size curve alone.';
  return [
    {
      text: `Set aside a fresh wallet for ${p.name} that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${gasSetup} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make ${cadence}, such as a deposit, a borrow, a swap or a vote, so the wallet has more than one dated interaction.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days on ${chain} so the activity lands in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Save a screenshot of every transaction and check ${p.name}'s own site or social account for its official points or claim page, never a link from a reply.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Cost ledger: $${capital} locked for ${hold} days is ${capitalDays} capital-days; gas budget about $${gasTotal}; break-even needs a launch worth more than the locked capital, not a guess.`,
      cost: `$${capital} locked plus about $${gasTotal} of gas`,
      time: '2 minutes to log',
    },
    {
      text: `Risk check: ${risks.join(', ')}. ${peerNote}`,
      cost: 'no fee',
      time: '5 minutes',
    },
    {
      text: `Log the wallet, the dates and the amount in a farm journal, then unwind or roll the position into the next protocol on the board.`,
      cost: 'nothing but the log, plus gas to withdraw',
      time: '5 minutes to log, 10 to unwind',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    watchlist: row.watchlist,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    implied_low_usd: row.implied_low_usd,
    implied_high_usd: row.implied_high_usd,
    peer_count: row.peers.count,
    peer_median_multiple: row.peers.median_multiple,
    peer_median_tvl_usd: row.peers.median_tvl_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.watchlist).length;
  const ranked = new Set(board.map((r) => r.slug));
  const accounting = buildAccounting(snapshot, board, ranked);
  const modelFit = buildModelFit(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    model_fit: modelFit,
    universe: accounting,
    watchlist_size: snapshot.watchlist.length,
    universe_size: snapshot.protocols.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (!Number.isSafeInteger(r.implied_low_usd) || r.implied_low_usd <= 0) return `${r.slug} has low interval ${r.implied_low_usd}`;
    if (!Number.isSafeInteger(r.implied_high_usd) || r.implied_high_usd <= 0) return `${r.slug} has high interval ${r.implied_high_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

// ---- statistical helpers ------------------------------------------------------

function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSlug(s: string): number {
  let x = 2166136261;
  for (const c of s) {
    x ^= c.charCodeAt(0);
    x = Math.imul(x, 16777619);
  }
  return x >>> 0;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 1;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = xs.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1]! + s[m]!) / 2 : s[m]!;
}

function spearman(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 3) return 0;
  const rank = (vals: number[]) => {
    const idx = vals.map((v, i) => [v, i] as [number, number]).sort((a, b) => a[0] - b[0]);
    const r = Array(n).fill(0);
    let i = 0;
    while (i < n) {
      let j = i;
      while (j + 1 < n && idx[j + 1]![0] === idx[i]![0]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) r[idx[k]![1]] = avg;
      i = j + 1;
    }
    return r;
  };
  const rx = rank(xs);
  const ry = rank(ys);
  const mx = rx.reduce((a, b) => a + b, 0) / n;
  const my = ry.reduce((a, b) => a + b, 0) / n;
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = 0; i < n; i++) {
    a += (rx[i] - mx) * (ry[i] - my);
    b += (rx[i] - mx) ** 2;
    c += (ry[i] - my) ** 2;
  }
  const denom = Math.sqrt(b * c);
  return denom === 0 ? 0 : a / denom;
}

interface FitBounds {
  logTvlMin: number;
  logTvlMax: number;
  logAgeMin: number;
  logAgeMax: number;
}

interface FitResult {
  beta: number[];
  bounds: FitBounds;
}

function fitHuber(rows: SnapshotProtocol[], asOf: string): FitResult {
  const logTvls = rows.map((p) => Math.log(Math.max(p.tvl_usd, 1)));
  const logAges = rows.map((p) => Math.log(Math.max((ageDays(asOf, p.listed_at) ?? MODEL.unknown_age_days) / 365, 1e-6)));
  const bounds: FitBounds = {
    logTvlMin: Math.min(...logTvls),
    logTvlMax: Math.max(...logTvls),
    logAgeMin: Math.min(...logAges),
    logAgeMax: Math.max(...logAges),
  };

  const X = rows.map((p) => {
    const age = ageDays(asOf, p.listed_at) ?? MODEL.unknown_age_days;
    const growth = clamp(finite(p.change_7d, 0), MODEL.growth_floor, MODEL.growth_cap) / 100;
    return [
      1,
      clamp(Math.log(Math.max(p.tvl_usd, 1)), bounds.logTvlMin, bounds.logTvlMax),
      growth,
      clamp(Math.log(Math.max(age / 365, 1e-6)), bounds.logAgeMin, bounds.logAgeMax),
    ];
  });
  const Y = rows.map((p) => Math.log(Math.max((p.mcap_usd ?? 1) / Math.max(p.tvl_usd, 1), 1e-12)));

  function solve(A: number[][], b: number[]): number[] {
    const n = b.length;
    const M = A.map((r, i) => r.concat([b[i]!]));
    for (let i = 0; i < n; i++) {
      let m = i;
      for (let j = i + 1; j < n; j++) if (Math.abs(M[j]![i]!) > Math.abs(M[m]![i]!)) m = j;
      [M[i], M[m]] = [M[m]!, M[i]!];
      if (Math.abs(M[i]![i]!) < 1e-12) M[i]![i] = 1e-12;
      for (let j = i + 1; j < n; j++) {
        const f = M[j]![i]! / M[i]![i]!;
        for (let k = i; k <= n; k++) M[j]![k]! -= f * M[i]![k]!;
      }
    }
    const x = Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let v = M[i]![n]!;
      for (let j = i + 1; j < n; j++) v -= M[i]![j]! * x[j]!;
      x[i] = v / M[i]![i]!;
    }
    return x;
  }

  function wls(weights: number[]): number[] {
    const n = 4;
    const A = Array(n)
      .fill(0)
      .map(() => Array(n).fill(0));
    const B = Array(n).fill(0);
    for (let i = 0; i < X.length; i++) {
      for (let a = 0; a < n; a++) {
        B[a] += weights[i]! * X[i]![a]! * Y[i]!;
        for (let b = 0; b < n; b++) A[a]![b]! += weights[i]! * X[i]![a]! * X[i]![b]!;
      }
    }
    for (let a = 0; a < n; a++) A[a]![a]! += 1e-9;
    return solve(A, B);
  }

  let beta = wls(rows.map(() => 1));
  for (let it = 0; it < 60; it++) {
    const r = X.map((x, i) => Y[i]! - x.reduce((a, v, k) => a + v * beta[k]!, 0));
    const med = [...r].sort((a, b) => a - b)[Math.floor(r.length / 2)]!;
    const mad = [...r.map((v) => Math.abs(v - med))].sort((a, b) => a - b)[Math.floor(r.length / 2)]!;
    const delta = 1.345 * (1.4826 * mad + 1e-6);
    const weights = r.map((v) => (Math.abs(v) <= delta ? 1 : delta / Math.abs(v)));
    const next = wls(weights);
    let diff = 0;
    for (let k = 0; k < 4; k++) diff += Math.abs(next[k]! - beta[k]!);
    beta = next;
    if (diff < 1e-10) break;
  }
  return { beta, bounds };
}

function priorMultiple(p: SnapshotProtocol, asOf: string): number {
  const age = ageDays(asOf, p.listed_at) ?? MODEL.unknown_age_days;
  const growth = clamp(finite(p.change_7d, 0), MODEL.growth_floor, MODEL.growth_cap) / 100;
  const maturity = MODEL.maturity_floor + (Math.min(Math.max(age, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
  return MODEL.base_multiple * (1 + growth * MODEL.growth_weight) * maturity;
}

function fitMultiple(p: SnapshotProtocol, beta: number[], bounds: FitBounds, asOf: string): number {
  const age = ageDays(asOf, p.listed_at) ?? MODEL.unknown_age_days;
  const growth = clamp(finite(p.change_7d, 0), MODEL.growth_floor, MODEL.growth_cap) / 100;
  const x = [
    1,
    clamp(Math.log(Math.max(p.tvl_usd, 1)), bounds.logTvlMin, bounds.logTvlMax),
    growth,
    clamp(Math.log(Math.max(age / 365, 1e-6)), bounds.logAgeMin, bounds.logAgeMax),
  ];
  return Math.exp(x.reduce((a, v, k) => a + v * beta[k]!, 0));
}

function blendedMultiple(p: SnapshotProtocol, beta: number[], bounds: FitBounds, asOf: string): number {
  const fitM = clamp(fitMultiple(p, beta, bounds, asOf), 1e-4, 10);
  const priorM = clamp(priorMultiple(p, asOf), 1e-4, 10);
  const m = Math.exp(0.65 * Math.log(fitM) + 0.35 * Math.log(priorM));
  return clamp(m, 0.005, 2.0);
}

function peerStats(p: SnapshotProtocol, livePeers: SnapshotProtocol[]): PeerStats {
  const categoryPeers = livePeers.filter((q) => q.category === p.category);
  const scope: 'category' | 'all' = categoryPeers.length >= 3 ? 'category' : 'all';
  const set = scope === 'category' ? categoryPeers : livePeers;
  const multiples = set.map((q) => (q.mcap_usd ?? 0) / Math.max(q.tvl_usd, 1)).sort((a, b) => a - b);
  const tvls = set.map((q) => q.tvl_usd).sort((a, b) => a - b);
  return {
    scope,
    count: set.length,
    median_multiple: multiples.length > 0 ? round4(median(multiples)!) : null,
    median_tvl_usd: tvls.length > 0 ? Math.round(median(tvls)!) : null,
  };
}

function buildAccounting(snapshot: Snapshot, board: BoardRow[], ranked: Set<string>): UniverseAccounting {
  const pre = snapshot.protocols.filter(isPreToken);
  const heldBackCounts = new Map<string, number>();
  for (const p of pre) {
    const reason = heldBackReason(p, ranked);
    if (reason !== null) heldBackCounts.set(reason, (heldBackCounts.get(reason) ?? 0) + 1);
  }
  const heldBack = [...heldBackCounts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || (a.reason < b.reason ? -1 : 1));
  const liveTotal = snapshot.protocols.filter((p) => !isPreToken(p)).length;
  return {
    total: snapshot.protocols.length,
    ranked: board.length,
    watchlist: snapshot.watchlist.length,
    early: board.filter((r) => !r.watchlist).length,
    pre_token_total: pre.length,
    pre_token_held_back: pre.length - board.length,
    held_back: heldBack,
    live_total: liveTotal,
    live_shown: Math.min(LIVE_ROWS, liveTotal),
  };
}

function buildModelFit(snapshot: Snapshot): ModelFit {
  const livePeers = snapshot.protocols.filter((p) => !isPreToken(p) && p.category !== 'CEX' && p.tvl_usd > 0 && (p.mcap_usd ?? 0) > 0);
  const full = fitHuber(livePeers, snapshot.as_of);

  // Held-out validation: two deterministic folds by slug hash.
  const foldA = livePeers.filter((p) => hashSlug(p.slug) % 2 === 0);
  const foldB = livePeers.filter((p) => hashSlug(p.slug) % 2 !== 0);
  const folds: HoldoutFold[] = [];
  for (const [name, train, test] of [
    ['A', foldB, foldA],
    ['B', foldA, foldB],
  ] as const) {
    const fit = fitHuber(train, snapshot.as_of);
    const pred = test.map((p) => Math.log(Math.max(p.tvl_usd * blendedMultiple(p, fit.beta, fit.bounds, snapshot.as_of), 1)));
    const actual = test.map((p) => Math.log(Math.max(p.mcap_usd ?? 1, 1)));
    const errors = pred.map((v, i) => Math.abs(v - actual[i]!));
    const within = errors.filter((e) => e <= Math.log(2)).length / Math.max(1, errors.length);
    folds.push({
      fold: name,
      train_n: train.length,
      test_n: test.length,
      spearman: round4(spearman(pred, actual)),
      median_log_error: round4(median(errors) ?? 0),
      within_2x_pct: round4(within * 100),
    });
  }

  return {
    method: 'Huber IRLS regression (delta = 1.345, MAD scale)',
    target: 'log(mcap_usd / tvl_usd)',
    training_n: livePeers.length,
    coefficients: {
      intercept: round4(full.beta[0]!),
      log_tvl: round4(full.beta[1]!),
      growth: round4(full.beta[2]!),
      log_age: round4(full.beta[3]!),
    },
    winsor: {
      log_tvl_min: round4(full.bounds.logTvlMin),
      log_tvl_max: round4(full.bounds.logTvlMax),
      log_age_min: round4(full.bounds.logAgeMin),
      log_age_max: round4(full.bounds.logAgeMax),
    },
    blend: { fit: 0.65, prior: 0.35 },
    multiple_clamp: [0.005, 2.0],
    holdout: {
      folds,
      mean_spearman: round4(folds.reduce((a, f) => a + f.spearman, 0) / folds.length),
      mean_median_log_error: round4(folds.reduce((a, f) => a + f.median_log_error, 0) / folds.length),
      mean_within_2x_pct: round4(folds.reduce((a, f) => a + f.within_2x_pct, 0) / folds.length),
    },
    bootstrap: { samples: BOOTSTRAP_SAMPLES, seed: BOOTSTRAP_SEED, interval: '80% (10th to 90th percentile)' },
    peer_comparison: 'live peers in the same category, or all live peers when fewer than 3 share the category',
  };
}

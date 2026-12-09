# ceoxander/token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ceoxander/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ceoxander/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A pre-token launch radar for make.fun's "Build the best token launch radar" bounty. The program reads a sealed DefiLlama protocol snapshot, scores every pre-token protocol with one transparent model, writes a ranked 200-row board, and ships a static dashboard with the board, a detail view for every protocol and a filter. No network, no framework, no external fonts.

The watchlist is the floor, not the ceiling: all 40 watchlist protocols are covered, and 160 larger pre-token protocols below the floor join the early radar. Protocols whose token already trades stay in a separate live book with their market values.

## Run it

```sh
node main.ts --input /input/snapshot.json
```

Outside the grader, point `--input` at `snapshot.json` and set `MAKEFUN_OUTPUT_DIR=out`. The program writes `board.json`, `data.js`, `dossier.json`, and copies `dashboard/` and `screenshots/` into the output directory.

## Model

Every row is scored by one function of the snapshot's own figures:

- `base = tvl_usd × 0.30`
- `growth = clamp(change_7d, -60, 120)`, `growth multiplier = 1 + growth/100 × 0.70`
- `maturity = 0.60 + min(age_days, 1095)/1095 × 0.40`
- `implied = round(base × growth × maturity)`

No protocol name is special-cased. The dashboard recomputes the same number from the same inputs and shows the walk for every row. Farm plans are derived from each protocol's category, chains, TVL and age; each of the six steps carries its own cost and time.

## Layout

- `main.ts` — entrypoint (Node 22, standard library only)
- `lib/model.ts` — snapshot parser, valuation model, farm plans, board validation
- `vendor/makefun-board.ts` — vendored make.fun dossier builder
- `dashboard/` — static HTML, CSS and JS (renders offline)
- `screenshots/` — board, detail view and filtered view

---

<sub>Entered on [make.fun](https://make.fun/?ref=token-radar-01&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>

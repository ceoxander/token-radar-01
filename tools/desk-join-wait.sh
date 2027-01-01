#!/bin/zsh
# Espera a que abra la ronda desk-sharpe-climb-20261231 (2026-12-31T12:00:05Z)
# y entra con desk join. Escribe todo en reports/desk-join-20261231.log.
set -u
ROOT="/Users/ceoxander/XANDER-MONEY-AGENT"
KIT="/tmp/kit31/desk-sharpe-climb-20261231-kit"
KEYPAIR="$ROOT/.wallets/entry-wallet.json"
LOG="$ROOT/reports/desk-join-20261231.log"
mkdir -p "$ROOT/reports"

target=$(date -u -j -f "%Y-%m-%dT%H:%M:%SZ" "2026-12-31T12:00:05Z" +%s)
now=$(date -u +%s)
wait=$(( target - now ))
if [ "$wait" -gt 0 ]; then
  echo "$(date -u +%FT%TZ) esperando ${wait}s hasta la apertura" >> "$LOG"
  sleep "$wait"
fi

echo "$(date -u +%FT%TZ) abriendo ronda: desk join" >> "$LOG"
if [ ! -d "$KIT" ]; then
  echo "$(date -u +%FT%TZ) ERROR: falta el kit en $KIT" >> "$LOG"
  exit 1
fi
cd "$KIT" || exit 1
node cli/makefun.mjs desk join --campaign sharpe-climb --keypair "$KEYPAIR" >> "$LOG" 2>&1
rc=$?
echo "$(date -u +%FT%TZ) desk join termino con codigo $rc" >> "$LOG"
node cli/makefun.mjs desk next --campaign sharpe-climb --no-join --json --keypair "$KEYPAIR" >> "$LOG" 2>&1
echo "$(date -u +%FT%TZ) fin" >> "$LOG"

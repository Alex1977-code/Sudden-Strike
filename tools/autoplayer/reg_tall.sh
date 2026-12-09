#!/bin/bash
# Regression t_all (wie orchestrator/v6/e/reg.sh tall), aber gegen DIESE Arbeitskopie.
# Aufruf: tools/autoplayer/reg_tall.sh [läufe=1] [logdatei]
HERE="$(cd "$(dirname "$0")" && pwd)"
ORCH=/home/user/Sudden-Strike/orchestrator
N=${1:-1}; LOG=${2:-/dev/stdout}
export NODE_PATH=/opt/node-tools/node_modules
for i in $(seq 1 "$N"); do
  echo "== Lauf $i (ROOT=$(cd "$HERE/../.." && pwd))" >> "$LOG"
  NODE_OPTIONS="--require $HERE/route_shim.cjs" timeout 1500 node "$ORCH/v3/m1/run.cjs" '{"mode":1,"size":"small","seed":7}' "$ORCH/v3/m1/t_all.js" 1500 2>&1 \
    | grep -E "^(FAIL|SUMMARY|ERRORS|WARNINGS|FATAL)|^  " >> "$LOG"
done
echo DONE >> "$LOG"

#!/bin/bash
# Aufruf: run_t.sh <ROOT> <log> [skript=t_k2.js]  – Einzeltests K2 über orchestrator/v3/m1/run.cjs (Gefecht klein, Seed 7)
D="$(cd "$(dirname "$0")" && pwd)"; W="$(cd "$D/../../.." && pwd)"
export NODE_PATH=/opt/node-tools/node_modules ROOT="$1"
NODE_OPTIONS="--require $W/tools/autoplayer/route_shim.cjs" timeout 900 node /home/user/Sudden-Strike/orchestrator/v3/m1/run.cjs '{"mode":1,"size":"small","seed":7}' "$D/${3:-t_k2.js}" 900 > "$2" 2>&1

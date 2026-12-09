#!/bin/bash
# K2: Leistung Hürtgenwald (ww2-allies:6, Normal, Handy-Profil perf) vorher/nachher abwechselnd. Aufruf: perf.sh <vorher-ROOT> <n> <tag>
K="$(cd "$(dirname "$0")" && pwd)"; W="$(cd "$K/../../.." && pwd)"; V=$1; L=$K/logs
export NODE_PATH=/opt/node-tools/node_modules
for i in $(seq 1 ${2:-3}); do
  ROOT="$V" node /home/user/Sudden-Strike/orchestrator/v7/e/missionsim_e.cjs ww2-allies:6 '{"diff":["normal"],"perf":true,"min":3}' 2>&1 | grep -E "^RUN" > "$L/perf_${3:-b}_vorher_$i.txt"
  ROOT="$W" node /home/user/Sudden-Strike/orchestrator/v7/e/missionsim_e.cjs ww2-allies:6 '{"diff":["normal"],"perf":true,"min":3}' 2>&1 | grep -E "^RUN" > "$L/perf_${3:-b}_nachher_$i.txt"
done

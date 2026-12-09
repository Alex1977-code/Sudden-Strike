#!/bin/bash
# K1 Abschlussläufe (ein Browser gleichzeitig): Einzeltests vorher/nachher (nachher zweimal), t_all zweimal, Nacht-Scan,
# Stichprobe Leicht, Leistung Hürtgenwald (Handy-Profil) vorher/nachher. Aufruf: final.sh <vorher-ROOT>
D="$(cd "$(dirname "$0")" && pwd)"; W="$(cd "$D/../../.." && pwd)"; V=$1; L=$D/logs
export NODE_PATH=/opt/node-tools/node_modules
"$D/run_t.sh" "$V" "$L/t_k1_vorher.log"
"$D/run_t.sh" "$W" "$L/t_k1_nachher.log"
"$D/run_t.sh" "$W" "$L/t_k1_nachher_b.log"
: > "$L/tall.log"; bash "$W/tools/autoplayer/reg_tall.sh" 2 "$L/tall.log"
ROOT="$W" node "$D/nacht_scan.cjs" "$L/nacht_scan.json" > "$L/nacht_scan.txt" 2>&1
"$D/stich.sh" "$L/stich_nachher.txt"
for i in 1 2; do
  ROOT="$V" node /home/user/Sudden-Strike/orchestrator/v7/e/missionsim_e.cjs ww2-allies:6 '{"diff":["normal"],"perf":true,"min":3}' 2>&1 | grep -E "^RUN" > "$L/perf_vorher_$i.txt"
  ROOT="$W" node /home/user/Sudden-Strike/orchestrator/v7/e/missionsim_e.cjs ww2-allies:6 '{"diff":["normal"],"perf":true,"min":3}' 2>&1 | grep -E "^RUN" > "$L/perf_nachher_$i.txt"
done
echo ALL_DONE > "$L/final_done"

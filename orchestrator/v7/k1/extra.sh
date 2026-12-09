#!/bin/bash
# K1 Nachläufe: Leistung (2 weitere Paare), Nacht-Scan mit gültigem BINO_NIGHT, Eben-Emael Normal 4242 mit typisierten Verursachern.
D="$(cd "$(dirname "$0")" && pwd)"; W="$(cd "$D/../../.." && pwd)"; V=$1; L=$D/logs
export NODE_PATH=/opt/node-tools/node_modules
for i in 3 4; do
  ROOT="$V" node /home/user/Sudden-Strike/orchestrator/v7/e/missionsim_e.cjs ww2-allies:6 '{"diff":["normal"],"perf":true,"min":3}' 2>&1 | grep -E "^RUN" > "$L/perf_vorher_$i.txt"
  ROOT="$W" node /home/user/Sudden-Strike/orchestrator/v7/e/missionsim_e.cjs ww2-allies:6 '{"diff":["normal"],"perf":true,"min":3}' 2>&1 | grep -E "^RUN" > "$L/perf_nachher_$i.txt"
done
ROOT="$W" node "$D/nacht_scan.cjs" "$L/nacht_scan.json" > "$L/nacht_scan.txt" 2>&1
X=$W/orchestrator/v7/r3/axis
ROOT="$W" node "$X/probe_e.cjs" ww2-axis:0 "$X/pb_emael3.cjs" '{"diff":"normal","seed":4242,"sec":1000,"dt":0.2,"every":3}' 2>&1 | python3 "$D/show_k1.py" > "$L/emael_normal_4242.txt"
echo ALL_DONE > "$L/extra_done"

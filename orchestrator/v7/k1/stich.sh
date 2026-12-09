#!/bin/bash
# K1-Stichprobe Leicht, je ein Seed (der Sieg-Seed aus R3): Alamein, Pegasus, Hürtgenwald, Eben-Emael, Gazala. Aufruf: stich.sh <out> [ROOT]
D="$(cd "$(dirname "$0")" && pwd)"; W="$(cd "$D/../../.." && pwd)"
export NODE_PATH=/opt/node-tools/node_modules ROOT="${2:-$W}"
A=$W/orchestrator/v7/r3/allies; X=$W/orchestrator/v7/r3/axis; OUT=$1; : > "$OUT"
run() { echo "== $1 $2 $3 seed $4" >> "$OUT"; node "$5/probe$6.cjs" "$1" "$5/$2" "{\"diff\":\"$3\",\"seed\":$4,\"sec\":$7,\"dt\":0.2,\"every\":3}" 2>&1 | python3 "$D/show_k1.py" >> "$OUT"; }
run ww2-allies:1 pb_alamein_r3.cjs easy 4243 "$A/e2" "" 1030
run ww2-allies:2 pb_pegasus.cjs easy 4242 "$A/l3" "" 900
echo "== ww2-allies:6 autoplayer easy seed 4242" >> "$OUT"
node "$W/tools/autoplayer/sim.cjs" ww2-allies:6 '{"diff":["easy"],"seed":4242,"dt":0.2,"min":20}' 2>&1 | grep -E "^RUN" | cut -c1-400 >> "$OUT"
run ww2-axis:0 pb_emael3.cjs easy 4242 "$X" "_e" 1000
run ww2-axis:2 pb_gazala.cjs easy 4242 "$X" "_e" 1300
echo DONE >> "$OUT"

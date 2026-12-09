#!/bin/bash
# C1-Messung: Playbooks Charkow/Halbe x Leicht/Normal x Seeds 4242–4244 (ROOT = Arbeitskopie), danach Durchmarsch Normal (missionsim_e, rush).
# Aufruf: final.sh [out.log]
cd "$(dirname "$0")"
OUT=${1:-final.log}; : > $OUT
for m in "5 pb_halbe_c1.cjs" "3 pb_charkow_c1.cjs"; do set -- $m
  for d in easy normal; do for s in 4242 4243 4244; do
    echo -n "ww2-axis:$1 $d $s: " >> $OUT; ./run.sh ww2-axis:$1 $2 $d $s 1200 | python3 kp.py | tr '\n' ' ' | cut -c1-400 >> $OUT; echo >> $OUT
  done; done
done
ROOT="$(cd ../../.. && pwd)" NODE_PATH=/opt/node-tools/node_modules node missionsim_e.cjs ww2-axis:3,ww2-axis:5 '{"diff":["normal"],"mode":["rush"],"min":20,"seed":4242,"seeds":3,"dt":0.2,"out":"rush.jsonl"}' > rush.log 2>&1
echo ALL_DONE >> $OUT

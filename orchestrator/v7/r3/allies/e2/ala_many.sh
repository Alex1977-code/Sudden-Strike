#!/bin/bash
# ala_many.sh ROOT PB DIFF SEED0 N
D=/home/user/Sudden-Strike/orchestrator/v7/e2/allies
export NODE_PATH=/opt/node-tools/node_modules ROOT=$1
for s in $(seq $4 $(($4 + $5 - 1))); do
  r=$(node $D/probe.cjs ww2-allies:1 $2 "{\"diff\":\"$3\",\"seed\":$s,\"sec\":1030,\"dt\":0.2,\"every\":3}" 2>&1 | python3 $D/show.py 200 | grep -E "^(win|lose|open|FATAL)" | cut -c1-60)
  echo "$s $r"
done

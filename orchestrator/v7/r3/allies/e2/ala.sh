#!/bin/bash
# Alamein-Playbook gegen ROOT ($1), Ausgabe $2
D=/home/user/Sudden-Strike/orchestrator/v7/e2/allies
export NODE_PATH=/opt/node-tools/node_modules ROOT=$1
OUT=$2; PB=${3:-$D/pb_alamein.cjs}
: > $OUT
for spec in "normal 4242" "normal 4243" "normal 4244" "easy 4242"; do
  set -- $spec
  echo "== alamein $1 seed $2" >> $OUT
  node $D/probe.cjs ww2-allies:1 $PB "{\"diff\":\"$1\",\"seed\":$2,\"sec\":1030,\"dt\":0.2,\"every\":3}" 2>&1 | python3 $D/show.py 200 | grep -E "^(==|win|lose|open|FATAL)" >> $OUT
done
echo DONE >> $OUT

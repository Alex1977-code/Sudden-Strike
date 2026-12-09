#!/bin/bash
# K2: Missionsnachweis gegen diese Arbeitskopie (ein Browser gleichzeitig, dt 0,2)
# Aufruf: mis.sh <harness-dir> <cid:idx> <playbook (Pfad)> <diff> <sec> [seeds...]
K="$(cd "$(dirname "$0")" && pwd)"; W="$(cd "$K/../../.." && pwd)"
export NODE_PATH=/opt/node-tools/node_modules ROOT=$W
D=$1; m=$2; pb=$3; df=$4; sec=$5; shift 5
for s in ${@:-4242 4243 4244}; do
  echo "== $m $(basename $pb) $df seed $s"
  node $D/probe.cjs $m $pb "{\"diff\":\"$df\",\"seed\":$s,\"sec\":$sec,\"dt\":0.2,\"every\":3}" 2>&1 | python3 $D/show.py 200 | grep -E "^(==|win|lose|open|FATAL)|KILLERS"
done

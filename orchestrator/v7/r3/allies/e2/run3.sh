#!/bin/bash
# Aufruf: run3.sh <cid:idx> <playbook> <diff> <sec> [seeds...]   (Ausgabe: je Lauf eine JSON-Zeile)
D="$(cd "$(dirname "$0")" && pwd)"
export NODE_PATH=/opt/node-tools/node_modules ROOT="$(cd "$D/../../../.." && pwd)"
m=$1; pb=$2; df=$3; sec=$4; shift 4
seeds=${@:-4242 4243 4244}
for s in $seeds; do
  echo "== $m $pb $df seed $s"
  node $D/probe.cjs $m $D/$pb "{\"diff\":\"$df\",\"seed\":$s,\"sec\":$sec,\"dt\":0.2,\"every\":3}" 2>&1 | cut -c1-${CUT:-40000}
done

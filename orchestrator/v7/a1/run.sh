#!/bin/bash
# Aufruf: run.sh <playbook> <diff> <sec> <every> [seeds...]   – Adlerhorst (ww2-allies:9), je Lauf eine JSON-Zeile; ROOT = diese Arbeitskopie
D="$(cd "$(dirname "$0")" && pwd)"
export NODE_PATH=/opt/node-tools/node_modules
export ROOT="${ROOT:-$(cd "$D/../../.." && pwd)}"
pb=$1; df=$2; sec=$3; ev=$4; shift 4
seeds=${@:-4242 4243 4244}
for s in $seeds; do
  echo "== ww2-allies:9 $pb $df seed $s"
  node $D/probe.cjs ww2-allies:9 $D/$pb "{\"diff\":\"$df\",\"seed\":$s,\"sec\":$sec,\"dt\":0.2,\"every\":$ev}" 2>&1
done

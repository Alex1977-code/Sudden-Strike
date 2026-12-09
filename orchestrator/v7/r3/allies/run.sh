#!/bin/bash
# run.sh <l3|e2> <cid:idx> <playbook> <diff> <sec> [seeds...]
W=/home/user/Sudden-Strike/.claude/worktrees/agent-a775443bdc31f5f99
export NODE_PATH=/opt/node-tools/node_modules ROOT=$W
D=$W/orchestrator/v7/r3/allies/$1; m=$2; pb=$3; df=$4; sec=$5; shift 5
for s in ${@:-4242 4243 4244}; do
  echo "== $m $pb $df seed $s"
  node $D/probe.cjs $m $D/$pb "{\"diff\":\"$df\",\"seed\":$s,\"sec\":$sec,\"dt\":0.2,\"every\":3}" 2>&1 | python3 $D/show.py 200 | grep -E "^(==|win|lose|open|FATAL)|KILLERS"
done

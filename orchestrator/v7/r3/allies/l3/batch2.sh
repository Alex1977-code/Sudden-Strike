#!/bin/bash
# Normal-Gegenprobe Arnheim, Remagen, Adlerhorst (3 Seeds), danach Normal-Durchmarsch (rush) aller sieben Missionen + Hürtgenwald
D=/home/user/Sudden-Strike/.claude/worktrees/agent-a521f1e45e6a8a6c5/orchestrator/v7/r2/l3
export NODE_PATH=/opt/node-tools/node_modules ROOT=/home/user/Sudden-Strike/.claude/worktrees/agent-a521f1e45e6a8a6c5
for m in "ww2-allies:5 pb_arnheim.cjs 1100" "ww2-allies:8 pb_remagen.cjs 1260" "ww2-allies:9 pb_adlerhorst.cjs 1620"; do
  set -- $m
  CUT=60000 $D/run3.sh $1 $2 normal $3 | python3 $D/show.py 100 | grep -E "^(win|lose|open|==)"
done > $D/log_normal_b.txt 2>&1
echo NORMAL_B_DONE >> $D/log_normal_b.txt
node $D/sim.cjs ww2-allies:0,ww2-allies:1,ww2-allies:2,ww2-allies:4,ww2-allies:5,ww2-allies:6,ww2-allies:8,ww2-allies:9 '{"diff":["normal"],"mode":["rush"],"min":20,"seeds":3,"dt":0.2,"out":"'$D'/rush_normal.jsonl"}' > $D/log_rush.txt 2>&1
echo RUSH_DONE >> $D/log_rush.txt

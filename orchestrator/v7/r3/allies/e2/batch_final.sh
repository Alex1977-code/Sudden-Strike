#!/bin/bash
# E2a Abschlussläufe (ein Browser gleichzeitig, dt 0,2): Leicht-Nachprüfung, Adlerhorst Normal, Normal-Durchmarsch, Regression t_all
D="$(cd "$(dirname "$0")" && pwd)"; R="$(cd "$D/../../../.." && pwd)"
export NODE_PATH=/opt/node-tools/node_modules ROOT="$R"
L=$D/logs
# 1) Leicht: ein Seed je geänderter Mission (R2-Leicht-Playbooks)
for m in "ww2-allies:1 pb_alamein.cjs 1030" "ww2-allies:2 pb_pegasus.cjs 900" "ww2-allies:4 pb_carentan.cjs 1400" "ww2-allies:9 pb_adlerhorst.cjs 1640"; do
  set -- $m; $D/run3.sh $1 $2 easy $3 4242 | python3 $D/show.py 200 | grep -E "^(==|win|lose|open|FATAL)"
done > $L/final_easy.txt 2>&1
echo EASY_DONE >> $L/final_easy.txt
# 2) Adlerhorst Normal (nur Fehlerbehebungen) mit dem E2a-Playbook, 3 Seeds
$D/run3.sh ww2-allies:9 pb_adlerhorst_n.cjs normal 1640 4242 4243 4244 | python3 $D/show.py 200 | grep -E "^(==|win|lose|open|FATAL)|KILLERS" > $L/final_adl_normal.txt 2>&1
echo ADL_DONE >> $L/final_adl_normal.txt
# 3) Normal-Durchmarsch (rush) der vier Missionen, 3 Seeds, frische Seite je Lauf
node $D/sim.cjs ww2-allies:1,ww2-allies:2,ww2-allies:4,ww2-allies:9 '{"diff":["normal"],"mode":["rush"],"min":20,"seeds":3,"dt":0.2,"reuse":1,"out":"'$L'/rush_normal.jsonl"}' > $L/final_rush.txt 2>&1
echo RUSH_DONE >> $L/final_rush.txt
# 4) Regression t_all gegen diese Arbeitskopie
bash $R/tools/autoplayer/reg_tall.sh 1 $L/final_tall.txt
echo ALL_DONE >> $L/final_tall.txt

#!/bin/bash
# R3 Abschlussläufe (ein Browser gleichzeitig, dt 0,2): Siegnachweise Leicht/Normal, Durchmarsch Normal, Autoplayer Omaha/Hürtgen, Regression t_all
D="$(cd "$(dirname "$0")" && pwd)"; R="$(cd "$D/../../../.." && pwd)"
export NODE_PATH=/opt/node-tools/node_modules ROOT="$R"
L=$D/logs
$D/run.sh e2 ww2-allies:1 pb_alamein_r3.cjs easy 1030 > $L/f_ala_easy.txt 2>&1
$D/run.sh e2 ww2-allies:1 pb_alamein_r3.cjs normal 1030 > $L/f_ala_normal.txt 2>&1
$D/run.sh l3 ww2-allies:2 pb_pegasus.cjs easy 900 > $L/f_peg_easy.txt 2>&1
$D/run.sh e2 ww2-allies:2 pb_pegasus_r3.cjs normal 900 > $L/f_peg_normal.txt 2>&1
$D/run.sh l3 ww2-allies:4 pb_carentan.cjs easy 1400 > $L/f_car_easy.txt 2>&1
$D/run.sh e2 ww2-allies:4 pb_carentan_n.cjs normal 1400 > $L/f_car_normal.txt 2>&1
$D/run.sh l3 ww2-allies:8 pb_remagen.cjs easy 700 > $L/f_rem_easy.txt 2>&1
node $R/tools/autoplayer/sim.cjs ww2-allies:3,ww2-allies:6 '{"diff":["easy"],"seeds":3,"dt":0.2,"min":20,"out":"'$L'/f_auto_easy.jsonl"}' > $L/f_auto_easy.txt 2>&1
node $D/e2/sim.cjs ww2-allies:1,ww2-allies:2,ww2-allies:3,ww2-allies:4,ww2-allies:6,ww2-allies:8 '{"diff":["normal"],"mode":["rush"],"min":20,"seeds":3,"dt":0.2,"reuse":1,"out":"'$L'/f_rush.jsonl"}' > $L/f_rush.txt 2>&1
bash $R/tools/autoplayer/reg_tall.sh 1 $L/f_tall.txt
echo ALL_DONE > $L/f_done

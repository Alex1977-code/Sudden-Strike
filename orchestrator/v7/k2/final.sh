#!/bin/bash
# K2 Abschlussläufe (ein Browser gleichzeitig). Aufruf: final.sh <vorher-ROOT>
# Einzeltests vorher/nachher, t_k1/t_p1, t_all ×3, Missionsnachweise Alamein/Carentan (Leicht + Normal), Durchmarsch Normal,
# Stichprobe Gazala/Adlerhorst Normal, Determinismus (zweimal derselbe Lauf), Leistung Hürtgenwald (Handy-Profil) vorher/nachher.
K="$(cd "$(dirname "$0")" && pwd)"; W="$(cd "$K/../../.." && pwd)"; V=$1; L=$K/logs
export NODE_PATH=/opt/node-tools/node_modules ROOT=$W
E2=$W/orchestrator/v7/r3/allies/e2; L3=$W/orchestrator/v7/r3/allies/l3
"$K/run_t.sh" "$V" "$L/t_k2_vorher.log"
"$K/run_t.sh" "$W" "$L/t_k2_nachher.log"
bash "$W/orchestrator/v7/k1/run_t.sh" "$W" "$L/t_k1.log"
cp /home/user/Sudden-Strike/orchestrator/v7/p1/t_p1.js "$K/_t_p1.js"; "$K/run_t.sh" "$W" "$L/t_p1.log" _t_p1.js; rm -f "$K/_t_p1.js"
"$K/mis.sh" "$E2" ww2-allies:1 "$K/pb_alamein_k2.cjs" normal 1030 > "$L/f_ala_normal.txt" 2>&1
"$K/mis.sh" "$E2" ww2-allies:1 "$E2/pb_alamein_r3.cjs" normal 1030 > "$L/f_ala_normal_r3pb.txt" 2>&1
"$K/mis.sh" "$E2" ww2-allies:1 "$E2/pb_alamein_r3.cjs" easy 1030 > "$L/f_ala_easy.txt" 2>&1
"$K/mis.sh" "$E2" ww2-allies:1 "$K/pb_alamein_k2.cjs" easy 1030 > "$L/f_ala_easy_k2pb.txt" 2>&1
"$K/mis.sh" "$E2" ww2-allies:4 "$K/pb_carentan_k2.cjs" normal 1400 > "$L/f_car_normal.txt" 2>&1
"$K/mis.sh" "$L3" ww2-allies:4 "$L3/pb_carentan.cjs" easy 1400 > "$L/f_car_easy.txt" 2>&1
# Determinismus: Sieg-Läufe ein zweites Mal
"$K/mis.sh" "$E2" ww2-allies:1 "$K/pb_alamein_k2.cjs" normal 1030 > "$L/f_ala_normal_b.txt" 2>&1
"$K/mis.sh" "$E2" ww2-allies:4 "$K/pb_carentan_k2.cjs" normal 1400 4242 > "$L/f_car_normal_b.txt" 2>&1
node "$E2/sim.cjs" ww2-allies:1,ww2-allies:4 '{"diff":["normal"],"mode":["rush"],"min":20,"seeds":3,"dt":0.2,"reuse":1,"out":"'$L'/f_rush.jsonl"}' > "$L/f_rush.txt" 2>&1
(cd "$W/orchestrator/v7/r3/axis" && ./batch.sh ww2-axis:2 pb_gazala.cjs 1300 normal 4242) > "$L/f_gazala_normal.txt" 2>&1
ROOT=$W bash "$W/orchestrator/v7/a1/run.sh" pb_adlerhorst_a1.cjs normal 1500 1 4242 > "$L/f_adler_normal.raw" 2>&1
for i in 1 2; do
  ROOT="$V" node /home/user/Sudden-Strike/orchestrator/v7/e/missionsim_e.cjs ww2-allies:6 '{"diff":["normal"],"perf":true,"min":3}' 2>&1 | grep -E "^RUN" > "$L/perf_vorher_$i.txt"
  ROOT="$W" node /home/user/Sudden-Strike/orchestrator/v7/e/missionsim_e.cjs ww2-allies:6 '{"diff":["normal"],"perf":true,"min":3}' 2>&1 | grep -E "^RUN" > "$L/perf_nachher_$i.txt"
done
: > "$L/tall.log"; bash "$W/tools/autoplayer/reg_tall.sh" 3 "$L/tall.log"
echo ALL_DONE > "$L/final_done"

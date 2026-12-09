#!/bin/bash
# Messung R3c: Playbooks je Mission x Leicht/Normal x 3 Seeds. Aufruf: final.sh <out.log> [diffs]
cd "$(dirname "$0")"
OUT=${1:-final.log}; DI=${2:-easy,normal}; : > $OUT
for m in "0 pb_emael3.cjs 1000" "1 pb_kreta.cjs 1300" "2 pb_gazala.cjs 1300" "4 pb_ardennen.cjs 1300" "5 pb_halbe.cjs 1200" "3 pb_charkow.cjs 1200"; do
  set -- $m
  ./batch.sh ww2-axis:$1 $2 $3 $DI >> $OUT 2>&1
done
echo ALL_DONE >> $OUT

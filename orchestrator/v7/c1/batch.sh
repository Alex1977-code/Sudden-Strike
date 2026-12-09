#!/bin/bash
# Aufruf: batch.sh <spec> <pb> <sec> <diffs: easy,normal> [seeds: 4242,4243,4244] [extra json]  -> eine Zeile je Lauf
cd "$(dirname "$0")"
IFS=, read -ra D <<< "$4"; IFS=, read -ra SE <<< "${5:-4242,4243,4244}"
for d in "${D[@]}"; do for s in "${SE[@]}"; do
  echo -n "$1 $d $s: "
  ./run.sh "$1" "$2" "$d" "$s" "$3" "$6" | python3 show.py | head -1
done; done

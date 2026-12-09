#!/bin/bash
# Aufruf: var.sh <spec> <pb> <diff> '<P-json>' ["seeds"] -> eine Zeile je Seed; die Variante überschreibt die Parameter P des Playbooks
# (über eine temporäre Kopie, die danach gelöscht wird)
D="$(cd "$(dirname "$0")" && pwd)"; cd "$D"
SP="$1"; PB="$2"; DF="$3"; PJ="$4"; SE="${5:-4242 4243 4244}"
TMP=$(mktemp -p "$D" var_XXXX.cjs)
python3 - "$PB" "$PJ" "$TMP" <<'PY'
import sys; s=open(sys.argv[1]).read().replace("S.P || {})", "S.P || {}, " + (sys.argv[2] or '{}') + ")", 1); open(sys.argv[3],'w').write(s)
PY
for s in $SE; do echo -n "$SP $DF $s $PJ: "; ./run.sh "$SP" "$(basename $TMP)" "$DF" $s 1200 | python3 kp.py | tr '\n' ' ' | cut -c1-330; echo; done
rm -f "$TMP"

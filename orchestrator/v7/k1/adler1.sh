#!/bin/bash
# K1: A1-Playbook Adlerhorst, ein Grad, gewählte Seeds (ROOT = diese Arbeitskopie; every 1 wie in V7-A1). Aufruf: adler1.sh <diff> <out> [seeds…]
# Kurzfassung nach <out>, Rohausgabe (JSON je Lauf, für den Determinismus-Vergleich) nach <out>.raw
D="$(cd "$(dirname "$0")" && pwd)"; A=$D/../a1; df=$1; out=$2; shift 2
"$A/run.sh" pb_adlerhorst_a1.cjs "$df" 1500 1 ${@:-4242 4243 4244} 2>&1 | tee "$out.raw" | python3 "$D/show_a1.py" > "$out"
echo DONE >> "$out"

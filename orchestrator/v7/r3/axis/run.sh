#!/bin/bash
# Aufruf: run.sh <spec> <pb> <diff> <seed> [sec] [extra json]
D="$(cd "$(dirname "$0")" && pwd)"
export ROOT="${ROOT:-$(cd "$D/../../../.." && pwd)}" NODE_PATH=/opt/node-tools/node_modules
cd "$D"
node probe_e.cjs "$1" "$2" "{\"diff\":\"$3\",\"seed\":$4,\"sec\":${5:-900},\"dt\":0.2,\"every\":3${6:+,$6}}"

#!/usr/bin/env python3
"""Determinismus-Vergleich: zwei Messreihen mit gleichen Missionen/Stufen/Seeds müssen in Ergebnis, Zeit, Verlusten,
Zielzuständen, Befehlszahl und Zustandsprüfsumme übereinstimmen. Aufruf: det.py a.jsonl b.jsonl"""
import sys, json


def load(f):
    d = {}
    for l in open(f, encoding='utf-8'):
        l = l.strip()
        if not l:
            continue
        r = json.loads(l)
        if r.get('res') == 'FATAL':
            continue
        d[(r['m'], r['diff'], r['seed'])] = tuple(r.get(k) for k in ('res', 't', 'lost', 'kills', 'objs', 'cmds', 'hash'))
    return d


a, b = load(sys.argv[1]), load(sys.argv[2])
ks = sorted(set(a) & set(b))
same = 0
for k in ks:
    if a[k] == b[k]:
        same += 1
    else:
        print('ABWEICHUNG', k, a[k], b[k])
print(f'DETERMINISMUS: {same}/{len(ks)} Läufe identisch')

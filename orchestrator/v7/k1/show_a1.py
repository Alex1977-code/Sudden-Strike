import sys, json
# K1: Kurzfassung der Adlerhorst-Läufe (probe.cjs): Ergebnis, Verluste, Ziele, Endzustand, Verursacher
for l in sys.stdin:
    l = l.strip()
    if l.startswith('=='): print(l); continue
    if not l.startswith('{'): continue
    d = json.loads(l)
    print('  ', d['res'][:40], '|', d['loss'], '|', d['obj'], '|', d['fin'], '| errs', len(d.get('errs') or []), '| nan', d.get('nan'))
    for x in d['log']:
        if 'KILLERS' in x: print('   ', x[:300])

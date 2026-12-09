import sys, json
# K1: eine Zeile je Lauf (Ergebnis, Zeit, Verluste, Ziele) + Verursacher-Zeilen (KILLERS / kp) gekürzt
for l in sys.stdin:
    l = l.strip()
    if not l.startswith('{'):
        if l.startswith('FATAL'): print(l[:300])
        continue
    try: d = json.loads(l)
    except Exception: print(l[:300]); continue
    print('  ', d.get('res', '')[:60], '| t', d.get('t'), '| loss', d.get('loss'), '| nan', d.get('nan'), '|', d.get('obj'), '| errs', len(d.get('errs') or []))
    fin = d.get('fin')
    if isinstance(fin, dict) and fin.get('kp'): print('   kp', str(fin['kp'])[:900])
    for x in d.get('log', []):
        if 'KILLERS' in x: print('   ', x[:400])

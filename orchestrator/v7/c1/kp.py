import sys, json, collections
# Auswertung einer probe_e-Ausgabe: Ergebnis, Verluste nach Verursacher (-v: Liste, -l: Lauflog)
for l in sys.stdin:
    if not l.startswith('{'):
        print(l.strip()[:300]); continue
    d = json.loads(l)
    print(d['res'][:60], d['t'], d['obj'], 'nan', d['nan'], d['errs'])
    f = d.get('fin') or {}
    kp = (f.get('kp') or '').split()
    c = collections.Counter(k.split('<')[-1] for k in kp)
    print('killer:', dict(c.most_common()))
    if '-v' in sys.argv: print('\n'.join(kp))
    if '-l' in sys.argv: print('\n'.join(d['log']))
    print({k: v for k, v in f.items() if k != 'kp'})

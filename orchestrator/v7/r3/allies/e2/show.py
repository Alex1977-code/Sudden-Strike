import sys,json
for l in sys.stdin:
    l=l.strip()
    if l.startswith('{'):
        try: d=json.loads(l)
        except Exception: print(l[:300]); continue
        print(d.get('res'),'t',d.get('t'),'loss',d.get('loss'),'nan',d.get('nan'),d.get('obj'),d.get('fin'),d.get('errs'))
        for x in d.get('log',[]): print('   ',x[:int(sys.argv[1]) if len(sys.argv)>1 else 200])
    else: print(l[:200])

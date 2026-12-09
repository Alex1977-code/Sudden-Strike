import sys, json
for l in sys.stdin:
    l = l.strip()
    if not l.startswith('{'):
        print(l[:400]); continue
    d = json.loads(l)
    print(d['res'][:70], '| t', d['t'], '|', d['obj'], '|', d['fin'], 'nan', d['nan'], d['errs'])
    if '-v' in sys.argv:
        print('\n'.join(d['log']))

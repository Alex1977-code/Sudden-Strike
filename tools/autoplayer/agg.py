#!/usr/bin/env python3
"""Auswertung der Messreihen des universellen Kommandeurs.
Aufruf: agg.py lauf.jsonl [weitere.jsonl …] [--base alt.jsonl …] [--titles titel.txt]
  --base   Vergleichsreihe (z. B. orchestrator/v7/e/raw/*.jsonl, Modus auto) → Spalte „alt“
Gibt je Mission × Stufe Siege/Läufe, Ø Verluste, Ø Zielfortschritt, Fehler/NaN aus und die Abnahme-Kennzahlen."""
import sys, json, glob, collections


def load(files, mode=None):
    rows = {}
    for pat in files:
        for f in sorted(glob.glob(pat)) or [pat]:
            try:
                for l in open(f, encoding='utf-8'):
                    l = l.strip()
                    if not l:
                        continue
                    try:
                        r = json.loads(l)
                    except Exception:
                        continue
                    if r.get('res') in (None, 'FATAL'):
                        continue
                    if mode and r.get('mode') != mode:
                        continue
                    rows[(r['m'], r['diff'], r['seed'])] = r      # spätere Zeile ersetzt frühere (Wiederholung)
            except FileNotFoundError:
                pass
    return rows


def prog(r):
    try:
        a, b = r['obj'].split('/')
        return int(a) / max(1, int(b))
    except Exception:
        return 0.0


def group(rows):
    g = collections.defaultdict(list)
    for (m, d, s), r in sorted(rows.items()):
        g[(m, d)].append(r)
    return g


def stat(rs):
    n = len(rs)
    return dict(n=n, win=sum(r['res'] == 'win' for r in rs), lose=sum(r['res'] == 'lose' for r in rs),
                loss=sum(r.get('lossPct', 0) for r in rs) / n, prog=100 * sum(prog(r) for r in rs) / n,
                err=sum(r.get('err', 0) for r in rs), nan=sum(r.get('nan', 0) for r in rs),
                objs=' '.join(r.get('obj', '?') for r in rs), hint=any(r.get('hinted') for r in rs))


def main():
    a = sys.argv[1:]
    base, titles, files = [], {}, []
    i = 0
    while i < len(a):
        if a[i] == '--base':
            base.append(a[i + 1]); i += 2
        elif a[i] == '--titles':
            for l in open(a[i + 1], encoding='utf-8'):
                p = l.strip().split(None, 1)
                if len(p) == 2:
                    titles[p[0]] = p[1]
            i += 2
        else:
            files.append(a[i]); i += 1
    new = group(load(files))
    old = group(load(base, 'auto')) if base else {}
    key = lambda m: (m.split(':')[0], int(m.split(':')[1]))
    ms = sorted({m for m, _ in new}, key=key)
    ds = [d for d in ('easy', 'normal', 'hard', 'veteran') if any(dd == d for _, dd in new)]
    dn = {'easy': 'Leicht', 'normal': 'Normal', 'hard': 'Schwer', 'veteran': 'Veteran'}
    print('| Mission | Stufe | Siege/Läufe | Niederl. | Ø Verluste % | Ø Zielfortschritt % | Ziele je Seed | Fehler/NaN | Hinweis | alt (auto): Siege · Ziel % |')
    print('|---|---|---|---|---|---|---|---|---|---|')
    tot = collections.defaultdict(collections.Counter)
    worse = collections.defaultdict(list)
    for m in ms:
        for d in ds:
            if (m, d) not in new:
                continue
            s = stat(new[(m, d)])
            o = stat(old[(m, d)]) if (m, d) in old else None
            T = tot[d]
            T['runs'] += s['n']; T['wins'] += s['win']; T['m'] += 1
            T['m2'] += s['win'] * 3 >= s['n'] * 2; T['m1'] += s['win'] >= 1
            T['err'] += s['err'] + s['nan']; T['prog'] += s['prog']; T['loss'] += s['loss']
            if o:
                T['owins'] += o['win']; T['oruns'] += o['n']; T['om2'] += o['win'] * 3 >= o['n'] * 2; T['om1'] += o['win'] >= 1
                T['oprog'] += o['prog']
                if s['prog'] + 1e-6 < o['prog']:
                    worse[d].append(m)
            print(f"| {m} {titles.get(m, '')} | {dn[d]} | **{s['win']}/{s['n']}** | {s['lose']} | {s['loss']:.0f} | {s['prog']:.0f} | {s['objs']} | {s['err']}/{s['nan']} | {'ja' if s['hint'] else '–'} | "
                  + (f"{o['win']}/{o['n']} · {o['prog']:.0f}" if o else '–') + ' |')
    print()
    for d in ds:
        T = tot[d]
        print(f"KENNZAHL {dn[d]}: Missionen {T['m']} · Siege {T['wins']}/{T['runs']} Läufe · Missionen mit ≥2/3 Siegen: {T['m2']} · mit ≥1 Sieg: {T['m1']} · "
              f"Ø Zielfortschritt {T['prog'] / max(1, T['m']):.0f} % · Ø Verluste {T['loss'] / max(1, T['m']):.0f} % · Fehler+NaN {T['err']}"
              + (f" || alt (auto): Siege {T['owins']}/{T['oruns']} · Missionen ≥2/3: {T['om2']} · ≥1: {T['om1']} · Ø Zielfortschritt {T['oprog'] / max(1, T['m']):.0f} % · "
                 f"Missionen mit geringerem Zielfortschritt als alt: {len(worse[d])} {worse[d]}" if T['oruns'] else ''))


if __name__ == '__main__':
    main()

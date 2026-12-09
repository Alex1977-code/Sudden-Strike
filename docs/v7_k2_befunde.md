# V7-K2 · E3-Befunde W2, W3, W1 (und K6 „5_veteranenaufstieg“)

Grundlage: `orchestrator/v7/e3/bericht.md`. Vorher-Stand ist `74b2c5f` (W4 schon behoben), per `git archive` ins Scratchpad entpackt
und als ROOT gesetzt. Es lief immer nur ein Browser. Werkzeuge und Rohausgaben liegen in `orchestrator/v7/k2/`:

- `t_k2.js`: Einzeltests W2, W2b, W3 über `orchestrator/v3/m1/run.cjs` (Gefecht klein, Seed 7). Aufruf: `run_t.sh <ROOT> <log>`.
- `t_vet.js`: Prüfung, ob `5_veteranenaufstieg` flattert (Aufruf `run_t.sh <ROOT> <log> t_vet.js`).
- `mis.sh`: Missionsnachweis gegen diese Arbeitskopie (dt 0,2, Seeds 4242–4244).
- `pb_alamein_k2.cjs`, `pb_carentan_k2.cjs`: angepasste Playbooks (Basis `r3/allies/e2/pb_alamein_r3.cjs`, `pb_carentan_n.cjs`).
- `final.sh` (Abschlussläufe), `perf.sh` (Leistung Hürtgenwald), `logs/` (Rohausgaben).

## Übersicht

| Befund | Lösung | Test vorher → nachher |
|---|---|---|
| W2 Räumpionier läuft durch bekannte Nachbarfelder | Planung mit dem Minenraster des Teams, nur das eigene Zielfeld ausgenommen | W2: 1–2 Auslösungen in A, Pionier tot, B ungeräumt → 0 Auslösungen, mindestens 6,1 m Abstand, B geräumt (räumen und aufnehmen) |
| W3 Neuplanungs-Spitze | Wechsel je Schritt sammeln, Einheiten nur vormerken, höchstens 8 Neuplanungen je Schritt, jede Einheit höchstens einmal | 770 Wegsuchen / 246 ms in einem Schritt (bis 26 je Einheit) → 8 je Schritt, 40 insgesamt, je Einheit 1, längster Schritt 17 ms |
| W1 Alamein/Carentan Normal 0/3 | Playbooks realistisch verbessert; Alamein zusätzlich erster Gegenstoß unterhalb von Schwer mit einem Pz IV statt zwei. `MINE_INF_PAD` bleibt 2 m | Alamein Normal 0/3 → 2/3, Carentan Normal 0/3 → 1/3 |
| K6 `5_veteranenaufstieg` | kein Spielfehler, der Test steht auf der Kippe (siehe unten) | gemeldet, nicht geändert |

## W2 · Räumpionier und bekannte Nachbarfelder

**Ursache.** `Unit.computePath` plante bei `job.type === 'clear'` mit `team = null`, also ganz ohne Minenraster.

**Lösung** (`unit.js computePath`, `gamepath.js`):

- `GamePathfinder.find(…, team, ov)` nimmt eine optionale Ersatztabelle `ov` (Map Zelle → Stufe). In diesen Zellen ersetzt sie das
  Teamraster `gMine[team]`. Sie gilt nur während der Suche, auch für Glättung und `nearestPassable`.
- `MineNav.without(team, m, reach)` berechnet die Stufen im Einflusskreis des Zielfelds `m` neu, ohne `m` selbst. Dafür nutzt sie
  `_levels()`, aus dem bisherigen `_paint()` herausgelöst; `_paint()` rechnet unverändert. Alle anderen bekannten Felder sperren wie
  sonst.
- Im Arbeitskreis des Auftrags (Arbeitsabstand + 1 m) zählen fremde Felder nur mit ihrem Auslösekreis, nicht mit dem Rand. So bleibt
  ein Zielfeld erreichbar, das im Sicherheitsrand eines Nachbarfelds liegt.
- Ist das Ziel trotzdem nur durch bekannte Felder erreichbar (dicht verlegter Gürtel), plant der Pionier wie bisher ohne Raster. Das
  vermeidet eine Endlosschleife von `_goto` am Feldrand.

**Test W2** (Aufbau wie `e3/t_e3.js`): Ein bekanntes Schützenminenfeld A liegt auf der Linie, das Ziel ist das Panzerminenfeld B dahinter.

| Lauf | vorher | nachher |
|---|---|---|
| `clearmines` | 1 Auslösung in A, Pionier tot, B offen | 0 Auslösungen, Abstand ≥ 6,1 m, B geräumt |
| `pickmines` | 2 Auslösungen, Pionier tot | 0 Auslösungen, Abstand ≥ 6,1 m, B aufgenommen |
| Marschbefehl (Kontrolle) | 0 Auslösungen, 6,3 m | unverändert |

Zusatztest **W2b**: Zielfeld B liegt 11 m neben A, die Sperrkreise überlappen. B wird in 12,75 s geräumt, 0 Auslösungen in A. Das gilt
vorher wie nachher; der Test sichert ab, dass die Ausnahme Ziele am Rand nicht unerreichbar macht.

## W3 · Neuplanungen bündeln

**Ursache.** `MineNav._set` rief je neu bekanntem Feld und Team sofort `game.onObstacleAdded` auf. Jede Einheit, deren Weg das Feld
kreuzte, plante sofort per A* neu, und zwar einmal je Feld. Dabei plante sie mit `u.type.vehicle` statt `'heavy'`, ohne `u.radius`
und auch Räumpioniere mit Teamraster, also abweichend von `computePath`.

**Lösung** (`game.js`, `gamepath.js`, `unit.js`):

- `MineNav._set` sammelt die Kreise neu bekannter Felder je Team. Am Ende von `sync()` meldet es sie in einem Aufruf
  `game.markRepath(kreise, false, team)`.
- `markRepath` prüft jede Einheit einmal gegen alle Kreise. Betroffene Einheiten werden nur vorgemerkt (`u._repath`) und an die
  Warteschlange `game.repathQ` angehängt, jede höchstens einmal. Die Reihenfolge folgt `g.units`, ist also deterministisch.
- `game.flushRepaths()` läuft in `stepSim` direkt nach `mineNav.sync()`. Es plant höchstens `REPATH_STEP = 8` Einheiten je Schritt
  über `u.computePath(ziel)` neu, also mit Fahrzeugbreite, `'heavy'` und Räumauftrag. Der Rest folgt in den nächsten Schritten.
  `computePath` löscht die Vormerkung; eine Einheit, die inzwischen selbst neu geplant hat, wird übersprungen.
- `onObstacleAdded` (Wracks, Panzersperren, Brücken) läuft jetzt über denselben Weg.
- Auf Online-Clients (`net.isClient`) merkt `markRepath` nichts vor, denn sie simulieren nicht.

**Test W3** (Szenario aus `e3/t_perf.js`): 60 Felder werden in einem Schritt bekannt, 16 Sherman und 24 Schützen haben einen Weg durch
den Gürtel.

| | vorher | nachher |
|---|---|---|
| Wegsuchen im Aufdeck-Schritt | 770 | 8 |
| Zeit des Aufdeck-Schritts (PC, swiftshader) | 246 ms (E3: 190 ms) | 17 ms; danach 8–13 ms, 4 Schritte lang |
| Wegsuchen je Einheit und Schritt, höchstens | 26 | 1 |
| Wegsuchen insgesamt (10 Schritte) | 770 | 40 (genau eine je Einheit) |
| Wege durch Auslösekreise danach | 0 | 0 |

Mit 8 je Schritt sind 40 Einheiten nach 5 Bildern (etwa 0,1–0,2 s) umgeplant. Ein Sherman kostet mit Fahrzeugbreite etwa 1,3 ms, ein
Schütze etwa 0,6 ms.

## W1 · Alamein und Carentan Normal

**Prüfung nach W2/W3.** Mit dem R3-Playbook blieb es bei 0/3, sowohl in Alamein als auch in Carentan.

**`MINE_INF_PAD` = 1 m** (gemessen): Alamein 0/3, Carentan 0/3. Ohne Pad, also mit der alten Sperre: Alamein 1/3, aber mit einem anderen
Sieg-Seed (4243 statt 4242). Beide Missionen sind auf Normal sehr streuend. Die Sperre ist nicht die einzige Ursache.

Mit 1 m Pad liegt der freie Zellmittelpunkt bei mindestens 5,5 m. Geglättete Wege schneiden Zellen bis 1,4 m neben der Mitte, also bis
4,1 m und damit innerhalb des Auslöseradius von 4,5 m. Bekannte Schützenminen würden wieder ausgelöst. **Das Pad bleibt deshalb 2 m**,
Test M besteht weiter.

**Carentan** (`pb_carentan_k2.cjs`). Auf 4242 eroberte die Truppe zwei Zonen und stand dann ab 273 s still, bis das Zeitlimit ablief.
Ursache war die Sprunglogik des Playbooks bei kleinen Restgruppen: Die Vorderleute warten, der Sprungpunkt der Mitte fällt auf sie
selbst zurück. Der Weg zur Zone war frei; das habe ich per `find` mit und ohne Team geprüft.

Neu, so wie ein Spieler handelt, der seine Gruppe stehen sieht: Rührt sich die Gruppenmitte 40 s kaum (< 6 m) und ist kein Feind zu
sehen, geht jeder Kämpfer in Angriffsbewegung direkt auf die aktuelle Zone.

Ergebnis: **1/3** (4242 Sieg 862 s, zweimal gerechnet, identisch). Die Mission habe ich nicht geändert.

**Alamein** (`pb_alamein_k2.cjs`). Die Schützen bekamen Sammelpunkte mitten in den gemeldeten Gassenminen. Die Wegsuche schob sie an
den Rand der Sperrkreise. Dort ballten sie sich vor der Dünen-Pak und im Sperrfeuer (`artilleryOnCluster`).

Neu, wie ein Spieler, der die Minen auf der Karte sieht:

- Sammelpunkte nur außerhalb bekannter Felder, mit mindestens 6 m Abstand zueinander.
- Erkannte Pak/Flak in der Nähe der Schützen bekommen bei der Artillerie Vorrang.
- Nebel zwischen Pak und Schützen, wie im Briefing verlangt („Haltet die Pak mit Rauch und Artillerie nieder“).

Das allein reichte nicht. Mit dem neuen Playbook kam ich auf 0/3 (4242–4244) und auf 4245–4248 auf 1/4. Verloren gehen die Panzer an
den Pz IV hinter dem Westgürtel. Varianten wie „Panzer warten vor dem Westgürtel“ und „Artillerie auf Pz IV“ brachten 0/3.

**Mission (Alamein), nur unterhalb von Schwer.** Der erste Gegenstoß bei 150 s bringt jetzt einen Pz IV statt zwei,
`byDiff(g, { easy: 1, normal: 1, hard: 2 })`. Schwer und Veteran bleiben unverändert. Leicht bekommt dieselbe Erleichterung, damit
Leicht nicht schwerer ist als Normal (vgl. W4). Briefing und Funk sprechen allgemein von „Panzern“ und passen weiter.

| Lauf | Ergebnis |
|---|---|
| Alamein Normal, `pb_alamein_k2` | **2/3** (4243 Sieg 321 s, 4244 Sieg 412 s); zweimal gerechnet, identisch |
| Alamein Normal, altes R3-Playbook (Kontrolle) | 0/3 |
| Alamein Leicht, `pb_alamein_k2` | **2/3** (4243 Sieg 436 s, 4244 Sieg 676 s) |
| Alamein Leicht, altes R3-Playbook | 1/3 (4242). Der R3-Leicht-Nachweis gilt jetzt mit dem K2-Playbook |
| Carentan Normal, `pb_carentan_k2` | **1/3** (4242 Sieg 862 s) |
| Carentan Leicht, `l3/pb_carentan` | **3/3** (508 / 519 / 530 s) |
| Durchmarsch Normal (`e2/sim.cjs rush`) | Alamein 3× Niederlage (bei 104–112 s), Carentan 3× Niederlage (100 % Verluste) |

`docs/v7_r3_allies.md` nennt für Alamein Normal und Leicht noch das R3-Playbook. Maßgeblich ist jetzt `orchestrator/v7/k2/pb_alamein_k2.cjs`.

## K6 · `5_veteranenaufstieg`

`t_vet.js` spielt das Szenario 16-mal, jeweils nach einer anderen Zahl von Leerlaufschritten. So ändert sich der Zustand von `g.rng`,
wie es auch die Echtzeitbilder vor dem Test in `run.cjs` tun. Ergebnis: 1 bis 6 Abschüsse, in 1 von 16 Läufen unter Stufe 1 (Test
gescheitert).

Ursache: Die Geometrie des Tests liegt genau an der Grenze. Ein niedergehaltener Schütze (`supp ≥ 50`, ohne Deckung, `conceal 0,3`) ist
nur bis 38 m · 0,865 · 0,85 ≈ 27,9 m zu sehen. Die äußeren Ziele stehen 26,7–27,5 m vom Leopard entfernt. Werden sie niedergehalten,
verschwinden sie aus der Sicht, und der Leopard schweigt, bis sie sich erholen. Wie viele Abschüsse in 30 s gelingen, hängt deshalb
vom Zufallsstrom ab.

Das Spiel selbst ist bei gleichem Zustand deterministisch. Die Tarnung niedergehaltener Infanterie ist gewollt (V3-M2). **Es ist kein
Spielfehler, nur der Test.**

Vorschlag für `orchestrator/v3/m1/t_all.js:143–148`: Ziele näher stellen (etwa 18 m) oder vor dem Test einen festen Zustand setzen,
und das Fenster auf 45 s verlängern. Den Test habe ich nicht geändert.

## Abnahme

| Prüfung | Ergebnis |
|---|---|
| `t_k2` vorher / nachher | W2 FAIL, W3 FAIL → W2, W2b, W3 PASS, ERRORS 0 |
| `t_k1` (`k1/run_t.sh`) | 6/6, ERRORS 0 |
| `t_p1` | 7/7, ERRORS 0 |
| `t_all`, 3 Läufe hintereinander | 32/32, 32/32, 32/32; ERRORS 0, WARNINGS 0 |
| Gazala Normal 4242 (`r3/axis/batch.sh`) | Sieg 194 s (R3/E3: 207 s), alle Ziele erfüllt |
| Adlerhorst Normal 4242 (`a1/run.sh pb_adlerhorst_a1.cjs`) | Sieg 1156 s, errs 0, NaN 0 (identisch mit K1/E3) |
| Determinismus | Alamein Normal 4242–4244 und Carentan Normal 4242 je zweimal gerechnet, Ergebnisse identisch |
| Leistung Hürtgenwald (`missionsim_e`, perf, Normal, auto + rush), 3 Paare abwechselnd | Schrittzeit vorher 2,37–2,74 ms (Mittel 2,52), nachher 2,37–2,84 ms (Mittel 2,53); Spitze vorher bis 122 ms, nachher bis 103 ms. Kein Unterschied über das Rauschen hinaus |
| `node --check` | grün (`game.js`, `gamepath.js`, `unit.js`, `a2_alamein.js`, Playbooks, Tests) |
| Seitenfehler/NaN | 0 in allen Läufen |

Ein erster Leistungslauf in `final.sh` lief parallel zu Last auf der Maschine (3,0–4,3 ms in beiden Ständen) und ist nicht
aussagekräftig. Maßgeblich sind die abwechselnden Läufe `perf_b_*`.

## Offene Punkte

- Alamein Normal bleibt streuend: Mit dem K2-Playbook gewinnen 2 von 3 Referenz-Seeds. Mit dem alten Playbook gewinnt keiner.
- Carentan Normal hat genau den einen nötigen Sieg (4242). 4243 und 4244 scheitern an hohen Verlusten auf dem Weg zum Marktplatz.
- `docs/v7_r3_allies.md` müsste auf die K2-Playbooks verweisen.
- E3-K2 (Auftrag mit Ziel im bekannten Feld ruft `_goto` je Bild) betrifft Räumpioniere nicht mehr: Sie haben jetzt die Rückfallebene
  ohne Raster. Für Bergen, Besetzen, Bauen und Sprengen ist der Punkt weiter offen.

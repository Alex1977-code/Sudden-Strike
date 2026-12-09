# V7-P1 · Wegsuche: Bauwerke geben Zellen frei, Minenfelder nur für die Seite, die sie kennt

Zwei Fehler im Spielkern (Fund aus V7-E2a, `docs/v7_e2_allies.md`, Abschnitt Engine-Fund). Werkzeuge, Testskript, angepasstes
Playbook und Rohausgaben: `orchestrator/v7/p1/` im Hauptrepo (gitignored). Vergleichsstand „vorher“ = Commit `a2bdff1`
(per `git archive` entpackt, ROOT umgestellt). Ein Browser gleichzeitig.

## Ursachen

1. **Bauwerke geben ihre Rasterzellen nie frei.** `game.spawn` sperrt für jedes Bauwerk ohne `noBlock` per
   `terrain.blockCircle(x, z, max(2, 0,8·Radius))` Zellen in `gBlocked`/`gHard`. `removeUnit` (Tod, `logi.removeBuilding`,
   Räumen, `vanish`) machte nichts davon rückgängig. Zerstörte Bunker, MG-Nester, Sperren, Draht und geräumte Minenfelder blieben
   für die Wegsuche Hindernisse (El Alamein: Panzer fuhren um das Gürtelende statt durch die geräumte Gasse). Ein blindes
   `blockCircle(…, 0)` geht nicht: Es würde Hang-, Haus-, Wrack- und Nachbarbauwerkszellen mit freigeben.
2. **Verdeckte Minenfelder sperren die Wegsuche aller.** Dieselbe Sperre galt auch für Minen-Bauwerke (`build.mines`). Das Raster
   ist gemeinsam für beide Seiten. Eigene Einheiten fuhren so um noch unentdeckte gegnerische Minen herum: Informationsleck.
   Prüfung: `Pathfinder`/`GamePathfinder` kennen Sperren nur je Bewegungsart (Fahrzeug/Infanterie, Wasser, schwer), nicht je Seite.
   Auch das Abstandsfeld (`clr`) ist gemeinsam.
3. (Beim Test gefunden) `logistics.mineTick` setzte `m.seenBy[u.side]` erst **nach** dem Schaden. Stieg die Besatzung dabei aus,
   war `u.side` schon `'N'`, und das Opfer-Team erfuhr nichts vom Minenfeld. Das ist nicht deterministisch sichtbar, aber ein
   echter Fehler.

## Lösung

**Bauwerke (terrain.js).** `stampStruct(x, z, r)` sperrt genau wie `blockCircle(x, z, r, 1)` (gleiche Zellwahl), zählt aber je
Zelle die lebenden Bauwerke (`sCntB` Zellmitte im Kreis, `sCntH` nur Rand) und merkt sich beim ersten Bauwerk den Zellwert darunter
(`sPrevB`/`sPrevH`). `releaseStruct` zählt herunter. Erst wenn kein anderes Bauwerk die Zelle mehr sperrt, stellt es den Wert darunter
wieder her. So bleiben Hänge, Häuser, Wracks (3) und Nachbarbauwerke gesperrt, Wasser (`gWater`) wird nicht angefasst. Spätere
`blockRect`/`blockCircle` auf belegten Zellen (z. B. ein Wrack auf einem Bunker) pflegen den Wert darunter über `_under` nach.
Panzersperren-/Drahtzellen (4/5) unter einem Bauwerk werden danach über `logi.rebuildTraps()` neu eingetragen. `game.spawn` merkt sich den
Stempel (`u._navStamp`), `game.removeUnit` gibt ihn frei. Das ist der zentrale Punkt für Tod, Räumen und Entfernen. Häuser
(`blockRect`) bleiben als Trümmer gesperrt, wie bisher. Das Abstandsfeld gleicht sich über die vorhandene Schattenkopie
(`syncField`) selbst ab.

**Minenfelder (gamepath.js `MineNav`).** Minen-Bauwerke, die eine Mission ohne `noBlock` setzt (`fort('ww2_mines_at')`,
`missionkit.minefield`, …), sperren das gemeinsame Raster nicht mehr. Stattdessen führt `MineNav` je Team ein Uint8-Zusatzraster
`terrain.gMine[team]`. Es gibt höchstens zwei Raster der Größe gw², und sie entstehen erst, wenn es solche Minen gibt. Kein
zweites Abstandsfeld, keine Kopie des Rasters je Spieler. Werte:

- 0: frei
- 1: für Fahrzeuge gesperrt (Zellmitte näher als Auslöseradius + 3,5 m bei Panzerminen bzw. + 1 m bei Schützenminen, die Fahrzeugen
  nur ¼ schaden). Den Rand braucht es, weil geglättete Wegstücke Zellen bis 1,4 m neben der Mitte schneiden und dazu Lenkabweichung
  und Gedränge kommen. Vorher hielten Sperre und Abstandsfeld Fahrzeuge ähnlich weit weg.
- 2: für alle gesperrt (Zellmitte ≤ max(2, 0,8·Radius), genau die frühere Sperre)

Ein Team kennt ein Feld, wenn es ihm gehört oder `seenBy[team]` gilt: Aufklärung durch Pioniere oder Aufklärer
(`logistics.detectMines`), Auslösung (`mineTick`) oder Missionsskript. `MineNav.sync()` läuft in jedem Simulationsschritt nach
`updateVision`. Sie vergleicht je Feld eine 2-Bit-Maske und malt nur bei einem Wechsel den Einflusskreis neu: Maximum über alle
bekannten Felder des Teams, deterministisch aus dem Spielzustand. Wird ein Feld einem Team neu bekannt, planen dessen Einheiten mit Weg
hindurch neu (`onObstacleAdded(…, team)`). `GamePathfinder.find(…, team)` blendet das Raster des Teams für die Dauer der Suche in
`passable` ein. Das gilt auch für den Glättungstest und den Pfadfinder für schwere Fahrzeuge. Bewegung, Grundflächentest und
`passable` außerhalb von `find` bleiben unverändert: Minen sind kein körperliches Hindernis. `unit.computePath` übergibt `this.side`.
Pioniere mit Räumauftrag (`job.type === 'clear'`) planen ohne Minenraster und erreichen so die Feldmitte. Vorher hing der
`clearmines`-Befehl an Missionsminen, weil die Mitte gesperrt war. Ohne `team` (Missionsskripte, Kommandeur-Planung) spielen Minen
keine Rolle.

**Annahmen:**

- Gelegte bzw. gebaute Minen der Spieler (`noBlock`: Logistik-Bau, `laymines`, Afghanistan-`fort`, Tutorial) wirkten nie auf die
  Wegsuche und bleiben so.
- Neutrale Felder (Seite N) gelten für beide Teams als bekannt (wie `seenBy` bei N).
- Infanterie meidet bekannte Panzerminenfelder weiter mit der alten Sperre, obwohl Panzerminen sie nicht auslösen (kleinste
  Verhaltensänderung).
- Zerstörte Häuser bleiben Trümmer-Hindernis.
- Die Afghanistan-`fort` mit `noBlock: true` ist eine Designentscheidung von Anfang an, kein Behelf für diesen Fehler, und bleibt.

**Missionen.** `a2_alamein.js`: Den Behelf E2a habe ich entfernt (`this.belt`, `_navFree`, `blockCircle` in `update`), weil der Kern
die geräumte Gasse jetzt selbst freigibt. Die grep-Suche nach `blockCircle|blockRect|gBlocked|gHard|_navFree|noBlock|rebuildTraps`
in `js/missions` und `js/game/missionkit.js` fand keinen weiteren Behelf für dieses Problem. Omaha und Hürtgenwald (`clearByEngineers`)
profitieren ohne Änderung.

## Geänderte Dateien

| Datei | Änderung |
|---|---|
| `js/engine/terrain.js` | `stampStruct`/`releaseStruct`/`_structCells`/`_under`, Nachführen in `blockCircle`/`blockRect` |
| `js/game/gamepath.js` | `passable` mit Minenraster während `find`, `find(…, team)`, neue Klasse `MineNav` |
| `js/game/game.js` | `spawn`: Minen → `mineNav.add`, sonst `stampStruct`; `removeUnit`: Freigabe; `onObstacleAdded(…, team)`; `stepSim`: `mineNav.sync()` |
| `js/game/unit.js` | `computePath` übergibt die Seite (nicht bei Pionieren mit Räumauftrag) |
| `js/game/logistics.js` | `mineTick`: Opfer-Seite vor dem Schaden merken |
| `js/missions/ww2_allies/a2_alamein.js` | Behelf E2a entfernt |

`node --check` ist für alle sechs Dateien grün.

## Tests

**Eigene Tests A–D** (`orchestrator/v7/p1/t_p1.js`, über `orchestrator/v3/m1/run.cjs`, Gefecht klein Seed 7, Shim
`tools/autoplayer/route_shim.cjs`). Nachher 7/7, zweimal hintereinander gleich, ERRORS 0. Gegenprobe mit dem Vorher-Stand
(ROOT = `a2bdff1`): 0/7.

| Test | Nachher | Vorher (Gegenprobe) |
|---|---|---|
| A: Wand aus 7 Bunkern, mittlere 3 zerstört, Sherman fährt durch | Weg seitlich 0 m, Querung 1 m neben der Mitte, Ziel erreicht | Umweg 22,8 m um das Wandende (Querung 22,4 m seitlich) |
| A2: nach Zerstörung aller Bunker ist das Raster wie vorher | 0 abweichende Zellen | 74 Zellen bleiben gesperrt |
| A3: Bunker halb über Hauskante, MG-Nest halb über Bunker; Bunker zerstört | Hauszellen und MG-Nest-Zellen bleiben gesperrt, danach 0 Abweichung | 3 Zellen bleiben gesperrt |
| B: bekannter Gürtel (9 Panzerminenfelder, 8 m Abstand); Pionier räumt 3 Felder per `clearmines`, Sherman fährt | Vorher Umweg 40,8 m, nach Räumen (34 s) Querung 1 m neben der Gassenmitte, 0 Auslösungen | Pionier erreicht die Mitte nicht (nichts geräumt), Umweg 53 m |
| C: unentdecktes Feld der Gegenseite auf direktem Weg | Weg geht mitten hindurch (0 m), Panzer 1 löst aus, Feld danach bekannt; Panzer 2 plant 8,2 m vorbei, fährt ≥ 8,3 m vorbei, 0 Auslösungen; Infanterie plant 4,3 m vorbei | Weg weicht dem unbekannten Feld 8,5 m aus (Leck), nichts ausgelöst |
| D: Gegner-KI (Pz IV + Schütze, `attackMove`) über das eigene Feld | KI-Weg 8,3 m Abstand, Fahrt min. 7,8 m, Schütze 5 m, Ziel erreicht; der Weg der Gegenseite führt mitten hindurch (unbekannt) | KI meidet auch (8,7 m), aber auch die Gegenseite (Leck) |
| D2: Feld geräumt → Teamraster leer, Weg wieder direkt | 0 Restzellen, 0 m | gesperrt |

**Regression t_all** (`tools/autoplayer/reg_tall.sh 2`): 32/32, ERRORS 0, WARNINGS 0 in beiden Läufen.

**Determinismus:** Alamein Normal Seed 4242 mit `probe.cjs` zweimal gerechnet, das JSON ist bytegleich (md5 gleich). t_all und A–D
lieferten in beiden Läufen dasselbe Ergebnis. `run.cjs` rechnet nicht im Sim-Zufallsstrom, deshalb ist dort Gleichheit der Zeilen
nicht garantiert. Der Fehler aus Punkt 3 der Ursachen fiel genau so auf.

**Leistung (Handy-Profil, `missionsim_e.cjs` `perf: true`):** Hürtgenwald Normal (viele Minen, Draht, Höcker), 3 Spielminuten,
4× CPU-Drossel, dt 1/60, Ø ms je Simulationsschritt:

| | Lauf 1 | Lauf 2 |
|---|---|---|
| vorher | 3,33 | 3,45 |
| nachher | 3,12 | 3,58 |

Kein messbarer Unterschied. `MineNav.sync` prüft je Schritt nur eine 2-Bit-Maske je Minenfeld. `passable` braucht einen
zusätzlichen Array-Zugriff, nur während `find`.

## El Alamein (Playbooks, dt 0,2, `probe.cjs`)

| Stand / Playbook | Normal 4242 / 4243 / 4244 | Leicht 4242 | Normal 4242–4261 |
|---|---|---|---|
| vorher, `pb_alamein.cjs` (E2a) | Sieg / Sieg / – (2/3) | Sieg | **4/20** |
| nachher, `pb_alamein.cjs` (E2a, unverändert) | – / – / – (0/3, Niederlage nach 78–241 s) | – (75 s) | 0/10 (4242–4251) |
| nachher, `pb_alamein_p1.cjs` (angepasst) | – / – / – (0/3) | **Sieg 489 s** | 0/20 (mit einer Zwischenfassung der Fahrzeugsperre 2/10) |
| Kontrolle nachher, alle Minen den Briten von Anfang an bekannt | | | 1/20 |
| Kontrolle: nur Fix 1 (Minen sperren wie früher für alle, werden aber freigegeben) | | | 1/20 |

**Abnahmekriterium „Normal ≥ 2/3 auf 4242–4244“ ist nicht erreicht.** Befund:

- Das E2a-Playbook lebte vom Leck. Es schickt die Panzer per Angriffsbewegung auf sichtbare Feinde jenseits des Gürtels. Vorher
  umfuhr die Wegsuche die noch unsichtbaren Felder von selbst. Jetzt fahren die Panzer, wie im Briefing angekündigt („Wer querfeldein
  durch die Teufelsgärten fährt, verliert Ketten und Besatzung“), in den Gürtel und verlieren nach 78–241 s.
- `pb_alamein_p1.cjs` spielt wie ein Spieler, der Briefing und Karte kennt:
  - keine Ziele jenseits eines ungeräumten Gürtels,
  - Gürtel nur durch die Gasse queren,
  - zwischen den Gürteln folgen die Panzer den Schützen, damit ausgelöste Schützenminen danach umfahren werden.

  Damit wird Leicht 4242 wieder gewonnen (Leicht 4242–4247 mit einer Zwischenfassung: 2/6, vorher 3/6). Weitere Versuche brachten nichts: Sapper voraus, Panzer hinten halten, keine Jagd auf Pak.
- Die Mission ist auf Normal mit allen Playbooks stark vom Zufall abhängig. Schon vorher gewann das E2a-Playbook nur 4/20 Seeds
  (4242–4261); die 2/3 auf 4242–4244 war Glück. Auch die beiden Kontrollen (nur Fix 1; Minen von Anfang an bekannt) liegen bei 1/20, das angepasste Playbook bei 0/20.
  Mit 20 Seeds lässt sich kein Unterschied sicher von Rauschen trennen. Der Wegfall des Lecks macht Normal tendenziell schwerer,
  weil die Panzer verdeckte Schützenminen jetzt auslösen.
- **Offen (Missions-/Balance-Arbeit, nicht Teil von P1):** Alamein Normal unter ehrlicher Minenwegsuche neu abstimmen. Möglich wäre
  z. B., den Gürtelverlauf für die Briten als bekannt zu markieren (`seenBy.UA` für die Gürtelfelder, dann aber auch sichtbar) oder
  den Gegenstoß abzuschwächen. Ich habe beides bewusst nicht gemacht, weil P1 nur die zwei Kernfehler beheben soll.

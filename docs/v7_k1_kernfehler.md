# V7-K1 · Kernfehler aus den Missionsläufen

Gemeldet in `docs/v7_r3_allies.md`, `docs/v7_r3_axis.md` und `docs/v7_a1_adlerhorst.md`. Jeder Punkt wurde erst nachgeprüft, geändert
wurde nur, was sich bestätigt hat. Vorher-Stand: `b952f7f`, per `git archive` entpackt, ROOT umgestellt. Es lief immer nur ein Browser.
Werkzeuge und Rohausgaben liegen in `orchestrator/v7/k1/`:

- `t_k1.js`: Einzeltests M, A, G, B, K, C über `orchestrator/v3/m1/run.cjs` (Gefecht klein, Seed 7), Aufruf mit `run_t.sh <ROOT> <log>`.
- `adler1.sh`: A1-Playbook Adlerhorst, `every 1` wie in V7-A1.
- `stich.sh`: Stichprobe.
- `nacht_scan.cjs`: Nachtmissionen.
- `final.sh`, `extra.sh`: Abschlussläufe.
- `logs/`: Rohausgaben.

## Übersicht

| Punkt | bestätigt | behoben | Test vorher → nachher |
|---|---|---|---|
| 1 Bekannte Schützenminen werden ausgelöst | ja | ja | M: 3 Auslösungen, kleinster Abstand 4,1 m → 0 Auslösungen, mindestens 6,0 m |
| 2 Verlassenes Gerät zählt als lebender Gegner | ja, teilweise | ja | A: verlassene Flak zählt 1 → 0, bei Wiederbesetzung durch die KI 1, nach Übernahme durch den Spieler 0 |
| 3 KI besetzt Schutz-/Zivilhäuser | ja | ja | G: Schutzhaus gewählt (5 von 5 Fällen) → in 0 von 4 Fällen gewählt; ein normales Haus wird weiter besetzt |
| 4 Fernglas wirkt nachts unvermindert | ja | ja, aber nur schwach: 92,5 % statt 50–60 % (siehe unten) | B: nachts 80 m wie am Tag → 74 m; unter Leuchtrakete 80 m |
| 5 Verlustprotokoll zeigt „?“ | ja | ja | K: „ohne type“ → `mine_ap`/Schützenmine, `mine_at`/Panzermine, `artillery`/Artillerie |
| 6 Geballte Ladung tötet eigene Pioniere | **nein** | keine Änderung | C: 0 eigener Schaden vorher wie nachher |

Einzeltests `t_k1.js`: vorher **1/6** (nur C besteht, weil der Fehler dort nicht vorliegt), nachher **6/6**. Nachher habe ich zweimal
gerechnet, beide Male 6/6 mit ERRORS 0.

## 1 · Bekannte Schützenminen

**Ursache.** `logistics.mineTick` löst bei Abstand ≤ 0,9 · Radius aus, das sind 4,5 m bei Radius 5. Die Infanteriesperre von `MineNav`
(`gamepath.js mineRadii`) reichte nur bis max(2, 0,8 · Radius), also 4 m. Geglättete Wege und Ausweichen im Trupp führen Schützen deshalb in den Ring
zwischen 4 und 4,5 m.

**Lösung.** Felder, die Infanterie auslösen, sperren Infanterie jetzt bis Auslöseradius + `MINE_INF_PAD` (2 m). Bei Radius 5 sind das
6,5 m. Das gilt für Schützenminen und für Minenfelder ohne Minenart. Fahrzeuge werden mindestens genauso weit gesperrt: bei
Schützenminen max(6,5; 4,5 + 1), bei Panzerminen und Feldern ohne Art wie bisher Auslöseradius + 3,5 m. Panzerminen lösen bei
Infanterie nicht aus; dort bleibt die alte Infanteriesperre (0,8 · Radius). Das war schon die P1-Annahme, also die kleinste
Verhaltensänderung.

**Test M.** Ein bekanntes Feld mit Schützenminen (RU, `seenBy.UA`) liegt 0, 2,5 und 4,5 m neben der geraden Linie. Ein Trupp aus vier
Schützen geht daran vorbei, danach ein Sherman.

| | Schützen: Auslösungen (0 / 2,5 / 4,5 m) | Schützen: kleinster Abstand | angekommen | Sherman: Auslösungen |
|---|---|---|---|---|
| vorher | 2 / 1 / 0 | 4,1 / 4,6 / 5,1 m | 4 / 3 / 4 | 0 |
| nachher | 0 / 0 / 0 | 6,0 / 6,3 / 6,8 m | 4 / 4 / 4 | 0 |

## 2 · Verlassene Geschütze und Fahrzeuge

**Prüfung der Zählstellen.**

- `g.countTag` und `g.byTag` schlossen verlassenes Gerät (`!u.abandoned`) schon seit V6-A aus.
- Die Skirmish-Vernichtung zählt über `hasCombatUnits(p)` nach `owner`. Verlassenes Gerät hat `owner = null`, die Zählung war also korrekt.
  Test A prüft das mit.
- Weiter gezählt wurde verlassenes Gerät in `missionkit` (`trig` mit `killed: tag` und Einheitenlisten `tag:…`) und in eigenen
  Missionsfiltern der Form `u.alive && u.tags.has(…)`. Betroffen sind Geschütze und Fahrzeuge, zum Beispiel Pandschir „flak“,
  Krynky „arty“ und Adlerhorst vor A1.

Ein Geschütz, dessen Bedienung ausgestiegen war, ließ ein Ziel deshalb hängen.

**Lösung** (`logistics.js` `restTags`/`wakeTags`).

- Steigt die Besatzung aus (`bailOut`), ruhen die Tags in `u._abTags`, und `u.tags` ist leer. Für jeden Zähler gilt das Gerät dann
  als ausgeschaltet, ohne dass Missionen geändert werden müssen.
- Besetzt die eigene Seite es wieder (`takeOver` mit gleicher Seite wie `prevSide`), kommen die Tags zurück.
- Übernimmt die Gegenseite, verfallen die Tags. Das entspricht dem bisherigen `onCaptured`. Das Gerät zählt dann für den neuen Besitzer.
- Der Speicherstand-Abgleich (`savegame._fixCargo`) macht dasselbe.
- Annahme: Das gilt nur für Gerät von KI-Spielern oder ohne Besitzer. Markierungen menschlicher Spieler, etwa Schutzziele, bleiben
  unverändert. Im Kampagnenmodus steigen Schutzziele ohnehin nie von selbst aus.

**Adlerhorst.** Der missionslokale Behelf `!u.abandoned` im Filter ist ersetzt durch `g.countTag('radar') + g.countTag('flak')`.

**Test A.** Flak37 (KI, Tags `flak`, `gar`) mit dem Missionsmuster `units.filter(u => u.alive && u.tags.has('flak'))`:

| | aktiv | verlassen | KI besetzt wieder | Spieler übernimmt (Gegner-Zähler) | KI nur mit verlassenem Gerät: Kampfeinheiten |
|---|---|---|---|---|---|
| vorher | 1 | **1** | 1 | 0 | nein |
| nachher | 1 | **0** | 1 (Tags zurück) | 0 (Seite UA) | nein |

## 3 · Missions-KI besetzt Schutzhäuser

**Ursache.** `MissionAI._garrisonNear` prüfte nur `canGarrison`, also Denkmäler ohne Inneres. Ein Schutzkennzeichen gab es nicht.

**Lösung.**

- In `garrison.js` prüft `shelteredHouse(h)`, ob ein Haus geschützt ist. Das trifft zu bei Feature-Kennzeichen `protect` oder `civil` (in
  `terrain.js` nach `houseDef` übernommen), bei Haus-Tag `protect` oder `civil` und wenn Zivilisten darin sind (`type.civilian` oder Tag
  `civil`).
- `_garrisonNear` überspringt solche Häuser. Spielerbefehle bleiben frei.
- Adlerhorst: Die vier Häftlingsbaracken tragen jetzt `protect: true`. `defendZone(…, garrison: 0)` für die Lagerwachen bleibt; die
  Wachen beziehen weiter Deckung draußen.
- Zivilisten: Das Spiel hat derzeit keine zivilen Einheitentypen. Die Prüfung greift, sobald eine Mission welche einsetzt. An der
  Zielwahl ändert sich nichts; Zivilisten bleiben nie Ziel.
- Nicht geändert: die Gefechts-KI (`js/skirmish/ai.js runGarrison`). Sie liegt außerhalb des Auftrags, und keine Gefechtskarte setzt
  diese Kennzeichen.

**Test G.** Ein KI-Schütze steht neben einem Haus, das von dort die nächste Hausmitte ist. Gefragt ist, ob `_garrisonNear` genau dieses
Haus wählt und ob der Schütze es betritt.

- Vorher: In allen 5 Fällen gewählt und betreten (ohne Kennzeichen, `protect`, `civil`, Tag `protect`, Zivilist darin).
- Nachher: ohne Kennzeichen gewählt und betreten, in den 4 geschützten Fällen nicht gewählt. Die KI geht stattdessen ins nächste
  ungeschützte Haus.

## 4 · Fernglas nachts

**Ursache.** `sightOf` mindert die Grundsicht nachts um bis zu 30 % (`weather.sightMul`). Die Fernglasreichweite
`type.observer.range` wurde dagegen in `updateVision` (Erkennung) und `_observerSectors` (Nebel) ohne Minderung eingesetzt.

**Lösung.**

- `game.binoRange(o, ziel)` rechnet `range × weather.binoMul(o, x, z)` mit `binoMul = 1 − BINO_NIGHT · nightRed`. Dabei ist
  nightRed = 0,3 · Nachtanteil.
- Einheiten mit Nachtsicht (moderne Infanterie, Luft) bekommen wie bei der Grundsicht nur ein Drittel der Minderung.
- Eine Leuchtrakete im Umkreis des Beobachters oder des Ziels hebt die Minderung auf.
- Der Wert hängt nur von Uhrzeit und Leuchtraketen ab und ist damit deterministisch. Erkennung, Nebelsektoren mit Cache-Schlüssel und
  die Kegelanzeige nutzen denselben Wert.
- Brennende Gebäude habe ich bewusst nicht einbezogen. `_fireHouses` ist nur ein Effekt, hängt von der Grafikqualität ab und wäre
  zwischen Geräten nicht deterministisch.

**Stärke: angestrebt 50–60 %, gehalten nur 92,5 %.** Mit dem Zielwert (`BINO_NIGHT = 1,5`, volle Nacht 55 %) kippt der
Adlerhorst-Nachweis vollständig. Ich habe deshalb nur die Stärke abgesenkt, bis das Abnahmekriterium hält:

| `BINO_NIGHT` | Reichweite volle Nacht | Normal (4242–4244) | Leicht (4242–4244) |
|---|---|---|---|
| 1,5 | 55 % | 0/3 (2× offen, 1× Niederlage) | 0/3 (offen) |
| 1,5, nur gegen Infanterie (Versuch) | 55 % / 100 % | 0/3 | 0/3 |
| 1,0 | 70 % | 0/3 | 0/3 |
| 0,5 | 85 % | 0/1 | 0/1 |
| 0,35 | 89,5 % | 0/3 | 0/3 |
| **0,25 (gewählt)** | **92,5 %** | **2/3** (Sieg 1156 s / 5 %, Sieg 1000 s / 0 %, Niederlage 614 s) | **3/3** (1113 / 1081 / 1072 s, 0 %) |
| 0 (nur Punkte 1–3, 5) | 100 % | 3/3 | 3/3 |

Ursache im Playbook: In der Radarphase muss der Offizier die westliche Flak (130,−120) vom Beobachtungspunkt (≈ 200,−93) aus erkennen,
rund 75 m. Der Ausweichpunkt „näher heran“ (169,−100) hat keine Sicht auf sie. Unter etwa 92 % Reichweite wartet das Playbook dort bis
zum Zeitlimit. Auch später, an Archiv und Lager, braucht es die weite Sicht auf Infanterie; die Variante „nur gegen Infanterie“ verlor
dort. **Empfehlung:** Bekommt das Playbook einen zweiten Beobachtungspunkt mit Sicht auf die Flak, `BINO_NIGHT` auf 1,5 anheben. Das ist
eine einzige Konstante in `js/engine/weather.js`. Test B prüft gegen die Konstante.

**Test B.** Offizier, Fernglas an, ein Schütze in 10–116 m, gemessen wird die Erkennungsreichweite:

- Vorher: Tag 80 m, Nacht 80 m, mit Leuchtrakete 80 m.
- Nachher: Tag 80 m, Nacht **74 m** (erwartet 80 · 0,925), Leuchtrakete am Beobachter 80 m, Leuchtrakete über dem Ziel 80 m.
- Grundsicht nachts ohne Glas: 16,8 m.

**Nachtmissionen** (`nacht_scan.cjs`, Nachtanteil bei 0/10/20/30 Spielminuten):

- Ganz nachts: **Adlerhorst** (23:10, Uhr ×3), **Seelower Höhen** (03:20, ×3), Korridor/Awdijiwka (00:40), Nacht der
  Hyperschallraketen (fest Nacht), Krynky (02:20).
- Nachts zu Beginn: **Pegasus Bridge** (00:16, ×24, nur die ersten ~10 min), Krimbrücke, Dunkles Netz, Kertsch, Der Brunnen (ISAF),
  Nachschubroute (Afghanistan, 21:30, 20 min).
- In die Nacht hinein: Saporischschja, Die letzten Häuser (Bachmut), Kunduz-Brücke, Höhe 3234.
- Eben-Emael (04:25), Halbe, Brest und Bagration beginnen in der Dämmerung mit Nachtanteil ≤ 0,05 und sind nicht betroffen.
- Faktor mit 0,25: Weltkrieg/Afghanistan 0,93, Ukraine (Nachtsicht) 0,98.

## 5 · Verlustprotokoll „?“

**Ursache.** Mehrere Verursacher hatten kein `type`: die synthetischen Quellen von Minen (`mineTick`), Sprengladungen (`chargeTick`),
Splash (`game.splashDamage`: Artillerie, Missions-Feuerüberfall, Bomben) und Granaten eines bereits gefallenen Werfers.

**Lösung.** Diese Quellen tragen jetzt `type: { key, name, source: true }`:

- `mine_at`/Panzermine, `mine_ap`/Schützenmine, `mine`/Mine, sonst Name des Minentyps
- `demo_charge`/Sprengladung
- Splash: `artillery`/Artillerie (Waffenart `artillery` oder Missionsgranaten ohne Art, Waffenname in `weapon`), sonst Waffenart und
  Waffenname
- Granaten: Waffenart und Waffenname

Die Typobjekte entstehen einmal je Waffe. Eine Splash-Quelle wird je Explosion einmal statt je getroffener Einheit angelegt.
`killer.weapons` gibt es weiterhin nicht, deshalb ändert sich an Erfahrung, Medaillen und Abschussgutschrift nichts.

**Test K.** Vorher in allen drei Fällen „ohne type“. Nachher `mine_ap|Schützenmine`, `mine_at|Panzermine`, `artillery|Artillerie`.

## 6 · Geballte Ladung und eigene Pioniere: nicht bestätigt

- **Ladung als Waffe.** Angriff mit Geballter Ladung, Satchel oder Sprengpaket (`combat.js`, `kind 'charge'`): Nur das Ziel nimmt
  Schaden. `splash` wird für Ladungen nirgends angewandt.
- **Wurfpfad.** Im Wurfpfad (`tactics.throwAt`/`_detonate`) wirkt Splash zwar, aber eigene Einheiten bekommen ×0,3. Die Ladungen haben
  außerdem `vs.soft = 0`, Infanterie nimmt also 0 Schaden.
- **Test C.** Vier Pioniere (DE Geballte Ladung bzw. UK Satchel) greifen einen Bunker an (7–8 Ladungen). Dazu ein Wurf aus 3,5 m mit
  zwei Nachbarn. Vorher wie nachher 0 eigener Schaden, 0 Tote.
- **Ursache der gleichzeitigen Toten in R3.** Die Ursache ist jetzt mit Punkt 5 sichtbar. Eben-Emael Normal 4242 mit dem R3-Playbook
  (`logs/emael_normal_4242.txt`, Ergebnis wie in R3: Sieg 848 s): Die acht Männer, die bei t = 196 an (41,−87) gleichzeitig fallen,
  tragen jetzt die Quelle **Artillerie**. Es ist das gegnerische Feuer auf Ansammlungen (`artilleryOnCluster`), keine eigene Ladung.
- **Sprengen** (`demolish`, Zeitzünder 12 s, 9 m, eigene ×0,5) trifft eigene Leute absichtlich. Der Pionier zieht sich selbst zurück,
  Funk: „Abstand halten!“. Das ist gewolltes Verhalten und bleibt unverändert.

## Abnahme

- **t_all** (`tools/autoplayer/reg_tall.sh 2`): 32/32, ERRORS 0, WARNINGS 0 in beiden Läufen (`logs/tall.log`).
- **Determinismus:** Adlerhorst Normal 4242–4244 zweimal gerechnet, Rohausgabe bytegleich (md5 `75938009…`,
  `logs/final_normal_a/b.txt.raw`). `t_k1` zweimal 6/6. Die Leistungsläufe liefern je Stand identische Verläufe (gleiche Verluste).
- **Adlerhorst, A1-Playbook:** Normal **2/3**, Leicht **3/3** (`logs/final_*.txt`). Kein Seitenfehler, kein NaN, kein Alarm in den Siegen.
- **Stichprobe Leicht** (je Sieg-Seed aus R3, `logs/stich_nachher.txt`): Alle fünf gewinnen weiterhin.

  | Mission | Lauf | Ergebnis |
  |---|---|---|
  | Alamein | `pb_alamein_r3` 4243 | Sieg 389 s |
  | Pegasus | `pb_pegasus` 4242 | Sieg 720 s |
  | Hürtgenwald | Autospieler 4242 | Sieg 483 s |
  | Eben-Emael | `pb_emael3` 4242 | Sieg 687 s, wie R3 |
  | Gazala | `pb_gazala` 4242 | Sieg 157 s, wie R3 |

- **Leistung** Hürtgenwald Normal, Handy-Profil (`missionsim_e.cjs perf`, 3 min, CPU 4×, dt 1/60), je 4 Läufe, Ø ms je Schritt:

  | | vorher | nachher |
  |---|---|---|
  | auto (gleicher Verlauf: 40 bzw. 41 Verluste) | 3,30 | **3,12** |
  | rush (52 → 27 eigene Verluste) | 2,72 | 3,40 |

  Bei gleichem Verlauf gibt es keine Verschlechterung. Der höhere rush-Wert kommt daher, dass 25 Einheiten mehr am Leben bleiben, weil
  bekannte Felder nicht mehr gestreift werden. Mehr lebende Einheiten kosten mehr Rechenzeit. `MineNav` malt weiterhin nur bei einem
  Wechsel; die Prüfung `shelteredHouse` läuft nur bei der Hauswahl.
- **`node --check`** ist grün für alle geänderten Dateien.

## Geänderte Dateien

| Datei | Änderung |
|---|---|
| `js/game/gamepath.js` | `MINE_INF_PAD`, Infanteriesperre Auslöseradius + 2 m für Schützenminen und Felder ohne Art |
| `js/game/logistics.js` | `restTags`/`wakeTags` (bailOut/takeOver); Typangaben der Quellen von Mine und Sprengladung |
| `js/game/savegame.js` | Abgleich verlassenen Geräts mit Tag-Ruhe |
| `js/game/garrison.js`, `js/game/missionkit.js`, `js/engine/terrain.js` | `shelteredHouse`, Kennzeichen `protect`/`civil` am Haus |
| `js/engine/weather.js`, `js/game/game.js` | `BINO_NIGHT`, `binoMul`, `binoRange`; Splash-Quelle mit Typ (`blastSrcType`) |
| `js/game/tactics.js` | Typangabe der Granatenquelle ohne Werfer |
| `js/missions/ww2_allies/b5_adlerhorst.js` | Flak-Zählung über `countTag` (Behelf entfällt), Häftlingsbaracken `protect: true` |

## Offene Punkte

1. **Fernglas nur 92,5 % statt 50–60 %.** Grund ist der Adlerhorst-Nachweis (siehe Punkt 4). Mit einem Playbook, das die westliche
   Flak auch aus der Nähe einsehen kann, lässt sich `BINO_NIGHT` auf 1,5 anheben. Dann sind Adlerhorst und Seelow erneut nachzuweisen.
2. Die Gefechts-KI (`js/skirmish/ai.js`) beachtet die Schutzkennzeichen noch nicht. Bisher setzt keine Gefechtskarte sie.
3. Adlerhorst Normal 4244 geht mit `BINO_NIGHT = 0,25` verloren: Alarm, Trupp aufgerieben. Mit 0 sind es 3/3.

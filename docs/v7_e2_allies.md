# V7-E2a · Westalliierte – Normal lösbar? (El Alamein, Pegasus Bridge, Carentan, Adlerhorst)

Arbeitskopie `.claude/worktrees/agent-a25e2325564188e1d`, Änderungen nur in `js/missions/ww2_allies/*` (Missionsdateien).
Werkzeuge und Playbooks: `orchestrator/v7/e2/allies/` (`probe.cjs` Playbook-Harness mit Verlustzählung, `run3.sh`, `sim.cjs`
Durchmarsch, `batch_final.sh` Abschlussläufe, `pb_*.cjs` Playbooks, `logs/` Rohausgaben). ROOT = diese Arbeitskopie, dt 0,2,
Seeds 4242–4244, frische Seite je Lauf, ein Browser gleichzeitig. Playbooks geben nur Spielerbefehle (`game.command`, `useAbility`);
die `post`-Haken der Playbooks hängen sich nur lesend an das Ereignis `kill` (Verlustprotokoll), sie greifen nicht in die Simulation ein.
„Verluste %“ = gefallene/aufgegebene eigene Einheiten ÷ alle eigenen Einheiten, die im Lauf existierten (inkl. Verstärkungen,
ohne Häftlinge).

## Ergebnis

| Mission | Normal vorher | Normal nachher (Playbook) | Siege: Zeit · Verluste | Missionsänderung | Leicht 4242 nachher | Normal-Durchmarsch (rush) |
|---|---|---|---|---|---|---|
| a2 El Alamein | 0/3 | **2/3** (`pb_alamein.cjs`, R2 unverändert) | 506 s · 71 %; 492 s · 55 % | ja – Fehlerbehebung (geräumte Gasse wird befahrbar), alle Stufen | Sieg 360 s, 46 % | 0/3, Ø 90 % |
| a3 Pegasus Bridge | 0/3 | **1/3** (`pb_pegasus_n.cjs`) | 720 s · 47 % | ja – Normal: verdeckte Ost-Gruppe nur MG | Sieg 720 s, 42 % | 0/3, Ø 96 % |
| a5 Carentan | 0/3 | **1/3** (`pb_carentan_n.cjs`) | 555 s · 86 % | ja – Normal: ohne 2. Hecken-Hinterhalt, Leicht-Verstärkung nach 90 s | Sieg 576 s, 63 % | 0/3, Ø 99 % |
| b5 Adlerhorst | 0/3 | **0/3** (`pb_adlerhorst_n.cjs`) – nicht erreicht | – (bestes: Radar, Prüfstand, Archiv erledigt) | ja – Fehlerbehebung (Häftlinge keine Ziele, kein Bataillonsmörser), alle Stufen | Sieg 412 s, 17 % | 0/3, Ø 61 % |

0 Seitenfehler, 0 NaN in allen Läufen; `node --check` grün für alle vier geänderten Dateien; Regression t_all gegen diese
Arbeitskopie **32/32**, ERRORS 0, WARNINGS 0.

## El Alamein (ww2-allies:1)

**Befund – echter Missionsfehler.** Die Minengürtel sind Bauwerke (`fort('ww2_mines_at')`); jedes Bauwerk sperrt beim Spawn sein
Wegfindungsraster (`game.spawn → terrain.blockCircle`). Beim Räumen (`clearByEngineers → logi.removeBuilding`) wird das Raster
nicht wieder freigegeben. Folge: Die von den Sappern geräumte Gasse blieb für die Wegfindung zu – die Panzer fuhren um das Südende
der Gürtel (z ≈ 156) herum, die Gasse war wirkungslos (nachgewiesen mit Positionsprotokoll: Leicht-Lauf vorher alle Gürtelübergänge
bei z 154–158, nachher bei z −9…35 in der Gasse). Auf Normal lag der Umweg unter Pak/88 und Gegenstoß: 0/3.

**Änderung (alle Stufen, Fehlerbehebung, missionslokal):** `a2_alamein.js` merkt sich die Gürtelfelder; ist ein Feld geräumt
(oder ausgelöst/zerstört), gibt `update` dessen Rasterkreis frei und sperrt die noch liegenden Nachbarfelder neu. Die Gasse ist danach
befahrbar, wie Briefing und Funk es beschreiben („Danach rollen die Panzer durch die Gasse“). Normal-Stärke unverändert.

**Playbook** `pb_alamein.cjs` (R2-Leicht-Playbook, unverändert): Aufklärungsflug, Panzer und Schützen in Etappen, Artillerie auf
Pak/Nester, drei Sapperpaare räumen eine breite Gasse je Gürtel, Panzer erst nach Räumung durch.

| Normal | vorher (R2-Playbook, ohne Fix) | nachher (R2-Playbook, mit Fix) |
|---|---|---|
| 4242 | Niederlage 273 s (Panzer verloren) | **Sieg 506 s, 71 %** |
| 4243 | Niederlage (R2) | **Sieg 492 s, 55 %** |
| 4244 | Niederlage (R2) | Niederlage 223 s, 66 % (Panzer) |

Ein eigenes Normal-Playbook (Panzer in Lauerstellung, Feuerzusammenfassung) wurde vor dem Fund getestet und verworfen – die Schützen
liefen wegen der gesperrten Gasse zu den Gürtelenden und verbluteten (0 Siege).
Leicht 4242 nachher: Sieg 360 s, 46 % Verluste (R2 vorher: Sieg 607 s).

## Pegasus Bridge (ww2-allies:2)

**Befund.** Mit dem R2-Playbook 0/3 (R2). Verlustprotokoll: Der Orne-Trupp (17 Mann) verlor in der ersten Minute 11–13 Mann an
Brückenwache + verdeckter Ost-Gruppe (MG + 2 Schützen bei 168,22); der Kanaltrupp verlor geballte Gruppen durch Handgranaten
(8 Mann in einer Sekunde) und später an den Pz IV des Gegenstoßes; die Kanalladung wurde in 2 von 3 Seeds vor 300 s nicht entfernt.

**Playbook** `pb_pegasus_n.cjs` (neu, briefing-treu: „Posten ausschalten … Sapper … einige Sekunden ohne Feind“, „PIATs sind
unsere einzige Antwort auf den Panzer“, „Gegenstoß … mit Mörserfeuer vorweg“):
- lockere Linien mit 6 m Abstand (gegen Handgranaten), Feinde per Angriffsbefehl statt Hinlaufen (kein Klumpen am Gegner),
- Orne: Feuerlinie am Westufer, Nebel aufs Gegenufer, Sapper zur Ladung; danach Westufer halten (Brücke = Nadelöhr),
- Kanal: Ostufer-Brückenkopf räumen, Nebel vors Westufer, Sapper zur Ladung, danach Ostufer halten, nur Brücke/Ostufer bekämpfen,
- erster Artillerieschlag sofort auf die Brückenbesatzung, der zweite bleibt für Panzer (Pz IV des Gegenstoßes).

Ehrlicher Versuch ohne Missionsänderung: 6 Iterationen auf 4242, danach 4243/4244 – **0/3** (Niederlagen 237–352 s,
Gründe wechselnd: Kanalladung gezündet, Kanal- oder Orne-Brücke zurückerobert).

**Änderung (nur Normal):** `a3_pegasus.js` – die verdeckte Ost-Gruppe an der Orne-Brücke ist auf Normal nur noch das MG
(ohne die 2 Schützen); Schwer unverändert (MG + 2), Leicht unverändert (keine Gruppe). Begründung: Sie traf genau den kleineren
Orne-Trupp im ersten Ansturm; alles andere (Scharfschütze, Pak, Minen, Gegenstöße mit Pz IV, Wellen) bleibt.

| Normal (Playbook `pb_pegasus_n.cjs`) | vorher (Mission unverändert) | nachher |
|---|---|---|
| 4242 | Niederlage 237 s (Brücke zurückerobert) | Niederlage 266 s, 81 % |
| 4243 | Niederlage 300 s (Ladung gezündet), 93 % | **Sieg 720 s, 47 %** |
| 4244 | Niederlage 352 s (zurückerobert), 64 % | Niederlage 300 s, 85 % |

Leicht 4242 nachher (R2-Playbook): Sieg 720 s, 42 %.

## Carentan (ww2-allies:4)

**Befund.** R2-Playbook 0/3 (R2), die Stadt wurde nie genommen. Verlustprotokoll Normal 4242: 7 Mann in einer Sekunde durch eine
Handgranate aus dem zweiten Hecken-Hinterhalt (46,−34), 22 Gefallene durch Fallschirmjäger in den Markthäusern, Pak aus der Hecke,
Scharfschütze; ohne Fahrzeuge kommt der Angriff gegen besetzte Häuser nicht durch.

**Playbook** `pb_carentan_n.cjs` (R2-Playbook + E2a-Verbesserungen): Angriffsbefehl statt Hinlaufen (kein Klumpen),
Infanterie beschießt keine Bauwerke (MG-Nest → Artillerie/Mörser), Marktplatz → Bahnhof → Hafen, Feuerschlag vor der Zone,
nach Einnahme Platz/Bahnhof/Hafen besetzen. Getestet und verworfen: feste Gefechtsformation (lief in Minen-/Drahtsperren fest),
„nach dem Marktplatz den Gegenstoß abwarten“ (Briefing) – kostete unter dem Mörser-Vorbereitungsfeuer mehr, als es brachte
(Schalter `S.holdMkt` im Playbook, abgeschaltet).

Ehrlicher Versuch ohne Missionsänderung: 3 Varianten auf 4242 – 0 Siege, Stadt nie genommen (Verluste 39–98 %).
Danach getestete Normal-Abschwächungen (je 3 Seeds): (a) ohne zweiten Hecken-Hinterhalt + 2 Shermans (ohne Schützen) nach 90 s
→ 0/3 (einmal Stadt genommen, zu spät); (b) ohne Hinterhalt + je 1 FJ weniger in den Marktgruppen → 0/3; (c) ohne Hinterhalt +
Leicht-Verstärkung nach 90 s → mit „Gegenstoß am Platz abwarten“ 0/3, ohne diese Playbook-Regel **1/3** (Endstand).

**Änderung (nur Normal):** `a5_carentan.js`
1. kein zweiter Hecken-Hinterhalt (MG + 2 Schützen bei 46,−34) auf Normal (Schwer unverändert, Leicht hatte ihn nie);
2. die Leicht-Verstärkung (2 Sherman, 6 Schützen, 1 Bazooka über den Damm) kommt auf Normal ebenfalls – aber nach 90 s statt 35 s.
Begründung: Briefing verspricht Panzer („Die Panzer sind unterwegs“), der Häuserkampf gegen Fallschirmjäger mit Granaten ist ohne
Fahrzeuge für den Spieler kaum zu gewinnen; Besatzungen, Scharfschütze, Pak, Minen, Mörser, Reserve-Gegenstoß und die drei
StuG-Wellen bleiben unverändert.

| Normal (Playbook `pb_carentan_n.cjs`) | vorher (Mission unverändert) | nachher |
|---|---|---|
| 4242 | Zeit abgelaufen, Stadt nie genommen, 39–98 % (3 Varianten) | Niederlage 434 s (Stadt genommen, im Gegenangriff verloren), 88 % |
| 4243 | Zeit abgelaufen (R2) | Zeit abgelaufen, 92 % |
| 4244 | Zeit abgelaufen (R2) | **Sieg 555 s, 86 %** |

Leicht 4242 nachher (R2-Playbook): Sieg 576 s, 63 % (Leicht-Zweig unverändert).

## Adlerhorst (ww2-allies:9)

**Befund – zwei echte Missionsfehler auf Normal (Zivilisten als Ziel):**
1. Die Lagerwachen beziehen ab Normal (Missions-KI: Deckung in den Baracken) Stellungen, aus denen sie die festgesetzten Häftlinge
   (Seite des Spielers) beschießen: 5 Häftlinge tot in 25 s, und weil die Wachen „im Gefecht“ sind, löst das nach ~30 s den Alarm aus –
   unabhängig vom Spieler (Protokoll: `ENG rifle@-26,-96->adler_prisoner …`, Alarm bei 30 s, Trupp noch am Absetzpunkt).
2. Der automatische Bataillonsmörser der Missions-KI (ab Normal) belegte die zusammenstehenden Häftlinge mit Feuer (bei 66 s und 123 s
   je 3–6 Tote) – „Zivilisten nie Ziel“ verletzt, und das Ziel „mind. 8 Befreite“ wurde unerreichbar.

**Änderung (alle Stufen, Fehlerbehebung):** `b5_adlerhorst.js` – Häftlingstyp `noAutoTarget: true` (keine automatische Zielwahl auf
die Häftlinge); `mai: { mortar: false }` (kein Bataillonsmörser in dieser Mission; die Mission hat keine eigene Artillerie, Leicht hatte
ohnehin keinen). Danach kein Häftling mehr getroffen und kein Alarm vor Feindkontakt.

**Playbook** `pb_adlerhorst_n.cjs` (neu, briefing-treu: „Wachen umgehen – leise –, dann Radar und Flak“, „Am Passweg liegen verdeckte
MG-Posten und ein Scharfschütze“): Route abseits des Passwegs durch den Nordwald, im Bogen östlich am Tor/Kaserne vorbei, von Osten
auf den Grat; Halt außer Flak-Reichweite, Späher, Nebel vor die Flak, Pioniere mit Ladung, danach Radar, Prüfstand, Archiv über die
Rückseite der Montagehalle, Lager, Rückweg auf derselben Route. Der Trupp erreicht den Grat unentdeckt (~160 s), die Flak wird zerstört –
aber der Alarm fällt am Radar (5 Wachen gleichzeitig im Gefecht), danach reiben Radarwache, Prüfstandwache, Nachbarhilfe und die
Alarmwellen den Trupp auf.

Getestete Normal-Abschwächungen (alle wieder entfernt, weil ohne Sieg): Alarmwellen nach Leicht-Zeitplan (25/110/190 s) mit 5 statt
6 Schützen; Radarwache 1 statt 2 Schützen; +4 Mann im Trupp; Flak hpMul 0,3; Alarmschwelle 120 statt 70; testweise sogar die gesamte
Leicht-Besatzung (Trupp +8, kein Tor-MG, Flak 0,3, Wachen wie Leicht) mit beiden Playbooks – **in keiner Kombination ein Sieg**
(bestes Ergebnis: Radar, Archiv und Prüfstand erledigt, Lager nicht mehr genommen; bzw. 11–13 Mann überleben, Radar nicht zerstört).

| Normal (Playbook `pb_adlerhorst_n.cjs`, nur Fehlerbehebungen) | Ergebnis |
|---|---|
| 4242 | Niederlage 344 s, 95 % – Radar/Flak erledigt |
| 4243 | Niederlage 513 s, 95 % – Radar/Flak, Prüfstand, Archiv erledigt, im Lager aufgerieben |
| 4244 | Niederlage 442 s, 95 % |

Vorher (ohne Fehlerbehebung, R2-Playbook): 0/3, Trupp nach 111–160 s aufgerieben, Alarm nach 30 s durch das Häftlingsfeuer.
Das R2-Playbook (Weg über das Tor) scheitert auf Normal am Tor (2 MG-Nester, Reserve 8 Mann direkt dahinter → sofortiger Alarm).

## Normal-Durchmarsch (rush)

`sim.cjs ww2-allies:1,2,4,9 {"diff":["normal"],"mode":["rush"],"min":20,"seeds":3,"dt":0.2,"reuse":1}` auf dem Endstand:

| Mission | Siege | Ø Verluste | Ø Zeit |
|---|---|---|---|
| El Alamein | 0/3 | 90 % | 151 s |
| Pegasus Bridge | 0/3 | 96 % | 147 s |
| Carentan | 0/3 | 99 % | 449 s |
| Adlerhorst | 0/3 | 61 % | 169 s |

Der Durchmarsch scheitert überall (Abnahme: scheitert oder ≥ 60 % Verluste – erfüllt).

## Weitere Abnahmepunkte

- **Leicht** (R2-Leicht-Playbooks, Seed 4242, Endstand): Alamein Sieg 360 s (46 %), Pegasus Sieg 720 s (42 %), Carentan Sieg 576 s
  (63 %), Adlerhorst Sieg 412 s (17 %, unentdeckt). Die Leicht-Zweige von Pegasus/Carentan sind unverändert; Alamein und Adlerhorst
  ändern sich nur durch die Fehlerbehebungen.
- **Seitenfehler/NaN:** 0 in allen Läufen (Playbook, Durchmarsch, Messung). `node --check` grün (a2, a3, a5, b5).
- **Regression t_all** (`tools/autoplayer/reg_tall.sh`, ROOT = Arbeitskopie): SUMMARY 32/32, ERRORS 0, WARNINGS 0.
- **Handy-Budget** (nur Carentan bekommt auf Normal zusätzliche Einheiten): Qualität low, 844×390 mobil, Normal, nach 110 s Spielzeit
  mit den zwei Shermans auf der Karte: 258 Draw Calls / 0,475 Mio Dreiecke, Fernansicht camDist 170: 278 DC / 0,496 Mio
  (≤ 350 / ≤ 1,5 Mio). Start unverändert 187 DC / 0,431 Mio. Alamein/Pegasus/Adlerhorst: keine neuen Objekte.

## Annahmen

- Normal-Abschwächungen nur über `g.diff?.id === 'normal'` bzw. `byDiff(…, normal: …)`; Leicht und Schwer unverändert. Ausnahme:
  die zwei Fehlerbehebungen (Alamein-Gasse, Adlerhorst-Häftlinge/Mörser) gelten für alle Stufen, weil sie Missionsfehler beheben,
  keine Balance. Leicht je geänderter Mission nachgeprüft (ein Seed).
- Ein Sieg in einem der drei Seeds gilt als Nachweis „lösbar“; die Siegquote auf Normal bleibt bewusst niedrig („Normal darf hart sein“).
- Die Playbook-Varianten „vorher“ liefen gegen den Stand dieser Arbeitskopie ohne die jeweilige Normal-Änderung.
- Änderungen verschieben die Zufallsabfolge; die Zahlen gelten für den committeten Stand.

## Offene Punkte / Meldungen

1. **Adlerhorst Normal 0/3** – nicht nachgewiesen. Siehe oben; Empfehlung: Normal-Spielprobe am PC oder gezielter Umbau
   (z. B. Radarwache/Prüfstandwache räumlich trennen, damit nicht 5 Wachen gleichzeitig feuern; Alarmwellen kleiner).
2. **Engine (nur gemeldet):** `game.spawn` sperrt für jedes Bauwerk (ohne `noBlock`) dauerhaft Wegfindungszellen; `removeBuilding`/
   `removeUnit` geben sie nie frei. Betrifft alle Missionen mit `fort(...)`-Minen/MG-Nestern/Bunkern und `missionkit.minefield()`:
   geräumte Minenfelder und zerstörte Nester bleiben Hindernisse, und **verborgene** gegnerische Minenfelder sind für den Spieler-
   Pfadfinder von Anfang an Hindernisse (Informationsleck). Alamein lokal umgangen; Omaha/Hürtgenwald (`clearByEngineers`) prüfen.
3. **Engine/KI (nur gemeldet):** Missions-KI (Normal+) zieht Wachen in Deckung, aus der sie eigene „Schutzbefohlene“ der Spielerseite
   (Häftlinge, Zivilisten mit Spielerseite) beschießen und der Bataillonsmörser zielt auf solche Ansammlungen – Missionen mit
   Befreiten/Verwundeten sollten `noAutoTarget` setzen bzw. der Mörser solche Einheiten ausnehmen.
4. Geballte Infanterie stirbt auf Normal an einzelnen Handgranaten (bis 8 Mann in einer Sekunde) – für Spieler ohne
   Formationshilfe hart; ggf. Hinweis im Ladebildschirm.

# V7-F1 – Universeller Missions-Kommandeur (Autospieler für die Spielerseite)

Stand: Branch `worktree-agent-a6c9937b84095a2ef`, Basis `f553c78` (V7-E). Code: `js/game/autoplayer/` (Kern, ES-Module),
`tools/autoplayer/` (Harness, Auswertung, README). Kein Eingriff in `js/missions/*`, **keine gemeinsame Spieldatei geändert**.

## 1. Kurzfazit

| Abnahmepunkt | Ergebnis |
|---|---|
| 1 Messung 46 Missionen × Leicht/Normal × 3 Seeds (4242–4244) | erledigt: 276 Läufe, je 20 Spielminuten, dt 0,2, frische Seite je Lauf (Tabelle Abschnitt 4) |
| 2 Leicht: ≥ 35 von 46 Missionen mit ≥ 2/3 Siegen | **nicht erreicht: 26 von 46** (alt: 7 von 46); mindestens 1 Sieg in 30 Missionen (alt 15); Siege 75/138 Läufe (alt 27/138) |
| 2 Leicht: Zielfortschritt in jeder Mission ≥ alt | **nicht erreicht: in 8 Missionen geringer** (`afghan-soviet:1`, `ukraine:3`, `ukraine:7`, `ukraine:9`, `ukraine:10`, `ww2-allies:9`, `ww2-soviet:4`, `ww2-soviet:5`); Ø Zielfortschritt 61 % (alt 35 %) |
| 2 Normal: deutlich mehr Siege als alt | 28/138 Läufe (alt 8/138); Missionen mit ≥ 2/3: 9 (alt 3), mit ≥ 1 Sieg: 14 (alt 4); Ø Zielfortschritt 38 % (alt 18 %) |
| 3 Fehler/NaN | **0 Seitenfehler, 0 NaN** in allen 276 Läufen |
| 3 Determinismus | **14/14 Läufe identisch** (14 Läufe zweimal auf frischer Seite wiederholt, zusätzlich identisch mit denselben Läufen der Messreihe: Ergebnis, Zeit, Verluste, Abschüsse, Zielzustände, Befehlszahl, Zustandsprüfsumme) |
| 4 Regression t_all gegen diese Arbeitskopie | **32/32**, ERRORS 0, WARNINGS 0 (`tools/autoplayer/reg_tall.sh`) |
| 5 Spiel unverändert, solange der Autospieler nicht aktiv ist | ja: nur neue Dateien; `index.html`, `js/main.js`, `sw.js` und alle `js/game/*.js` unberührt, der Kern wird nirgends importiert |

„alt“ = bisheriger Autospieler (`auto`) aus `orchestrator/v7/e/raw/*.jsonl` (V7-E, gleiche Missionen/Seeds, 20 min, dort dt 0,05 und
Seitenwiederverwendung). Die Hand-Playbooks aus `messung.md` stehen in Abschnitt 5.

Das Ziel „35 von 46“ ist nicht erreicht. Der Kommandeur gewinnt ohne missionsspezifisches Wissen gut die Hälfte der Missionen
verlässlich und ist dem alten Autospieler auf beiden Stufen klar überlegen; es bleiben aber Zielarten, die er nicht löst (Abschnitt 6).
Hinweise zu Missionslösungen wurden nicht „hart“ codiert: die Hinweisschicht enthält genau **einen** Eintrag (Abschnitt 7).

## 2. Architektur

```
sense.js     Lagebild – nur was die eigene Seite weiß: eigene Einheiten nach Rolle, sichtbare Gegner (visibleTo), erkundete
             Anlagen (fow.isExplored), entdeckte Sperren/Minen, Marker, Brücken, von der Mission geführte Kolonnen
classify.js  Zielklassifikation: Zieltext → Zielart (halten · nehmen · vernichten · erreichen · begleiten · Pionieraufgabe ·
             Nebenbedingung) und Ort(e): Marker per Wortstammvergleich, benannte Kartenobjekte, eigene Objekte („X schützen“),
             Himmelsrichtung im Text; Zähler „(n/m)“ als Fortschrittssignal
hints.js     optionale deklarative Hinweise je Missions-ID (Zielart, Ort, Reihenfolge, Varianten je Zieltext)
index.js     Commander: Takt alle 2 Spielsekunden; Aufgabenplanung (aktive Aufgabe in Zielreihenfolge, Halteorte, feste
             Besatzungen, Kommandos, Teilgruppen bei verstreuten Kräften); Neubewertung in jedem Takt
tactics.js   Ausführung nur über game.command: überwachen und vorrücken, Halten, Durchkämmen, Marsch/Rückzug/Ausbruch,
             Eskorte, Pioniere, Transporter/Boote, Nachschub, Tross, Aufklärer, Steilfeuer, Unterstützungsfeuer
```

- **Zielklassifikation → Aufgabenplanung → Ausführung → Neubewertung** wie gefordert. Die Planung liest nur `game.objectives`
  (Text, Zustand, optional/verdeckt), `mission.markers` (sichtbare), `mission.map.features` (Namen = Kartenbeschriftung), Brücken,
  eigene Einheiten (Rollen aus Typ/Waffen, Befehle geprüft über `canDo`) und sichtbare Gegner.
- **Taktik**: Infanterie voraus, Panzer hinter der Infanteriespitze; erkannte Pak/Panzer werden nur aus eigener Reichweite bekämpft
  (kein Vorfahren); Aufklärungsdrohnen und Aufklärungsfähigkeit voraus auf das nächste Ziel; Steilfeuer und Unterstützungsfeuer auf
  erkannte Stellungen/Ballungen mit Sicherheitsabstand zu eigenen Truppen; Pioniere schlagen zerstörte Brücken am Weg, räumen erkannte
  Sperren/Minen einzeln und arbeiten gemeldete Stellen ab; markierte Minenfelder werden umgangen; Transporter sitzen am Ziel oder bei
  Feindkontakt ab, Boote landen am letzten Wasserpunkt vor dem Ziel an; Tross, Sanitäter, Instandsetzung folgen, Einheiten ohne
  Munition gehen zum Versorgungs-Lkw; beschädigte Fahrzeuge weichen aus; Halten = Plätze beziehen, eingraben, Blickrichtung zur
  Bedrohung, Eindringlinge im Ort bekämpfen; Rückzug als geschlossener Marsch, Ausbruch mit dem Tross hinter den Kämpfern.
- **Neubewertung**: jedes Ziel wird in jedem Takt neu gelesen (erfüllt/gescheitert/neu aufgedeckt, Textwechsel = neue Phase,
  Zähler gestiegen = Ort erledigt); verlorene Orte werden wieder offen; steht die geführte Kolonne, wird die Strecke weiter freigekämpft;
  bleibt ein Ziel trotz gesicherter Orte offen, wird in wachsendem Umkreis durchkämmt und das Gelände abgestreift.
- **Später nutzbar als KI-Mitspieler/Gegner**: `createCommander(game, { player })` befehligt nur Einheiten dieses Spielers und läuft im
  Simulationsschritt (`update(dt)`); kein Bezug auf UI oder lokalen Spieler. In dieser Aufgabe nicht ins Spiel eingebunden.

## 3. Messverfahren

`tools/autoplayer/sim.cjs all '{"diff":["easy","normal"],"seeds":3,"min":20,"reuse":1}'` – ein Browser, Schritt 0,2 s, 20 Spielminuten
(Abbruch bei Sieg/Niederlage), Seeds 4242–4244, Kernarmee aus, **frische Seite je Lauf**. Rohdaten: `orchestrator/v7/f1/final.jsonl`
(eine Zeile je Lauf), Auswertung `tools/autoplayer/agg.py`. Zielfortschritt = erledigte / Pflichtziele am Ende des Laufs.

Kennzahlen:

```
KENNZAHL Leicht: Missionen 46 · Siege 75/138 Läufe · Missionen mit ≥2/3 Siegen: 26 · mit ≥1 Sieg: 30 · Ø Zielfortschritt 61 % · Ø Verluste 48 % · Fehler+NaN 0 || alt (auto): Siege 27/138 · Missionen ≥2/3: 7 · ≥1: 15 · Ø Zielfortschritt 35 % · Missionen mit geringerem Zielfortschritt als alt: 8 ['afghan-soviet:1', 'ukraine:3', 'ukraine:7', 'ukraine:9', 'ukraine:10', 'ww2-allies:9', 'ww2-soviet:4', 'ww2-soviet:5']
KENNZAHL Normal: Missionen 46 · Siege 28/138 Läufe · Missionen mit ≥2/3 Siegen: 9 · mit ≥1 Sieg: 14 · Ø Zielfortschritt 38 % · Ø Verluste 68 % · Fehler+NaN 0 || alt (auto): Siege 8/138 · Missionen ≥2/3: 3 · ≥1: 4 · Ø Zielfortschritt 18 % · Missionen mit geringerem Zielfortschritt als alt: 6 ['afghan-isaf:1', 'ukraine:3', 'ukraine:10', 'ww2-soviet:1', 'ww2-soviet:4', 'ww2-soviet:5']
```

Zum Vergleich wurde dieselbe Reihe vorher mit Seitenwiederverwendung (6 Läufe je Seite, wie V7-E) gemessen
(`orchestrator/v7/f1/final_reuse6.jsonl`): Leicht Siege 75/138 Läufe, 25 Missionen mit ≥ 2/3, Normal Siege 28/138 Läufe, 9 Missionen mit ≥ 2/3. Der Unterschied kommt nicht vom Kommandeur, sondern von
Missionen, die beim Neustart in derselben Sitzung Zustand behalten (Abschnitt 8).

## 4. Messtabelle (46 Missionen × Leicht/Normal × 3 Seeds)

| Mission | Stufe | Siege/Läufe | Niederl. | Ø Verluste % | Ø Zielfortschritt % | Ziele je Seed | Fehler/NaN | Hinweis | alt (auto): Siege · Ziel % |
|---|---|---|---|---|---|---|---|---|---|
| afghan-isaf:0 Versorgungsfahrt | Leicht | **3/3** | 0 | 8 | 100 | 3/3 3/3 3/3 | 0/0 | – | 0/3 · 0 |
| afghan-isaf:0 Versorgungsfahrt | Normal | **3/3** | 0 | 21 | 100 | 3/3 3/3 3/3 | 0/0 | – | 0/3 · 0 |
| afghan-isaf:1 Der Brunnen | Leicht | **3/3** | 0 | 8 | 100 | 2/2 2/2 2/2 | 0/0 | – | 3/3 · 100 |
| afghan-isaf:1 Der Brunnen | Normal | **2/3** | 1 | 65 | 67 | 2/2 0/2 2/2 | 0/0 | – | 3/3 · 100 |
| afghan-isaf:2 Bergung | Leicht | **0/3** | 3 | 4 | 33 | 1/3 1/3 1/3 | 0/0 | – | 0/3 · 0 |
| afghan-isaf:2 Bergung | Normal | **0/3** | 3 | 14 | 33 | 1/3 1/3 1/3 | 0/0 | – | 0/3 · 0 |
| afghan-isaf:3 Die Brücke am Kunduz-Fluss | Leicht | **3/3** | 0 | 7 | 100 | 3/3 3/3 3/3 | 0/0 | – | 1/3 · 67 |
| afghan-isaf:3 Die Brücke am Kunduz-Fluss | Normal | **3/3** | 0 | 23 | 100 | 3/3 3/3 3/3 | 0/0 | – | 0/3 · 22 |
| afghan-isaf:4 Abzug | Leicht | **3/3** | 0 | 3 | 100 | 4/4 4/4 4/4 | 0/0 | – | 0/3 · 25 |
| afghan-isaf:4 Abzug | Normal | **3/3** | 0 | 4 | 100 | 4/4 4/4 4/4 | 0/0 | – | 0/3 · 25 |
| afghan-soviet:0 Salang | Leicht | **0/3** | 0 | 24 | 17 | 0/2 1/2 0/2 | 0/0 | – | 0/3 · 0 |
| afghan-soviet:0 Salang | Normal | **0/3** | 0 | 52 | 0 | 0/2 0/2 0/2 | 0/0 | – | 0/3 · 0 |
| afghan-soviet:1 Pandschir | Leicht | **0/3** | 0 | 57 | 0 | 0/2 0/2 0/2 | 0/0 | – | 0/3 · 17 |
| afghan-soviet:1 Pandschir | Normal | **0/3** | 0 | 67 | 0 | 0/2 0/2 0/2 | 0/0 | – | 0/3 · 0 |
| afghan-soviet:2 Nachschubroute | Leicht | **3/3** | 0 | 61 | 100 | 4/4 4/4 4/4 | 0/0 | – | 0/3 · 25 |
| afghan-soviet:2 Nachschubroute | Normal | **1/3** | 1 | 91 | 67 | 2/4 4/4 2/4 | 0/0 | – | 0/3 · 25 |
| afghan-soviet:3 Höhe 3234 | Leicht | **3/3** | 0 | 11 | 100 | 1/1 1/1 1/1 | 0/0 | – | 1/3 · 33 |
| afghan-soviet:3 Höhe 3234 | Normal | **3/3** | 0 | 32 | 100 | 1/1 1/1 1/1 | 0/0 | – | 0/3 · 0 |
| afghan-soviet:4 Die Brücke von Termez | Leicht | **3/3** | 0 | 30 | 100 | 3/3 3/3 3/3 | 0/0 | ja | 0/3 · 0 |
| afghan-soviet:4 Die Brücke von Termez | Normal | **0/3** | 3 | 30 | 22 | 1/3 0/3 1/3 | 0/0 | ja | 0/3 · 22 |
| ukraine:0 Die Straße nach Kyjiw | Leicht | **3/3** | 0 | 21 | 100 | 2/2 2/2 2/2 | 0/0 | – | 3/3 · 100 |
| ukraine:0 Die Straße nach Kyjiw | Normal | **0/3** | 2 | 64 | 50 | 1/2 1/2 1/2 | 0/0 | – | 0/3 · 50 |
| ukraine:1 Schwarm über Charkiw | Leicht | **2/3** | 1 | 51 | 100 | 4/4 4/4 4/4 | 0/0 | – | 1/3 · 83 |
| ukraine:1 Schwarm über Charkiw | Normal | **0/3** | 3 | 73 | 75 | 3/4 3/4 3/4 | 0/0 | – | 0/3 · 58 |
| ukraine:2 Nacht der Hyperschallraketen | Leicht | **1/3** | 2 | 94 | 11 | 1/3 0/3 0/3 | 0/0 | – | 0/3 · 0 |
| ukraine:2 Nacht der Hyperschallraketen | Normal | **0/3** | 3 | 110 | 0 | 0/3 0/3 0/3 | 0/0 | – | 0/3 · 0 |
| ukraine:3 Durchbruch bei Saporischschja | Leicht | **0/3** | 3 | 78 | 22 | 1/3 0/3 1/3 | 0/0 | – | 0/3 · 33 |
| ukraine:3 Durchbruch bei Saporischschja | Normal | **0/3** | 1 | 74 | 33 | 1/3 1/3 1/3 | 0/0 | – | 0/3 · 56 |
| ukraine:4 Die Krimbrücke | Leicht | **0/3** | 0 | 93 | 0 | 0/4 0/4 0/4 | 0/0 | – | 0/3 · 0 |
| ukraine:4 Die Krimbrücke | Normal | **0/3** | 0 | 90 | 17 | 1/4 0/4 1/4 | 0/0 | – | 0/3 · 0 |
| ukraine:5 Die letzten Häuser | Leicht | **3/3** | 0 | 26 | 100 | 2/2 2/2 2/2 | 0/0 | – | 0/3 · 0 |
| ukraine:5 Die letzten Häuser | Normal | **0/3** | 3 | 88 | 0 | 0/2 0/2 0/2 | 0/0 | – | 0/3 · 0 |
| ukraine:6 Brückenkopf Krynky | Leicht | **2/3** | 1 | 64 | 83 | 1/2 2/2 2/2 | 0/0 | – | 0/3 · 0 |
| ukraine:6 Brückenkopf Krynky | Normal | **0/3** | 3 | 88 | 50 | 1/2 1/2 1/2 | 0/0 | – | 0/3 · 0 |
| ukraine:7 Der Korridor | Leicht | **2/3** | 1 | 23 | 78 | 1/3 3/3 3/3 | 0/0 | – | 3/3 · 100 |
| ukraine:7 Der Korridor | Normal | **0/3** | 3 | 35 | 33 | 1/3 1/3 1/3 | 0/0 | – | 0/3 · 33 |
| ukraine:8 Über die Grenze | Leicht | **3/3** | 0 | 20 | 100 | 4/4 4/4 4/4 | 0/0 | – | 2/3 · 92 |
| ukraine:8 Über die Grenze | Normal | **0/3** | 3 | 77 | 67 | 2/3 2/3 2/3 | 0/0 | – | 0/3 · 0 |
| ukraine:9 Die Straße | Leicht | **0/3** | 3 | 19 | 0 | 0/3 0/3 0/3 | 0/0 | – | 3/3 · 100 |
| ukraine:9 Die Straße | Normal | **0/3** | 3 | 31 | 0 | 0/3 0/3 0/3 | 0/0 | – | 0/3 · 0 |
| ukraine:10 Dunkles Netz | Leicht | **2/3** | 1 | 35 | 67 | 2/4 3/4 3/4 | 0/0 | – | 1/3 · 72 |
| ukraine:10 Dunkles Netz | Normal | **0/3** | 3 | 75 | 33 | 1/3 1/3 1/3 | 0/0 | – | 0/3 · 44 |
| ukraine:11 Die Brücke von Kertsch | Leicht | **0/3** | 3 | 48 | 33 | 1/3 1/3 1/3 | 0/0 | – | 0/3 · 0 |
| ukraine:11 Die Brücke von Kertsch | Normal | **0/3** | 3 | 94 | 11 | 0/3 0/3 1/3 | 0/0 | – | 0/3 · 0 |
| ww2-allies:0 Dünkirchen | Leicht | **0/3** | 3 | 39 | 0 | 0/2 0/2 0/2 | 0/0 | – | 0/3 · 0 |
| ww2-allies:0 Dünkirchen | Normal | **0/3** | 3 | 37 | 0 | 0/2 0/2 0/2 | 0/0 | – | 0/3 · 0 |
| ww2-allies:1 El Alamein | Leicht | **0/3** | 3 | 54 | 0 | 0/1 0/1 0/1 | 0/0 | – | 0/3 · 0 |
| ww2-allies:1 El Alamein | Normal | **0/3** | 3 | 48 | 0 | 0/1 0/1 0/1 | 0/0 | – | 0/3 · 0 |
| ww2-allies:2 Pegasus Bridge | Leicht | **1/3** | 2 | 64 | 67 | 3/3 2/3 1/3 | 0/0 | – | 0/3 · 22 |
| ww2-allies:2 Pegasus Bridge | Normal | **0/3** | 3 | 92 | 33 | 2/3 1/3 0/3 | 0/0 | – | 0/3 · 33 |
| ww2-allies:3 Omaha | Leicht | **3/3** | 0 | 57 | 100 | 2/2 2/2 2/2 | 0/0 | – | 0/3 · 0 |
| ww2-allies:3 Omaha | Normal | **3/3** | 0 | 66 | 100 | 2/2 2/2 2/2 | 0/0 | – | 0/3 · 0 |
| ww2-allies:4 Carentan | Leicht | **1/3** | 1 | 92 | 33 | 2/2 0/2 0/2 | 0/0 | – | 0/3 · 0 |
| ww2-allies:4 Carentan | Normal | **0/3** | 0 | 96 | 0 | 0/2 0/2 0/2 | 0/0 | – | 0/3 · 0 |
| ww2-allies:5 Arnheim | Leicht | **0/3** | 3 | 86 | 50 | 1/2 1/2 1/2 | 0/0 | – | 0/3 · 50 |
| ww2-allies:5 Arnheim | Normal | **2/3** | 1 | 76 | 83 | 2/2 2/2 1/2 | 0/0 | – | 2/3 · 50 |
| ww2-allies:6 Hürtgenwald | Leicht | **3/3** | 0 | 60 | 100 | 2/2 2/2 2/2 | 0/0 | – | 1/3 · 67 |
| ww2-allies:6 Hürtgenwald | Normal | **0/3** | 1 | 95 | 33 | 1/2 1/2 0/2 | 0/0 | – | 0/3 · 0 |
| ww2-allies:7 Bastogne | Leicht | **3/3** | 0 | 43 | 100 | 1/1 1/1 1/1 | 0/0 | – | 3/3 · 100 |
| ww2-allies:7 Bastogne | Normal | **1/3** | 2 | 82 | 33 | 1/1 0/1 0/1 | 0/0 | – | 1/3 · 33 |
| ww2-allies:8 Remagen | Leicht | **2/3** | 0 | 69 | 78 | 3/3 1/3 3/3 | 0/0 | – | 0/3 · 0 |
| ww2-allies:8 Remagen | Normal | **1/3** | 2 | 63 | 33 | 0/3 3/3 0/3 | 0/0 | – | 0/3 · 0 |
| ww2-allies:9 Adlerhorst | Leicht | **0/3** | 3 | 58 | 13 | 1/5 0/5 1/5 | 0/0 | – | 0/3 · 20 |
| ww2-allies:9 Adlerhorst | Normal | **0/3** | 3 | 82 | 0 | 0/5 0/5 0/5 | 0/0 | – | 0/3 · 0 |
| ww2-axis:0 Eben-Emael | Leicht | **2/3** | 1 | 35 | 67 | 0/2 2/2 2/2 | 0/0 | – | 0/3 · 0 |
| ww2-axis:0 Eben-Emael | Normal | **0/3** | 3 | 81 | 0 | 0/2 0/2 0/2 | 0/0 | – | 0/3 · 0 |
| ww2-axis:1 Kreta | Leicht | **3/3** | 0 | 41 | 100 | 3/3 3/3 3/3 | 0/0 | – | 0/3 · 33 |
| ww2-axis:1 Kreta | Normal | **0/3** | 3 | 97 | 33 | 1/3 1/3 1/3 | 0/0 | – | 0/3 · 11 |
| ww2-axis:2 Gazala | Leicht | **3/3** | 0 | 57 | 50 | 1/2 1/2 1/2 | 0/0 | – | 2/3 · 33 |
| ww2-axis:2 Gazala | Normal | **0/3** | 3 | 73 | 0 | 0/2 0/2 0/2 | 0/0 | – | 0/3 · 0 |
| ww2-axis:3 Charkow | Leicht | **3/3** | 0 | 65 | 100 | 4/4 4/4 4/4 | 0/0 | – | 1/3 · 67 |
| ww2-axis:3 Charkow | Normal | **0/3** | 3 | 83 | 50 | 2/4 2/4 2/4 | 0/0 | – | 0/3 · 42 |
| ww2-axis:4 Ardennen | Leicht | **3/3** | 0 | 38 | 100 | 3/3 3/3 3/3 | 0/0 | – | 0/3 · 67 |
| ww2-axis:4 Ardennen | Normal | **0/3** | 3 | 91 | 67 | 2/3 2/3 2/3 | 0/0 | – | 0/3 · 67 |
| ww2-axis:5 Halbe | Leicht | **3/3** | 0 | 48 | 100 | 2/2 2/2 2/2 | 0/0 | – | 0/3 · 0 |
| ww2-axis:5 Halbe | Normal | **0/3** | 3 | 85 | 0 | 0/2 0/2 0/2 | 0/0 | – | 0/3 · 0 |
| ww2-soviet:0 Festung Brest | Leicht | **0/3** | 2 | 93 | 50 | 1/2 1/2 1/2 | 0/0 | – | 0/3 · 50 |
| ww2-soviet:0 Festung Brest | Normal | **0/3** | 2 | 91 | 50 | 1/2 1/2 1/2 | 0/0 | – | 0/3 · 0 |
| ww2-soviet:1 Vor Moskau | Leicht | **2/3** | 0 | 77 | 78 | 3/3 3/3 1/3 | 0/0 | – | 1/3 · 67 |
| ww2-soviet:1 Vor Moskau | Normal | **2/3** | 0 | 76 | 67 | 3/3 0/3 3/3 | 0/0 | – | 2/3 · 78 |
| ww2-soviet:2 Stalingrad | Leicht | **1/3** | 0 | 67 | 33 | 2/2 0/2 0/2 | 0/0 | – | 0/3 · 17 |
| ww2-soviet:2 Stalingrad | Normal | **2/3** | 0 | 67 | 67 | 2/2 2/2 0/2 | 0/0 | – | 0/3 · 0 |
| ww2-soviet:3 Operation Uranus | Leicht | **3/3** | 0 | 55 | 67 | 2/3 2/3 2/3 | 0/0 | – | 0/3 · 0 |
| ww2-soviet:3 Operation Uranus | Normal | **1/3** | 0 | 61 | 56 | 1/3 2/3 2/3 | 0/0 | – | 0/3 · 0 |
| ww2-soviet:4 Prochorowka | Leicht | **0/3** | 0 | 58 | 33 | 1/3 1/3 1/3 | 0/0 | – | 0/3 · 56 |
| ww2-soviet:4 Prochorowka | Normal | **0/3** | 1 | 90 | 0 | 0/3 0/3 0/3 | 0/0 | – | 0/3 · 11 |
| ww2-soviet:5 Operation Bagration | Leicht | **0/3** | 0 | 91 | 0 | 0/3 0/3 0/3 | 0/0 | – | 1/3 · 67 |
| ww2-soviet:5 Operation Bagration | Normal | **0/3** | 0 | 84 | 0 | 0/3 0/3 0/3 | 0/0 | – | 0/3 · 22 |
| ww2-soviet:6 Seelower Höhen | Leicht | **0/3** | 0 | 34 | 33 | 1/3 1/3 1/3 | 0/0 | – | 0/3 · 33 |
| ww2-soviet:6 Seelower Höhen | Normal | **0/3** | 0 | 38 | 33 | 1/3 1/3 1/3 | 0/0 | – | 0/3 · 22 |
| ww2-soviet:7 Berlin | Leicht | **0/3** | 0 | 46 | 17 | 0/2 1/2 0/2 | 0/0 | – | 0/3 · 0 |
| ww2-soviet:7 Berlin | Normal | **1/3** | 0 | 70 | 33 | 2/2 0/2 0/2 | 0/0 | – | 0/3 · 33 |

## 5. Vergleich mit den Hand-Playbooks aus `messung.md`

| Mission | Hand-Playbook Leicht (V7-E) | universeller Kommandeur Leicht | Normal (Playbook · Kommandeur) |
|---|---|---|---|
| Sowjetkrieg 2 Pandschir (`afghan-soviet:1`) | 3/3 | **0/3** | 0/2 · 0/3 |
| WK2 Achse 1 Eben-Emael (`ww2-axis:0`) | 3/3 | **2/3** | 0/2 · 0/3 |
| WK2 Achse 5 Ardennen (`ww2-axis:4`) | 2/3 | **3/3** | 0/2 · 0/3 |
| WK2 Rote Armee 2 Vor Moskau (`ww2-soviet:1`) | 1/3 | **2/3** | 0/2 · 2/3 |
| Ukraine m3 Nacht der Hyperschallraketen (`ukraine:2`) | 3/3 | **1/3** | – · 0/3 |

## 6. Was gelingt, was scheitert – nach Zielart

**Gelingt verlässlich (Leicht meist 3/3, teils auch Normal):**
- *Halten bis Zeitende / Stellung verteidigen* (Brunnen, Höhe 3234, Bastogne, Bachmut, Kunduz-Brücke, Charkow-Haltephase): Halteort aus
  Marker oder Standort, eingraben, Besatzung bleibt. Hier scheiterte der alte Autospieler, weil er die Stellung verließ.
- *Konvoi/Eskorte mit von der Mission geführter Kolonne* (ISAF Versorgungsfahrt, ISAF Abzug, Kursk, Termez): Sicherungsraum vor der
  Spitze, Pioniere räumen die gemeldeten Sperren, bei stehender Kolonne wird die Strecke weiter freigekämpft.
- *Landung* (Omaha, Kreta, Krynky und Eben-Emael auf Leicht 2/3): Boote anlanden, verstreut gelandete Trupps nehmen den jeweils
  nächsten Ort; Pioniere mit Sprengladung gehen an die Anlage am Zielort.
- *Nehmen und Halten mit Markern* (Hürtgenwald, Charkow, Uranus, Gazala, Dunkles Netz, Über die Grenze), *Rückzug/Ausbruch mit Tross*
  (Ardennen, Halbe), *Hinterhalt/Sperre in bezogener Stellung* (Kyjiw, Nachschubroute), *Ladungen entschärfen und Ufer gewinnen*
  (Remagen 2/3).

**Scheitert bzw. unzuverlässig – mit Ursache:**
- *Sonderfähigkeiten als Missionskern* (Krimbrücke: Seedrohnen/Marschflugkörper in richtiger Reihenfolge; Kertsch: Anlanden und
  Sprengen durch Pioniere; Pokrowsk: Drohnenabwehr/EloKa zum richtigen Zeitpunkt; Hyperschall: Luftabwehr-Führung): Der Kommandeur
  setzt Fähigkeiten nur allgemein ein (Feuer auf erkannte Ballungen, Aufklärung, Luftlandung, „im Ziel genannte Fähigkeit am Zielort“).
  Die richtige Reihenfolge steht nur im Funk – nicht maschinell gelesen.
- *Kommandounternehmen/Schleichen* (Adlerhorst, Krim): „unentdeckt“, Wachen einzeln ausschalten, Befreite führen – keine Entsprechung.
- *Verwundetentransport* (Bergung 0/3, Der Korridor 2/3 – dort unter dem alten Wert): Verwundete werden als Schützlinge nachgeführt,
  aber nicht gezielt verladen; die im Ziel genannte MEDEVAC-Fähigkeit wird am Zielort ausgelöst, die Abfolge der Mission (Landezone
  halten, Hubschrauber abwarten, Verwundete dort haben) trifft er nicht.
- *Verborgene Stützpunkte als Ziel* („alle Stützpunkte der Linie“, Salang-Hänge, Seelow, Bagration, Prochorowka-Abwehr): getarnte,
  eingegrabene Gegner außerhalb der Marker werden beim Durchkämmen oft nicht gefunden; das Ziel bleibt offen (viele „offen“-Läufe).
- *Angriff auf ausgebaute Stellungen* (Carentan, Brest-Ausbruch, Berlin, Dünkirchen-Abwehr, El Alamein): frontale Angriffsbewegung
  mit hohen Verlusten; es fehlen Nebel, Flankenwege, Häuserkampf (Handgranaten, Häuser besetzen) und Minengassen für Panzer.
- *Zeitkritische Pionieraufgabe unter Feuer* (Pegasus: Ladung entfernen, bevor die Besatzung zündet): gelingt nur in 1 von 3 Seeds.
- *Luftlandung auf verteidigte Höhen* (Pandschir 0/3, unter dem alten Wert): die Teilgruppen greifen gleichzeitig, aber ohne
  Feuervorbereitung auf die im Briefing genannte Flak-Stellung an (das Hand-Playbook beginnt genau damit).
- *Normal*: Die Missions-KI (Hinterhalte, Bataillonsmörser, Gegenangriffe) macht den frontalen Angriff teuer (Ø Verluste 68 %).
  Siege auf Normal vor allem in Halte- und Eskortmissionen.

**Zielfortschritt geringer als beim alten Autospieler (Leicht):** `afghan-soviet:1`, `ukraine:3`, `ukraine:7`, `ukraine:9`, `ukraine:10`, `ww2-allies:9`, `ww2-soviet:4`, `ww2-soviet:5`. Ursachen: Der alte Autospieler lief alle Marker in
Entfernungsreihenfolge ab und „kannte“ beim Angriff auch nicht sichtbare Gegner; in Missionen, in denen genau das zufällig passt
(Pokrowsk: Marker entlang der Straße; Bagration/Prochorowka: Gegner direkt angehen), schneidet der regeltreue Kommandeur schlechter ab.

## 7. Hinweisschicht (`js/game/autoplayer/hints.js`)

Genau **eine** Mission nutzt einen Hinweis (ohne ihn blieb Termez im Vorversuch offen – 2 von 3 Zielen –, mit ihm 3/3 Siege auf Leicht):

| Mission | Hinweis | Grund |
|---|---|---|
| `af_sov5` Die Brücke von Termez | Ziel `rear`, Textvariante „… über die Brücke“ → Zielart „erreichen“, Ort = Marker „Termez“ | Dasselbe Ziel wechselt von „Brückenkopf halten“ zu „Nachhut über die Brücke“; der Wortvergleich träfe den Marker „Brückenkopf“, gemeint ist das Nordufer |

Alle anderen 45 Missionen laufen ohne Hinweis (25 davon mit ≥ 2/3 Siegen auf Leicht). Ein testweiser Orts-Hinweis für Eben-Emael
(Lage der acht Kampfstände, die die Mission nur kurz einblendet) änderte das Ergebnis des geprüften Seeds nicht und wurde entfernt. Missionen, die mit einem Hinweis (Zielart/Ort/Reihenfolge) vermutlich gewinnbar
würden, aber mehr brauchen als „was und wo“: siehe Abschnitt 6 – dort fehlt Verhalten, nicht Ortswissen. Deshalb wurden dafür
keine Hinweise eingetragen.

## 8. Determinismus – und ein Fund in den Missionen

- Der Kommandeur benutzt keinen Zufall; Entscheidungen hängen nur am Spielzustand. Nachweis: 7 Missionen × Leicht/Normal (Seed 4243)
  zweimal auf frischer Seite → **14/14 Läufe identisch** (`orchestrator/v7/f1/detA.jsonl`, `detB.jsonl`, `tools/autoplayer/det.py`).
- **Fund (nicht behoben, da `js/missions/*` gesperrt):** Mehrere Missionen behalten beim Neustart in derselben Sitzung Zustand am
  Missionsobjekt. Folge im Spiel: „Erneut versuchen“/Neustart derselben Mission verhält sich anders als der erste Start.
  - `this._t` wird in `setup` nicht zurückgesetzt: `afghan_isaf/i1_versorgungsfahrt.js`, `i5_abzug.js`, `afghan_soviet/s1_salang.js`,
    `s2_pandschir.js`, `s5_termez.js` (Zeitlimit „> 1500 s“ und Kolonnentakt laufen vom vorigen Versuch weiter).
  - verdeckte Marker bleiben aufgedeckt: `ww2_axis/c5_ardennen.js` (Sammelpunkt), `ww2_soviet/m1_brest.js` (Ausbruch).
  Deshalb weicht die Reihe mit Seitenwiederverwendung von der mit frischer Seite ab (im Stichprobenvergleich 8 von 14 Läufen gleich,
  alle Abweichungen in genau diesen Missionen). Das Harness nimmt nun standardmäßig eine frische Seite je Lauf.

## 9. Leistung

Rechenzeit des Kommandeurs: Ø **0.74 ms je Spielsekunde** (höchster Laufmittelwert 4.12 ms/s); ein Simulationsschritt des Spiels kostet im selben Lauf Ø 1.75 ms. Längster einzelner Entscheidungstakt: Ø 48 ms, Maximum 237 ms (große Missionen, erster Takt mit Wegsuche-Befehlen für alle Einheiten). Befehle je Lauf Ø 906.
Entscheidungen alle 2 Spielsekunden; dazwischen kostet `update(dt)` nichts. Gemessen im Harness unter Volllast des Rechners
(Lastmittel 8–11 bei 4 Kernen, weitere Agenten).

## 10. Geänderte gemeinsame Dateien

Keine. Neu sind ausschließlich `js/game/autoplayer/*.js` und `tools/autoplayer/*`. Lesezugriffe nutzen vorhandene Schnittstellen
(`game.objectives`, `mission.markers`, `game.fowFor`, `unit.visibleTo`, `game.mapobj.br.list`, `canDo`, `game.command`).

## 11. Annahmen

- Kernarmee im Harness aus (sonst hängt jeder Lauf von früheren Siegen in derselben Sitzung ab).
- Eigene Einheiten mit Missions-KI (`u.ai`, z. B. selbst anmarschierende Verstärkung) und mit den Kennzeichen `convoy`, `column`, `pris`,
  `civ`, `train` gelten als von der Mission geführt und erhalten keine Befehle.
- Kartennamen (`mission.map.features[].name`) und Marker gelten als dem Spieler bekannt; Gegner nur nach Sicht, gegnerische Anlagen
  nur, wenn erkundet; verdeckte Marker und verdeckte Ziele erst, wenn die Mission sie aufdeckt.
- Vergleichswerte „alt“ stammen aus der V7-E-Messung (dt 0,05, Seitenwiederverwendung); die Missionsdateien sind seither unverändert
  (Basis `f553c78`). Die parallel laufenden Missionsänderungen der anderen Agenten sind nicht enthalten.
- Der Routing-Shim `orchestrator/v6/a/route_shim.cjs` hat das Hauptrepo als feste Wurzel; `tools/autoplayer/route.cjs` /
  `route_shim.cjs` sind dieselbe Technik mit wählbarer Wurzel (Standard: diese Arbeitskopie).

## 12. Offene Punkte

1. Abnahme 2 nicht erreicht (26/46 statt 35/46; Zielfortschritt in 8 Missionen unter alt).
2. Größte Hebel (nach Abschnitt 6): Funk/Briefing auswerten (Reihenfolge von Sonderfähigkeiten), Verladen/Verwundetentransport,
   Häuserkampf und Nebel im Angriff, gezielte Suche nach getarnten Stützpunkten (Aufklärer systematisch führen), Minengassen für Panzer.
3. Missionsfund aus Abschnitt 8 (`_t`, aufgedeckte Marker beim Neustart) an die Missions-Agenten.
4. Schwer/Veteran nicht gemessen (nicht verlangt).

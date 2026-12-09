# Universeller Missions-Kommandeur (Autospieler)

Ein Kommandeur für die Spielerseite, der jede Kampagnenmission aus dem Spielzustand heraus selbst plant und **nur über
`game.command`** führt – wie ein Spieler: kein Eingriff in die Simulation, kein Wissen über verdeckte Gegner, kein Zufall.

- Kern (ES-Module, ohne Abhängigkeit vom UI): `js/game/autoplayer/`
- Testharness (Node + Playwright, ohne lokalen HTTP-Server): `tools/autoplayer/`

Der Kern wird **nirgends vom Spiel importiert** (`index.html`/`js/main.js` unverändert). Er wird nur vom Harness per
`import('/js/game/autoplayer/index.js')` in die laufende Seite geladen. Solange das niemand tut, ist das Spiel unverändert.

## Bedienung

```bash
export NODE_PATH=/opt/node-tools/node_modules
node tools/autoplayer/sim.cjs list                                   # Kampagnen und Missionsindizes
node tools/autoplayer/sim.cjs ww2-allies:3                           # eine Mission, Leicht, Seed 4242, 20 Spielminuten
node tools/autoplayer/sim.cjs ww2-allies:3 '{"trace":60}'            # mit Lagezeilen (Ziele, Plan, Kräfte) und Funkverkehr
node tools/autoplayer/sim.cjs all '{"diff":["easy","normal"],"seeds":3,"out":"lauf.jsonl"}'   # volle Messreihe
node tools/autoplayer/sim.cjs all '{"skip":"lauf.jsonl","out":"lauf.jsonl","seeds":3}'       # abgebrochene Reihe fortsetzen
node tools/autoplayer/sim.cjs ukraine:4 '{"mode":"scan"}'            # nur Missionsdaten (Ziele, Marker, Kräfte, Brücken)
node tools/autoplayer/sim.cjs ukraine:4 '{"hints":false}'            # ohne Hinweisschicht spielen
python3 tools/autoplayer/agg.py lauf.jsonl                           # Tabellen (je Mission × Stufe, Kennzahlen)
python3 tools/autoplayer/det.py a.jsonl b.jsonl                      # Determinismus: zwei Reihen mit gleichen Seeds vergleichen
tools/autoplayer/reg_tall.sh 1 reg.log                               # Regression t_all gegen diese Arbeitskopie
```

Optionen (`sim.cjs <missionen> '<json>'`): `diff` (easy|normal|hard|veteran, auch Liste), `mode` (`uni` = Kommandeur, `idle` = keine
Befehle, `scan`), `min` (Spielminuten, Standard 20), `seed`/`seeds` (Standard 4242, Anzahl aufsteigend), `dt` (Simulationsschritt,
Standard 0,2 s), `trace` (Sekunden zwischen Lagezeilen), `hints` (Hinweisschicht an/aus), `out`/`skip` (JSONL), `reuse` (Läufe je Seite, Standard 1),
`opts` (an `createCommander` durchgereicht, z. B. `{"period":2}`).

`ROOT=<Verzeichnis>` spielt einen anderen Stand; Standard ist die Arbeitskopie, in der `tools/autoplayer` liegt. Die Dateien werden per
Playwright-Routing ausgeliefert (`route.cjs`, gleiches Verfahren wie `orchestrator/v6/a/route_shim.cjs`, aber mit wählbarer Wurzel).
Es läuft genau **ein** Browser. Standard ist eine frische Seite je Lauf (`reuse: 1`); `reuse: 6` spart die Ladezeit, aber einige
Missionen behalten beim Neustart in derselben Sitzung Zustand (z. B. `_t`, aufgedeckte Marker) – dann hängt das Ergebnis von der
Reihenfolge der Läufe ab. Für reproduzierbare Zahlen und den Determinismus-Vergleich deshalb `reuse: 1`. Die Kernarmee ist im
Harness abgeschaltet (jeder Lauf unabhängig von früheren Siegen).

Ausgabe je Lauf: `RUN {json}` mit `res` (win|lose|open), `t`, `own`/`lost`/`lossPct`, `kills`, `obj` (erledigte/Pflichtziele), `objs`
(Zustand je Ziel), `err` (Seitenfehler), `nan`, `hash` (Prüfsumme des Endzustands – für den Determinismus-Vergleich), `cmds`
(abgesetzte Befehle), `apMs` (Rechenzeit des Kommandeurs je Spielsekunde in ms), `apMax` (längster Takt), `hinted` (Hinweise genutzt).

## Architektur

```
sense.js     Lagebild: eigene Einheiten nach Rolle (Infanterie, Panzer, Steilfeuer, Pioniere, Tross, Transporter, Luft, See),
             sichtbare Gegner (visibleTo), erkundete Anlagen, erkannte Sperren/Minen, Marker, Brücken, geführte Kolonnen
classify.js  Zielklassifikation: Zieltext → Zielart (halten, nehmen, vernichten, erreichen, begleiten, Pionieraufgabe,
             Nebenbedingung) + Ort(e): Marker per Wortstammvergleich, sonst benannte Kartenobjekte, sonst Himmelsrichtung im Text
hints.js     optionale, deklarative Hinweise je Missions-ID (Zielart/Ort/Reihenfolge), wo Text und Marker nicht reichen
index.js     Commander: Takt (alle 2 Spielsekunden), Aufgabenplanung = aktive Aufgabe in Zielreihenfolge, Halteorte, feste
             Besatzungen, Stoßgruppe; Neubewertung in jedem Takt (Ziel erfüllt/neu/gescheitert, Zähler „(n/m)“, Ort verloren)
tactics.js   Ausführung über Spielerbefehle: überwachen und vorrücken (Infanterie voraus, Panzer dahinter, nicht in erkannte
             Pak fahren), Halten (Plätze, eingraben, Blickrichtung), Marsch/Rückzug, Eskorte, Pioniere (Brücke, Sperren,
             Minen), Transporter/Boote (absitzen, anlanden), Nachschub, Tross, Aufklärer, Unterstützungsfeuer
```

Ablauf je Takt: `sense` → `readTasks` (Klassifikation, mit Zwischenspeicher) → `makePlan` → `Tactics.execute`.

**Planung.** Pflichtziele werden in Anzeige-Reihenfolge abgearbeitet. Die erste offene Aufgabe mit Ort wird zur *aktiven Aufgabe* der
Stoßgruppe (Angriff, Durchkämmen, Marsch, Eskorte, Suche). Halteziele legen *Halteorte* fest; wer zu Beginn dort steht, bleibt als
Besatzung. Ein genommener Ort gilt als gesichert, wenn eigene Kräfte darin stehen und einige Sekunden kein Gegner zu sehen ist; dort
bleibt eine Besatzung zurück, der Rest geht zum nächsten Ort. Steigt der Zähler im Zieltext, gilt der gerade bearbeitete Ort als
erledigt. Gibt es keine Angriffsaufgabe mehr, werden alle Kämpfer auf die Halteorte verteilt (eingraben, Blickrichtung zur Bedrohung).

**Wissen.** Gegner nur über `u.visibleTo(team)`, Anlagen nur wenn erkundet (`fow.isExplored`), Minen/Sperren nur wenn entdeckt. Orte
kommen aus Markern, Kartennamen und Hinweisen (alles, was der Spieler im Briefing und auf der Karte sieht).

**Determinismus.** Der Kommandeur benutzt keinen Zufall; alle Entscheidungen hängen nur am Spielzustand (Reihenfolgen nach Einheiten-id).
Er läuft im Simulationsschritt (`cmdr.update(dt)`), die Befehle gehen über das Kommandosystem und landen damit im Wiederholungs-/
Speicherprotokoll.

**Leistung.** Entscheidungen alle `period` = 2 Spielsekunden; Messwert `apMs` in jeder Ergebniszeile.

## Einbindung als Mitspieler (später)

```js
import { createCommander } from './game/autoplayer/index.js';
const cmdr = createCommander(game, { player: spielerId, period: 2, hints: true });
// im Simulationsschritt des Hosts:
cmdr.update(dt);
```
`player` ist die Spieler-id (Koop-Mitspieler oder KI-Gegner mit eigenen Zielen); der Kommandeur liest dessen Team und befehligt nur
Einheiten mit `owner === player`. In dieser Aufgabe ist er bewusst **nicht** ins Spiel eingebunden.

## Hinweise ergänzen (`js/game/autoplayer/hints.js`)

Nur wenn ein Ziel nicht maschinell lesbar ist. Ein Hinweis sagt, **was** ein Ziel ist und **wo** es liegt – nicht, wie man es löst.

```js
export const HINTS = {
  'missions-id': {                       // mission.id (siehe `sim.cjs list`)
    passive: ['tag'],                    // eigene Einheiten mit diesem Kennzeichen führt die Mission selbst
    order: ['zielA', 'zielB'],           // Reihenfolge, falls sie von der Anzeige abweicht
    objectives: {
      zielA: { kind: 'destroy', at: [x, z, r] },          // Zielart + Ort (Koordinaten wie im Briefing/Marker)
      zielB: { kind: 'hold', marker: 'Brückenkopf' },     // Ort über Marker-Beschriftung (Regex)
      zielC: { kind: 'ignore' },                          // Ziel nicht aktiv verfolgen
      zielD: { force: true },                             // optionales Ziel trotzdem verfolgen
    },
  },
};
```
Zielarten: `hold`, `capture`, `destroy`, `reach`, `escort`, `eng`, `ignore`. Vorgehen: Mission mit `{"trace":60}` spielen, in der
Lagezeile `T{…}` prüfen, wie die Ziele klassifiziert wurden (`ziel:art+Anzahl Orte`), und nur das Fehlende ergänzen.

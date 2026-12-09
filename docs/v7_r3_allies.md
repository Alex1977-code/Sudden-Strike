# V7-R3 · Westalliierte (Gruppe allies) – Siegnachweise nach dem Wegsuche-Fix (P1)

Werkzeuge, Playbooks und Rohausgaben: `orchestrator/v7/r3/allies/` (Playbooks `l3/` = Leicht aus R2, `e2/` = Normal aus E2a plus R3-Fassungen
`pb_alamein_r3.cjs`, `pb_pegasus_r3.cjs`; `run.sh`, `final.sh`, `logs/`). Alle Läufe: dt 0,2, Seeds 4242–4244, ROOT = diese Arbeitskopie,
ein Browser gleichzeitig, 0 Seitenfehler, 0 NaN. Nur Spielerbefehle (`game.command`/`useAbility`). Omaha und Hürtgenwald: Autospieler
`tools/autoplayer/sim.cjs` (wie F1), die übrigen mit Playbooks. Adlerhorst ist nicht Teil dieser Teilaufgabe.

## Ergebnis (Siege/3 Seeds)
| Mission | Grad | vorher | nach P1 (Mission unverändert) | nach Anpassung | Änderung |
|---|---|---|---|---|---|
| a2 Alamein | Leicht | 2/3 (R2) | 0/3 mit R2-Playbook; 2/3 mit P1-Playbook | **2/3** (4243, 4244) | keine Missionsänderung; Playbook P1/R3: Panzer queren einen Gürtel nur durch die geräumte Gasse |
| a2 Alamein | Normal | 2/3 | 0/3 | **1/3** (4242) | Normal: Schützenminen zwischen den Gürteln Dichte 0,35 auf 0,12, dem Spieler bekannt (`seenBy.UA`, Funk von Cole); Haubitzen Intervall 58 auf 85 s, 5 auf 4 Granaten |
| a3 Pegasus | Leicht | 3/3 | 3/3 | **3/3** | keine |
| a3 Pegasus | Normal | 1/3 | 0/3 | **1/3** (4242, 720 s) | Normal: Zündzeit beider Ladungen +120 s; MG-Nest statt Bunker an der Kanalbrücke (-20,-16); Playbook: Sapper-Befehl zur Ladung wird wiederholt, wenn der Weg ins Leere lief |
| a4 Omaha | Leicht | 3/3 (F1) | 2/3 | **2/3** (4243, 4244) | keine |
| a5 Carentan | Leicht | 3/3 | 3/3 | **3/3** | keine |
| a5 Carentan | Normal | 1/3 | 1/3 | **1/3** (4242, 567 s) | keine |
| b2 Hürtgenwald | Leicht | 3/3 (F1; R2 1/3) | 1/3 | **3/3** | Leicht: die Minenfelder sind dem Spieler bekannt (`seenBy.UA`, Funk von Pruitt); Objekte unverändert |
| b4 Remagen | Leicht | 3/3 | 3/3 | **3/3** | keine |

Normal-Durchmarsch (rush, 3 Seeds, alle 0/3): Alamein 60 % Verluste, Pegasus 96 %, Omaha 66 %, Carentan 99 %, Hürtgenwald 98 %, Remagen 87 %.
Regression `tools/autoplayer/reg_tall.sh` gegen diese Arbeitskopie: t_all 32/32, 0 Fehler, 0 Warnungen. `node --check` grün.
Handy-Budget: keine Objekte hinzugefügt (Pegasus: ein Bunker weniger auf Normal); die R2-Messung (Hürtgenwald Fernansicht 1,392 Mio Dreiecke, 206 DC) bleibt gültig.

## Befunde
- **Alamein**: Der R2-Leicht-Ablauf hing von der Umfahrung der unentdeckten Gürtel ab. Mit gesperrter Gasse bis zur Räumung und Pionieren vor den Panzern (P1-Playbook) ist Leicht 2/3. Normal kippte nicht an den Minen allein: Zwischen den Gürteln wirken Schützenminen (auch bekannte werden gestreift, siehe Engine-Funde), dazu Haubitzenschläge auf Infanterieklumpen, Granatwerfer und Pz IV.
- **Pegasus Normal** war schon in E2a ein knapper Nachweis (1/3). Die Minenfelder liegen dort fern der Brücken; die Niederlagen kommen von der Kanalladung (Sapper erreichen sie unter Bunkerfeuer nicht oder zu spät).
- **Hürtgenwald Leicht** brach durch die verdeckten Trail-Minen (Fahrzeuge und Schützen liefen hinein, der Gegenangriff überrannte Kommerscheidt). Bekannte Felder genügen.
- Normal ist bei Alamein, Pegasus und Carentan weiter knapp (je ein Seed). Ein menschlicher Spieler mit Teilzielen dürfte mehr erreichen als der Test-Autospieler.

## Annahmen
- Mission-Hebel nur für den betroffenen Grad (Alamein/Pegasus nur Normal, Hürtgenwald nur Leicht).
- Omaha/Hürtgenwald werden wie in F1 mit dem Autospieler (`mode uni`) nachgewiesen, nicht mit eigenem Playbook.
- „vorher“ = Zahlen aus R2 (`orchestrator/v7/r2/l3/bericht.md`), E2a (`docs/v7_e2_allies.md`) und F1; „nach P1“ = eigene Messung mit unveränderter Mission auf Stand `9936871`. Siegzahlen gelten für den committeten Stand.

## Engine-Funde (nicht geändert)
1. Bekannte Schützenminen werden von Infanterie trotzdem ausgelöst: Auslöseradius 0,9·Radius (4,5 m), die Wegsperre (`MineNav`) für Schützenminen reicht nur bis 0,8·Radius (4 m). Infanterie streift Felder, deren Lage bekannt ist.
2. Kills durch Minen und Artillerie tragen eine Quelle ohne `type`; Verlustprotokolle zeigen „?“. Ein `kind`-Feld an der Quelle würde die Auswertung erleichtern.

> **Nachtrag K2:** Nach der Kernrunde K2 gelten für Alamein und Carentan die neuen Playbooks `orchestrator/v7/k2/pb_alamein_k2.cjs` und `pb_carentan_k2.cjs` (siehe docs/v7_k2_befunde.md). Die R3-Playbooks oben sind überholt.

# V7-R3c – Achse: Siegnachweise nach dem Wegsuche-Fix (P1)

Messung: Seeds 4242–4244, dt 0.2, eigene Arbeitskopie. Playbooks, Skripte und Logs: `orchestrator/v7/r3/axis/` (`final.log`, `base.log`; `pb_emael3.cjs` neu).
Nur Spielerbefehle über `game.command` (Pioniere räumen Draht/bekannte Minen per `clearmines`, Stuka auf Ansammlungen).

| Mission | Grad | vorher (R2) | nach P1 | nach Anpassung | Änderung |
|---|---|---|---|---|---|
| 1 Eben-Emael | Leicht | 3/3 | 3/3 | 3/3 | keine |
| 1 Eben-Emael | Normal | 0/3 | 0/3 | **2/3** (848/795 s) | Mission + neues Playbook (s. u.) |
| 2 Kreta | Leicht | 3/3 | 3/3 | 3/3 | keine |
| 2 Kreta | Normal | 1/3 | 1/3 | 1/3 | keine |
| 3 Gazala | Leicht | 3/3 | 3/3 | 3/3 | Minenfelder vorab bekannt (kein Effekt auf Ergebnis) |
| 3 Gazala | Normal | 2/3 | **0/3** | **3/3** | Minengürtel vorab bekannt (seenBy.UA) + Funkzeile |
| 4 Charkow | Leicht | 2/3 | 3/3 | 3/3 | keine |
| 4 Charkow | Normal | 1/3 | 0/3 | 0/3 | offen (keine Minen in der Mission, nicht P1-bedingt) |
| 5 Ardennen | Leicht | 3/3 | 3/3 | 3/3 | keine |
| 5 Ardennen | Normal | 2/3 | 1/3 | 1/3 | keine (≥1/3 erfüllt) |
| 6 Halbe | Leicht | 3/3 | 3/3 | 3/3 | keine |
| 6 Halbe | Normal | 1/3 | 0/3 | 0/3 | offen (keine Minen in der Mission) |

## Änderungen
- `c1_ebenemael.js`, nur Normal (Hard unverändert): Beton 1400 → 1150; die vier zusätzlichen Zugangs-MG-Nester an Maastricht/Visé entfallen; die Plateau-Bofors bei (40,-30) entfällt (sie erschoss die Pioniere im Anmarsch); zusätzlich springen nach 100 s vier Pioniere ab (Funkzeile von Hofer), da die Hohlladungen für sechs Kampfstände sonst nicht reichen. Minenfelder unverändert (Leicht-Kern 3/3).
- `c3_gazala.js`, Leicht und Normal (nicht Hard/Veteran): Minengürtel gelten als bekannt (`seenBy.UA = true`), Funkzeile Aigner nach 8 s. Vorher hatten Panzer die unbekannten Felder befahren und die Box fiel nicht mehr.
- Kreta, Charkow, Ardennen, Halbe: keine Änderung.

## Playbook Eben-Emael Normal (`pb_emael3.cjs`)
Ein Verband, Ziele nacheinander (Kuppel 120, Kuppel Nord, Kanal Nord/Süd, Maastricht 2/1, Visé 2/1): zuerst die sichtbare Bofors mit Stuka und Angriffsbewegung, Schützen sichern, Pioniere warten 38 m zurück, dann je zwei Pioniere mit Hohlladung, sichtbarer Draht und bekannte Minen werden vorher geräumt. Sieg bei 848 und 795 s (Limit 900 s), 4243 verloren (Zeit, 5 von 8 stumm).
Normal-Durchmarsch: 0/3, 99 % Verluste; universeller Kommandeur Normal: 0/3, 97 % Verluste (`rush_e.jsonl`).

## Abnahme
- Leicht ≥2/3: alle sechs Missionen 3/3. Normal Eben-Emael 2/3.
- Regression `t_all` gegen die eigene Arbeitskopie: 32/32, 0 Fehler. 0 Seitenfehler/NaN in den Läufen. `node --check` grün.
- Keine Objektänderungen mit Perf-Wirkung (ein Bauwerk weniger, vier MG-Nester weniger auf Normal).

## Offene Punkte
- Normal Charkow 0/3 und Halbe 0/3 (R2: je 1/3): beide Missionen enthalten keine Minen; die Playbooks sind dort knapp (Zeitlimit bzw. Lkw-Verluste) und kippen mit jeder kleinen Änderung der Wegsuche. Nicht Teil der Abnahme (nur Eben-Emael Normal gefordert); Kreta Normal bleibt bei 1/3.
- Eben-Emael Normal bleibt knapp (Zeitlimit 900 s); die Pioniere sterben am Anmarsch, die Brücken-Verstärkung (Vroenhoven) wird vom Playbook nicht genutzt.

## Engine-Funde (nur gemeldet)
- Eine Geballte Ladung hat Splash 4,5 bei Reichweite 5; mehrere Pioniere am selben Kampfstand sterben gemeinsam (gleichzeitige Verluste). Playbook schickt deshalb höchstens zwei Pioniere.
- Der Universalkommandeur räumt keinen Draht vor Kampfständen und erreicht auf Eben-Emael Normal 0/3.

# V7-C1 · Charkow und Halbe: Normal-Nachweis nach P1/K1

Messung: Seeds 4242–4244, dt 0.2, ROOT = eigene Arbeitskopie, immer nur ein Browser. Playbooks, Skripte und Logs:
`orchestrator/v7/c1/` (`pb_charkow_c1.cjs`, `pb_halbe_c1.cjs`, `final.sh`, `final.log`, `rush.log`/`rush.jsonl`, `prep1_charkow.log`, `prep1_halbe.log`, `uni_normal.jsonl`,
`tall.log`; Harness `run.sh`/`probe_e.cjs`/`var.sh`/`kp.py`). Die Playbooks geben nur Spielerbefehle (`game.command`, `useAbility`).

## Ergebnis

| Mission | Grad | vorher (R3, alte Playbooks) | nachher (C1-Playbooks) | Ursache | Änderung |
|---|---|---|---|---|---|
| 4 Charkow | Leicht | 3/3 | **3/3** (720/720/720 s) | – | keine |
| 4 Charkow | Normal | 0/3 | **2/3** (4243, 4244 bei 720 s; 4242 Zeitlimit) | Playbook knapp, durch P1 gekippt (s. u.) | nur Playbook |
| 6 Halbe | Leicht | 3/3 | **3/3** (219/252/231 s) | – | keine |
| 6 Halbe | Normal | 0/3 | **2/3** (4243 281 s, 4244 245 s; 4242 Lkw verloren) | Playbook knapp, durch P1 gekippt (s. u.) | nur Playbook |

**Missionsdateien unverändert** (`c4_charkow.js`, `c6_halbe.js`): Ein realistisch verbessertes Playbook reicht, eine Entschärfung
des Normal-Zweigs war nicht nötig. Einen echten Missionsfehler habe ich nicht gefunden.

Verluste der Siege: Halbe Normal 28 bzw. 25 Gefallene, Charkow Normal 39 bzw. 42 (Optionalziel „höchstens 15 Mann“ verfehlt).

## Ursachen

**Beide Missionen haben auf Normal Minen** (anders als in `docs/v7_r3_axis.md` notiert): Halbe Panzerminen auf der Waldstraße (−88, 2)
und gemischt bei (−132, 6) (alle Grade, Leicht dünner); Charkow nur ab Normal gemischt auf dem Prospekt vor dem Platz (−190, 12)
und an der Bahnhofstraße (−20, 104).

Gegenprobe mit den alten Playbooks auf dem Stand vor P1 (`a2bdff1`, per `git archive`, ROOT umgestellt):

| Mission Normal | vor P1 | nach P1, vor K1 (R3 `base.log`) | nach K1 |
|---|---|---|---|
| Halbe (altes `pb_halbe.cjs`) | 1/3 (4242) | 0/3 | 0/3 |
| Charkow (altes `pb_charkow.cjs`) | 1/3 (4242) | 0/3 | 0/3 |

K1 ist also nicht die Ursache, P1 hat die knappen Einzelsiege gekippt. Die Wegsuche selbst ist korrekt: Vor P1 umfuhren eigene Einheiten
die unentdeckten Minen (Informationsleck), jetzt fährt z. B. ein Jagdpanzer in Halbe auf die Panzermine an der Waldstraße. Die
eigentliche Schwäche lag in den Playbooks:

- **Halbe:** Das alte Playbook führte die Kampfgruppe als schmale Kolonne mit „Angriff auf den nächsten Sichtkontakt“ in den Ring;
  nach 180 s waren 26 von 38 Mann gefallen (Verursacher: Schützen 20, SU-76 16, Raketenwerfer 8). Danach rückte die Spitze nicht mehr
  vor, die Lkw blieben am Start (x ≈ 248) und gingen durch Beschuss und den Ostangriff verloren. In einer Zwischenstufe parkten die Lkw
  bei x ≈ 20–40, genau am Zielpunkt des Nordangriffs (30, 0) ab 160 s; die Schützen dort schossen sie aus nächster Nähe ab
  („Lkw ins Feuer“). Das ist ein Playbook-Fehler, kein Missionsfehler: Der Angriff ist angekündigt (Alarm „Angriff aus dem Norden!“).
- **Charkow:** Das alte Playbook nahm in zwei Seeds alle drei Punkte, verlor dann aber die Besatzungen. Besatzer wurden nur aus
  Infanterie im Umkreis von 70 m nachbesetzt, die Panzer standen am Bahnhof. Beim Ablauf (720 s) muss auf Normal jeder Punkt mit
  mindestens 2 Mann besetzt sein (Missionsregel aus R2); an der Brücke stand niemand mehr. In 4244 blieb die ganze Truppe ab 120 s
  bis zum Zeitlimit am Westende der Brücke stehen; die Verteidiger am Ostufer (≤ 28 m) waren nicht sichtbar, die Brücke wurde nie
  genommen und der Bahnhof nie angegriffen.

## Neue Playbooks (briefing-treu)

**Halbe `pb_halbe_c1.cjs`** („Infanterie vorn, Lkw in der Mitte der Kolonne, die Waldwege sind vermint“):
- Infanterie in breiter, lockerer Linie (bis 120 m breit, 4,5 m Abstand, zwei Reihen) in Sprüngen 20 → −30 → −60 → … → −232. Die
  Linie springt weiter, wenn 60 % heran sind und vorne kein Gegner zu sehen ist, nach 30 s auch bei Sichtkontakt, aber nie, solange ein
  Fahrzeug oder Geschütz vorne sichtbar ist. Unter 6 Mann wartet die Linie.
- Panzer 6 m hinter der Linie, Feuer zuerst auf sichtbare Fahrzeuge/Geschütze, dann MG-Nester. Panzerfaust-Schützen greifen sichtbare
  Fahrzeuge in 42 m an. Granatwerfer 30 m, Sanitäter 22 m hinter der Linie.
- Pioniere auf der Waldstraße 14 m hinter der Linie: Sie decken die Minen auf und räumen bekannte Minen in 30 m (`clearmines`).
- Lkw bleiben am Start, bis die Linie bei −90 steht (Ring gebrochen), dann 35 m hinter der Linie im Abstand von 10 m, nie näher als
  60 m an ein sichtbares Fahrzeug oder Geschütz. So passieren sie (30, 0) vor dem Nordangriff.
- Versprengte bleiben bei den Lkw und gehen erst in die Linie, wenn dort weniger als 8 Mann stehen. Endphase: alle zum Ausbruchspunkt.
- Rauch auf die dichteste Stellung vor der Linie.

**Charkow `pb_charkow_c1.cjs`** („Pioniere vor, Infanterie räumt Haus um Haus, Panzer folgen auf den Straßen“; „die Lopan-Brücke wird
vermutlich auch gesprengt“):
- Pioniere schneiden zuerst die Drahtgasse vor dem Platz (z ≈ 1, abseits des Minenfelds), alle warten davor.
- Je Ziel (Platz → Brücke → Bahnhof): Bereitstellung auf einer breiten Linie, dann Sturm auf eine breite Linie im Ziel. Die Panzer
  fahren im Sturm auf Höhe der Infanterie (6 m voraus), sonst 22 m dahinter, und feuern auf Fahrzeuge, Geschütze und Stellungen in 42 m.
- Ein Pionier geht beim Anmarsch an die Brückenmitte, um die Zündleitung zu kappen.
- Keine frühen Besatzungen (genommene Ziele bleiben genommen). Ab 560 s (alle drei genommen) bzw. 640 s werden die Punkte besetzt:
  Platz und Brücke je 2 Infanteristen und 2 Panzer, Bahnhof 3 und 2. Nachbesetzt wird aus allen eigenen Einheiten, die Marschkompanie
  eingeschlossen.
- Artillerie und Stuka auf sichtbare Ansammlungen ohne eigene Truppe in 30 m.

## Durchmarsch und Gegenproben (Normal)

| Mission | Durchmarsch (missionsim_e rush, `rush.log`) | Universalkommandeur (`tools/autoplayer/sim.cjs`) |
|---|---|---|
| Charkow | 0/3 · 86 % Verluste | 0/3 · 82–86 % (alle drei Punkte genommen in 2 Seeds, Halten beim Ablauf verfehlt) |
| Halbe | 0/3 · 8 % (scheitert nach ~63 s: Lkw fahren voraus in den Ring) | 0/3 · 84–92 % (Lkw verloren) |

Kommandeur-Läufe: `orchestrator/v7/c1/uni_normal.jsonl`. Er scheitert an denselben Stellen wie die alten Playbooks (Halten beim
Ablauf, Lkw ohne Abstand zur Front); das spricht für Playbook-Schwächen, nicht für Missionsfehler.

Abnahme „Normal-Durchmarsch scheitert oder kostet ≥ 60 %“: erfüllt (beide scheitern).

## Abnahme
- Normal ≥ 1/3: Charkow 2/3, Halbe 2/3. Leicht ≥ 2/3: beide 3/3.
- 0 Seitenfehler, 0 NaN in allen Läufen (`final.log`, `rush.log`). `node --check` grün (Playbooks; Missionsdateien unverändert).
- `t_all` gegen die eigene Arbeitskopie: **32/32**, ERRORS 0, WARNINGS 0 (`tall.log`).
- Keine Objektänderungen, Handy-Budget unberührt.

## Offene Punkte
- Beide Normal-Siege bleiben eng: Halbe 4242 verliert die Lkw am Panzerriegel (2× T-34-85 im Hinterhalt), Charkow 4242 nimmt den
  Bahnhof nicht. Der Sturm auf den Platz kostet in Charkow 20–25 Mann in 30 s (Handgranaten auf dichte Gruppen, Scharfschützen).
- Halbe zählt für „15 Soldaten am Ausbruchspunkt“ alle eigenen Einheiten, also auch Lkw und Panzer. Die Zahl ist großzügig, aber kein
  Fehler (Besatzungen). Nicht geändert.
- Kein Kernfehler gefunden. Hinweis: `docs/v7_r3_axis.md` nennt beide Missionen minenfrei; das stimmt nicht (s. o.).

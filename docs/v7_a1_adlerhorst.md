# V7-A1 · Adlerhorst auf Normal lösbar (ww2-allies:9, `b5_adlerhorst.js`)

Stand: nach dem Wegsuche-Fix (Commit 9936871). Seeds 4242–4244, dt 0,2, frische Seite je Lauf, ein Browser gleichzeitig.
Werkzeuge und Playbooks: `orchestrator/v7/a1/` (`run.sh`, `probe.cjs`, `pb_adlerhorst_a1.cjs`, Rohausgaben in `logs/`).

## Ergebnis

| Lauf | 4242 | 4243 | 4244 | Siege |
|---|---|---|---|---|
| **Normal nachher**, Playbook `pb_adlerhorst_a1.cjs` | Sieg 1101 s, 5 % | Sieg 1198 s, 32 % | Sieg 1101 s, 0 % | **3/3**, kein Alarm |
| Normal vorher (Mission unverändert), dasselbe Playbook | Sieg 1026 s, 5 % | Sieg 1034 s, 23 % | Sieg 974 s, 23 % | 3/3 – aber nur mit Handgranaten in zwei Häftlingsbaracken |
| Normal vorher, E2-Playbook `pb_adlerhorst_n.cjs` | Niederlage 344 s, 95 % | Niederlage 484 s, 95 % | Niederlage 442 s, 95 % | 0/3 |
| Normal nachher, universeller Kommandeur | Niederlage 132 s | Niederlage 365 s | Niederlage 154 s | 0/3, Ø 58 % |
| **Normal-Durchmarsch (rush)** nachher | Niederlage 160 s, 61 % | Niederlage 134 s, 61 % | Niederlage 127 s, 61 % | **0/3**, Ø 61 % |
| **Leicht nachher**, R2-Playbook `pb_adlerhorst_easy.cjs` | Sieg 462 s, 50 % | Niederlage 243 s, 97 % | Sieg 449 s, 27 % | **2/3** (identisch zu vorher) |
| Leicht nachher, `pb_adlerhorst_a1.cjs` | Sieg 1067 s, 0 % | Sieg 1135 s, 0 % | Sieg 1176 s, 0 % | 3/3 |
| Schwer nachher, `pb_adlerhorst_a1.cjs` (nur zur Einordnung) | Sieg 1208 s, 18 % | – | – | 1/1 |

Verluste % = gefallene eigene Einheiten ÷ alle eigenen Einheiten des Laufs (ohne Häftlinge). In allen Siegen kommen alle 14 Häftlinge
unverletzt durch, 8–11 erreichen den Ausgang vor dem Trupp. 0 Seitenfehler, 0 NaN in allen Läufen. `node --check` grün.
Regression t_all gegen diese Arbeitskopie: **32/32**, ERRORS 0, WARNINGS 0. Der Normal-Lauf ist deterministisch (zweimal identisch,
`final_normal_a1.txt` / `final_normal_a1_b.txt`). Keine Objekte geändert, daher keine neue Handy-Messung.

## Ursache

**Die Werte auf Normal sind nicht zu hart. Die Mission war mit dem bisherigen Vorgehen nicht zu gewinnen, mit dem vorgesehenen schon.**

1. **Vorgehen.** Nachts sehen alle Infanteristen nur etwa 20 m (Scharfschützen 28 m). Das Fernglas des Offiziers ist davon nicht
   betroffen: Steht er 2 s still, klärt er in einem 90°-Kegel 60–80 m auf. Die Scharfschützen treffen auf 44 m und töten einen
   Schützen mit einem Schuss. Wer so vorgeht, bekämpft jeden Posten, ohne selbst gesehen zu werden; die Wachen bekommen kein Ziel,
   der Alarm bleibt aus (Alarmzähler am Ende 15–39 von 70).
   Die früheren Playbooks und der universelle Kommandeur nutzen das Fernglas nicht. Sie gehen auf Schussweite der Gewehre heran,
   werden gesehen, lösen den Alarm aus und werden von Nachbarhilfe, Reserve und Alarmwellen aufgerieben (0/3).
2. **Missionsfehler 1 – Lagerwachen in den Häftlingsbaracken.** Ab Normal besetzt die Missions-KI mit drei der vier Lagerwachen die
   Häftlingsbaracken. Dort sind sie unsichtbar, bis sie schießen. Das Ziel „Wachen im Lager ausschalten“ war nur zu lösen, indem der
   Trupp Handgranaten in die Häftlingsbaracken warf (im Vorher-Lauf je Seed zwei Baracken). Das widerspricht der Vorgabe für das Lager.
   Ein erstes A1-Playbook ohne diesen Schritt blieb in allen drei Seeds mit drei erledigten Zielen am Lager hängen (`a1_04_vorher.txt`).
3. **Missionsfehler 2 – verlassene Flak zählt weiter.** Steigt die Bedienung einer angeschlagenen Flak aus, wird das Geschütz neutral,
   bleibt aber „lebend“. Das Ziel „Radar und beide Flak“ blieb dann bei 2/3 stehen (Seed 4244 in einer Zwischenfassung, `a1_08.txt`).
4. **Briefing-Lücken.** Das Fernglas wurde nirgends erwähnt. Das zweite Minenfeld liegt im Zielkreis des Archivs, genannt war nur
   das Feld vor dem Lager.

## Änderungen an `b5_adlerhorst.js`

Keine Abschwächung. Stärken, Wellen, Alarmschwelle, Zeitlimit, Minen und Reserve auf Normal sind unverändert.

| Änderung | Gilt für | Art |
|---|---|---|
| Lagerwachen beziehen Deckung außerhalb der Baracken (`defendZone(…, garrison: 0)`) | Normal und Schwer (Leicht besetzt ohnehin keine Häuser) | Fehlerbehebung |
| Verlassene Flak zählt als ausgeschaltet (`!u.abandoned`) | alle Grade | Fehlerbehebung |
| Briefing: neuer Absatz zum Nachtglas des Offiziers; Minen „vor dem Lager und an der Zufahrt zum Verwaltungsbau – Pioniere voraus“ | alle Grade | Text |

Die Wachen im Verwaltungsbau (Archiv) bleiben im Gebäude; das ist die härtere Variante und bleibt lösbar (Handgranaten).
Die Baracken-Änderung macht Normal nicht leichter: vorher 974–1034 s bei 5–23 % Verlusten, nachher 1101–1198 s bei 0–32 %.

## Playbook `pb_adlerhorst_a1.cjs`

Nur `game.command` und `useAbility`. Es kennt sichtbare Gegner, erkundete Bauwerke, Kartenmarker, Zieltexte und Meldungen.

- Anmarsch abseits des Passwegs durch den Wald, im Bogen von Osten auf den Grat. Der Offizier führt in 24-m-Sprüngen und sucht nach
  jedem Sprung mit dem Fernglas nach vorn, links und rechts.
- Aufgeklärte Infanterie: Scharfschützen greifen an. Bren und Schützen stehen als lockere Linie beim Offizier und schießen nur, was
  in ihre Schussweite kommt.
- Flak erst, wenn keine Infanterie mehr zu sehen ist, und nur mit den Bren aus 28 m. Radar und MG-Nest am Lager: je ein Pionier mit
  Ladung. Prüfstand: Ladung legen, zurück.
- Archiv: ein Mann in den Zielkreis; feuert der Verwaltungsbau, werfen vier Mann Handgranaten hinein.
- Lager: Beobachtungspunkt wechseln, bis alle Wachen gefunden sind (Osten, Gasse zwischen den Drahtsperren, Westseite). Ab dem Archiv
  geht ein Pionier voraus; die verminte Gasse wird nicht betreten.
- Rückweg westlich am Passweg vorbei, Nebel beim Abmarsch, Befreite hinter dem Offizier.

Einschränkung: Die Wegpunkte und die Lage der verminten Gasse stammen aus der Karte und aus Fehlversuchen (Minentote), nicht allein
aus dem Briefing. Gegnerpositionen sind nicht fest verdrahtet.

In Zwischenfassungen getestet und verworfen (Rohausgaben `logs/a1_05.txt` bis `a1_09.txt`):
- Flak früh mit allen Schützen bekämpfen: Die Schützen laufen in die Radarwache, 36–95 % Verluste.
- Feuerlinie auf Gewehrschussweite um das Ziel: in zwei von drei Seeds Alarm nach 285 s und Trupp aufgerieben.
- Flak nur mit Scharfschützen: Deren Munition war in zwei von drei Seeds vor dem Lager verbraucht.

## Offene Punkte und Meldungen

1. **Normal ist für Kenner des Fernglases jetzt eher leicht** (3/3 ohne Alarm, auch Schwer 1/1). Ursache ist die Engine: Das Fernglas
   ist von der Nachtsicht ausgenommen, die Wachen haben keinen Beobachter. Wer das anziehen will, sollte dort ansetzen oder den Wachen
   Streifen geben; das war nicht Teil dieser Aufgabe und wurde nicht geändert.
2. **Universeller Kommandeur bleibt auf Normal bei 0/3.** Er nutzt weder Fernglas noch Umgehung.
3. **Leicht 4243 mit dem R2-Playbook bleibt eine Niederlage** (2/3 reicht für die Abnahme; vorher wie nachher gleich).
4. **Engine (nur gemeldet):** Die Missions-KI besetzt beliebige Häuser, auch solche, die eine Mission als Schutzobjekt versteht.
   Andere Missionen mit Lagern, Lazaretten oder Zivilhäusern sollten ihre Wachen ebenfalls mit `garrison: 0` anlegen.
5. **Engine (nur gemeldet):** Ein verlassenes Geschütz bleibt als lebende, neutrale Einheit mit seinen Tags stehen. Missionsziele,
   die Geschütze nach Tag zählen, bleiben dadurch hängen (hier lokal behoben).
6. Die Flak auf dem Grat entdeckt Schützen bis etwa 23 m (Höhenbonus). Gewehrschützen auf 25 m sind dort nicht sicher.

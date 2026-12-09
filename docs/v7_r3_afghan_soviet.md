# V7-R3a Afghanistan/Rote Armee/Tutorial nach dem Wegsuche-Fix (P1)

Stand: Commit 9936871 (P1). Messung mit den Playbooks aus R2/E2 (nur `game.command`/`useAbility`, briefing-treu), `probe.cjs`/`probe_e.cjs`
gegen diese Arbeitskopie (ROOT), dt 0,2 s, Seeds 4242-4244, frische Seite je Lauf, 0 Seitenfehler, 0 NaN in allen Läufen.
Playbooks und Rohdaten: `orchestrator/v7/r3/afghan_soviet/` (`rr.sh <dir> <pb> <cid:idx> <diff>`, `logs/`, `raw/`; neu: `t3/pb_t3.cjs`).

**Ergebnis: Keine Missionsänderung nötig.** Alle neun Missionen erfüllen die Abnahme (Leicht 3/3, Normal >= 1/3) mit den bestehenden Playbooks,
die Pioniere bzw. Räumtrupps ohnehin vor die Sperren schicken. Keine Datei unter `js/` geändert.

| Mission | Grad | vorher (R2/E2) | nach P1 | nach Anpassung | Änderung |
|---|---|---|---|---|---|
| ISAF 1 Versorgungsfahrt | Leicht | 3/3 | 3/3 (223-226 s) | 3/3 | keine |
| ISAF 1 | Normal | 3/3 | 3/3 | 3/3 | keine |
| ISAF 3 Bergung | Leicht | 3/3 | 3/3 (351-361 s) | 3/3 | keine |
| ISAF 3 | Normal | 2/3 | 1/3 (4243 Sieg 429 s; 4242 Landezone-Frist, 4244 Patrouille verloren) | 1/3 | keine (Soll >= 1/3 erfüllt) |
| ISAF 5 Abzug | Leicht | 3/3 | 3/3 (359 s) | 3/3 | keine |
| ISAF 5 | Normal | 3/3 | 3/3 | 3/3 | keine |
| SU 3 Nachschubroute | Leicht | 3/3 | 3/3 (538-550 s) | 3/3 | keine |
| SU 3 | Normal | 3/3 | 3/3 (553-576 s) | 3/3 | keine |
| Tutorial T3 Gefechtsübung | Leicht/Normal/Schwer/Veteran | nicht gemessen | 3/3 je Grad (180-210 s, 4-7 von 7 Einheiten übrig) | 3/3 je Grad | keine |
| Moskau | Leicht | 3/3 | 3/3 (232-407 s) | 3/3 | keine |
| Moskau | Normal | Autospieler 2/3 (Playbook 0/3) | Autospieler 2/3 (4243, 4244 Sieg), Playbook 0/3 | 2/3 | keine |
| Prochorowka | Leicht | 3/3 | 3/3 (602-733 s) | 3/3 | keine |
| Prochorowka | Normal | 2/3 (E2) | 3/3 (886/1213/1053 s, 20-25 Gefallene) | 3/3 | keine |

Normal-Durchmarsch (`missionsim_e rush`, 25 min, 3 Seeds): ISAF 1 0/3 (Konvoi kommt nicht an), ISAF 3 0/3, ISAF 5 0/3 (Lager nach 71 s überrannt),
SU 3 0/3, Moskau 0/3 (95 % Verluste), Prochorowka 0/3 (93 %). Der Durchmarsch scheitert überall.

## Befund je Mission

- **Minenfelder der Missionen** (`mines()` in `afghan_isaf/_l2.js`, Kit-Minenfelder in Moskau/Prochorowka) sind verdeckt; sie sperren die Wegsuche
  des Spielers jetzt erst nach Aufklärung. Die Playbooks gehen mit Pionieren/Drohne vor (ISAF 1: Sperren, ISAF 3: Landezone, ISAF 5: Sperre/IED,
  SU 3: Seitental) und räumen gezielt; das Verhalten ist deshalb von P1 kaum berührt.
- **ISAF 3 Normal** ist die einzige Verschlechterung (2/3 -> 1/3). Die Ausfälle entsprechen den schon in R2 dokumentierten Playbook-Schwächen (Landezone-Minen,
  Patrouille unter Feuer), nicht einem Minenpfadfehler; Abnahme erfüllt, daher keine Entschärfung.
- **Tutorial T3**: Die Minensperre ist `noBlock` und `seenBy.UA = true` gesetzt (bekannt von Anfang an); die Übung bleibt auf jedem Grad lösbar. Neues Playbook
  `t3/pb_t3.cjs` folgt den Übungsschritten (inkl. "Weiter" bei Infoschritten) wie ein Einsteiger.
- **Moskau Normal**: Der Nachweis stammt vom Autospieler (E-Bericht: 2/3); das Pionier-Playbook kam schon in R2 nicht über die Pak-Sperre (0/3). Unverändert.

## Annahmen

- "vorher" = Messwerte aus R2 (L2, L4), E (Moskau Normal Autospieler) und E2 (Prochorowka Normal); "nach P1" = diese Messung auf Commit 9936871.
- Für Moskau Normal gilt der Autospieler-Nachweis (Autospieler läuft die Minenfelder an, ohne Spielerwissen), weil es kein Normal-Playbook gibt.
- `t_all`-Regression nicht neu gelaufen, da keine Code- oder Missionsdatei geändert wurde (Stand = P1).

## Engine-Funde

- Keine neuen. Hinweis: Tutorial-Infoschritte brauchen "Weiter" (UI); ein Autospieler ohne diesen Klick bleibt bei `welcome` stehen (`sim.cjs` schließt `tutorial` bewusst aus).

# V7-E2b – Rote Armee: Normal-Gewinnbarkeit Festung Brest und Prochorowka

Arbeitskopie `worktree-agent-a6477e3d7097d424f` (Basis `9b5c99a`). Playbooks und Werkzeuge: `orchestrator/v7/e2/soviet/`
(gitignored; dieser Bericht liegt zusätzlich unter `docs/v7_e2_soviet.md`). Läufe mit `probe_e.cjs` (frische Seite je Lauf,
dt 0,2, Seeds 4242–4244, ein Browser), Durchmarsch mit `missionsim_e.cjs` (mode rush, 30 min).

Nachspielen: `cd orchestrator/v7/e2/soviet && PB=./pb_brest_n.cjs ./rs.sh pbx.cjs ww2-soviet:0 normal` bzw.
`PB=./pb_proch_n.cjs ./rs.sh pbx.cjs ww2-soviet:4 normal` (Rohdaten `raw_pb_*_normal_<seed>.json`; mit `PBP='{"dbg":1}'` und
`./run.sh` + `show.py` ausführliches Protokoll). Hilfsproben: `pb_info.cjs` (Lage), `pb_map.cjs` (Wasser-Raster), `pb_los.cjs` (Sichtlinien).

## Ergebnis

| Mission | Normal vorher (R2-Playbook) | Normal nachher (E2-Playbook) | Mission geändert |
|---|---|---|---|
| Festung Brest (`ww2-soviet:0`) | 0/3 | **3/3** | nein |
| Prochorowka (`ww2-soviet:4`) | 0/3 | **2/3** | nein |

Beide Missionen sind auf Normal mit einem briefing-treuen Playbook lösbar. Eine Abschwächung von Normal war nicht nötig;
`js/missions/ww2_soviet/*` ist unverändert. Damit entfallen die Leicht-Nachprüfung und das Handy-Budget (keine Objekte geändert).

## 1. Festung Brest – `pb_brest_n.cjs`

**Warum das R2-Playbook scheiterte:** Die Garnison blieb in den Häusern, in denen sie startete (West- und Ostflügel), und wurde
von allen vier Angriffswellen getroffen (33 → 12 Einheiten bis zum Ausbruchsbefehl). Beim Ausbruch lief die Infanterie offen
gegen den Riegel: die Wache liegt eingegraben, sieht weiter als unsere Schützen, und die Pak am Tor schießt Infanterie auf 43 m.

**Playbook-Idee (Briefing: „Haltet den Ring … nach Osten über das Cholmer Tor … am Tor liegt eine Pak getarnt … sobald wir
raus sind, setzen sie nach“):**
- *Halten:* Die Garnison sammelt sich im Ostteil des Kasernenrings: Westgruppe und Offizier in die Garnisonskirche, Ostgruppe
  und Sanitäter in den Südflügel des Cholmer Tors, MP-Schützen/DP und Panzerbüchsen in den Nordflügel. Granatwerfer zwischen den
  Torflügeln, die beiden ZiS-3 an den Ostrand des Hofs, Lkw und BA-64 hinter die Kirche. Damit hält die Garnison den Ring dort,
  wo der einzige Ausbruchsweg liegt; die Wellen aus Süden/Westen laufen auf den leeren Hof, die Ostwelle wird aus den Torhäusern
  abgewiesen. Granatwerfer halten ihr Ziel (kein Zielwechsel, der das Nachladen abbricht), Feuer gebündelt auf sichtbare Fahrzeuge.
- *Ausbruch (ab 420 s):* Lkw und BA-64 protzen die ZiS-3 auf; die Infanterie geht über die Cholmer Brücke und um das Ende des
  äußeren Wallgrabens in einen Bereitstellungsraum südöstlich des Riegels (außer Reichweite der Torpak). Der Offizier stellt sich
  dort auf und klärt mit dem Fernglas die eingegrabene Wache auf; Granatwerfer (vom Lkw versorgt) belegen sie. Die Wache verlässt
  teils ihre Löcher und läuft in das Feuer der Bereitstellung. Sobald ≤ 4 Riegel-Infanteristen übrig sind (oder nach 60 s),
  stürmt die Infanterie in Sprüngen durch die Gasse zwischen Grabenende und Pak-Reichweite und sammelt sich im Westteil des
  Sammelraums; die abgeprotzten ZiS-3 bekämpfen MG-Nest und Pak. Die Torflügel-Besatzung (2 Schützen + Panzerbüchsen) bleibt als
  Nachhut und hält die Verfolger kurz auf.

| Seed | Ergebnis | Zeit | Verluste (gefallen / eingesetzt) | Sanitäter (optional) |
|---|---|---|---|---|
| 4242 | **Sieg** | 529 s | 14/33 = 42 % | verloren |
| 4243 | **Sieg** | 571 s | 17/33 = 52 % | verloren |
| 4244 | **Sieg** | 539 s | 12/33 = 36 % | verloren |

Gegenprobe R2-Playbook `pb_brest.cjs`, Normal 4242: Niederlage nach 575 s (alle gefallen) – wie im R2-Bericht (0/3).

## 2. Prochorowka – `pb_proch_n.cjs`

**Warum das R2-Playbook scheiterte:** Die Panzer fuhren jeder sichtbaren Feindeinheit im Umkreis von 110 m entgegen und
wurden einzeln von Panther/Tiger (Reichweite 46/47 m gegen 40 m der F-34) abgeschossen; die Infanterie lag in einem dichten
Block an der Pak-Front (Nebelwerfer-Ziel). Nach dem Stoß blieben 6 Panzer, die den Sowchos nicht nehmen konnten.

**Playbook-Idee (Briefing: „Pak-Front hält … die Panzer greifen erst an, wenn der erste Stoß gebrochen ist … nah ran, Gelände als
Deckung, Rauch und Artillerie – und Geduld … Nebelwerfer, wo sich viele zusammendrängen … Sowchos: Panzergräben, Minen,
Pak getarnt in den Flanken … Höhe gegen den Gegenstoß halten“):**
- *Abwehr:* Pak-Front bleibt in Stellung. Panzer stehen hinter der Höhe (Osthang, außer Sicht), Infanterie locker verteilt und
  eingegraben am Hinterhang, Lkw neben der BM-13. Der Offizier beobachtet von einem Punkt nordöstlich der Kuppe mit freier
  Sicht (per Sichtlinienprobe `pb_los.cjs` ermittelt) mit dem Fernglas den Sammelraum der Wellen auf der Kuppe. Darauf:
  Katjuscha-Salven, Artillerie, BM-13 (Reichweite 170 m) und Granatwerfer; Il-2 nur auf Tiger/Panther. Panzer schießen nur auf
  Fahrzeuge, die ≤ 40 m vor mehreren eigenen Rohren auftauchen (Feuer gebündelt auf das Ziel, das die meisten Rohre erreicht);
  bricht ein Panzer bis 30 m ein, ziehen die Panzer im Umkreis von 55 m zusammen. Bergepanzer setzt beschädigte Panzer instand.
- *Durchkämmen (ab 560 s):* Panzer geschlossen über die Kuppe und den Bahndamm entlang bis zum Aufmarschraum der Wellen,
  Infanterie 45 m dahinter, Offizier mit Fernglas voraus auf den nächsten Wegpunkt. Ist das Feld abgekämmt, geht es – wie
  befohlen – zum Sowchos (auch wenn Versprengte sich dorthin abgesetzt haben und das Abwehrziel deshalb noch offen ist).
- *Sowchos:* Offizier klärt mit dem Fernglas auf, Feuer auf erkannte Stellungen; Pioniere räumen die Minengasse in der Lücke des
  Panzergrabens; Panzer mit Infanteriebegleitung durch die Gasse, dann in den Stützpunkt; erkannte Fahrzeuge im Stützpunkt
  bekämpfen alle Panzer gemeinsam. Ohne erkannte Verteidiger kämmen die Panzer den Sowchos im Kreis ab; Schützentrupps gehen an
  die Häuser (deckt eine Besatzung auf), erkannte Feindbesatzungen werden von Panzern und mit Handgranaten bekämpft.
- *Höhe 252,2:* wird in allen Siegläufen nebenbei genommen und gehalten (Tross und Granatwerfer stehen am Osthang; nach der
  Einnahme folgt der Gegenstoß, die Höhe bleibt besetzt). Für den Fall, dass sie noch offen ist, besetzen die Panzer die Kuppe und
  gehen danach in Hinterhangstellung am Ostrand (36–40 m) – das Ziel verlangt am Ende ≥ 2 eigene Einheiten im Umkreis von 42 m.

| Seed | Ergebnis | Zeit | Verluste (gefallen / eingesetzt inkl. Verstärkung und Besatzungen) |
|---|---|---|---|
| 4242 | Niederlage (Zeitlimit; Stoß gebrochen, Sowchos-Sturm mit zu wenigen Panzern gescheitert) | 1500 s | 59/65 = 91 % |
| 4243 | **Sieg** | 1023 s | 37/59 = 63 % |
| 4244 | **Sieg** | 915 s | 16/57 = 28 % |

Gegenprobe R2-Playbook `pb_prochorowka.cjs`, Normal 4242: Niederlage (Zeitlimit, Sowchos und Höhe offen) – wie R2 (0/3).

## 3. Durchmarsch auf Normal (Mission unverändert, zur Kontrolle neu gemessen)

| Mission | Siege | Ø Verluste | Ziele |
|---|---|---|---|
| Festung Brest | 0/3 | 94 % | 0/2 ×3 (Garnison nach 125–144 s aufgerieben) |
| Prochorowka | 0/3 | 94 % | 1/3 ×3 (alle gefallen nach 285–455 s) |

## 4. Prüfungen

- 0 Seitenfehler, 0 NaN in allen Läufen (Playbook-Läufe, Durchmarsch).
- `node --check` grün für alle Playbooks/Hilfsdateien in `orchestrator/v7/e2/soviet/` (`*.cjs`). Keine Spieldatei geändert.
- Regression `tools/autoplayer/reg_tall.sh` (t_all) gegen diese Arbeitskopie: **SUMMARY 32/32, ERRORS 0, WARNINGS 0**.
- Handy-Budget: nicht betroffen (keine Objekte/Missionen geändert).

## 5. Annahmen

- *Briefing-treu* heißt: nur `game.command` (move/attack/garrison/ungarrison/dig/stance/binoculars/hitch/unhitch/clearmines/
  repair/grenade/ability/stop), Vorgehen wie Briefing/Funk es nahelegen. Die Hülle `pbx.cjs` setzt nur Playbook-Parameter (`S.P`).
  Der Diagnose-Hörer auf das Ereignis `kill` ist nur mit `dbg` aktiv und liest nur (in den Messläufen aus).
- Missionswissen, das die Playbooks nutzen: Lage der Torpak in Brest (Briefing nennt sie; die Gasse hält 44 m Abstand),
  Sichtpunkt des Offiziers auf die Kuppe (Prochorowka), der Anmarschweg der Wellen entlang des Bahndamms (Briefing) als
  Kammlinie, die Lücke im Panzergraben vor dem Sowchos (Briefing: „Panzergräben und Minen … Pioniere voraus“).
- „Halten“ in Brest heißt: Teile des Kasernenrings halten, nicht jedes Haus. Die Garnison konzentriert sich am Cholmer Tor.
- Prochorowka: Das Playbook geht nach dem vollständigen Abkämmen des Feldes zum Sowchos über, auch wenn das Abwehrziel noch offen
  ist (ein Spieler sieht nur ein leeres Feld).
- Lastbedingt nur ein Browser zur Zeit; deterministische Läufe (gleiche Version + Seed = gleiches Ergebnis).

## 6. Offene Punkte und Beobachtungen (nur gemeldet, nichts geändert)

- **Engine (`js/game/unit.js`, Angriffsbefehl, laut Code):** Steht das befohlene Ziel innerhalb der Mindestschussweite einer
  Steilfeuerwaffe (Granatwerfer 14 m, BM-13 40 m), gilt es als „nicht in Reichweite“, und die Einheit fährt **auf das Ziel zu**
  statt stehen zu bleiben oder abzusetzen. Vermutlich so verlor Prochorowka 4243 (Zwischenstand) seine BM-13 an einen Panther.
  Das Playbook stoppt solche Befehle selbst; ein Spieler bekommt keinen Hinweis.
- **Karte Brest (`js/maps/places/brest.js`):** Der Damm `causeway [[156,120],[176,140]]` liegt neben dem äußeren Wallgraben
  statt darüber; die Straße Cholmer Tor → Osten kreuzt den Graben bei etwa (163, 100) ohne erkennbare Lücke (Rasterprobe
  `pb_map.cjs`). Der Ausbruch führt deshalb um das Grabenende bei (180, 62). Spielbar, aber vermutlich nicht so beabsichtigt.
- **Prochorowka, Abwehrziel:** Ziehen sich ≥ 4 Versprengte der Wellen in den Sowchos zurück (Ausweichen zur Nachbarstellung),
  bleibt „Panzerangriff abwehren“ offen, obwohl das Feld leer ist; die Verstärkung (4 T-34) kommt dann erst nach dem Sowchos-Sturm.
  Beobachtet in 4244 vor der Playbook-Anpassung. Lösbar, aber für Spieler wenig durchschaubar.
- **Prochorowka, Höhe:** Das Ziel zählt jede eigene Einheit; Tross/Granatwerfer am Osthang genügen zum Einnehmen und Halten.
- Prochorowka Seed 4242 bleibt verloren: der Stoß wird gebrochen, aber vor dem Sowchos fallen 7 Panzer durch Panzerschreck-Trupps
  und Restpanzer (Normal ist hart, aber lösbar: 2/3).

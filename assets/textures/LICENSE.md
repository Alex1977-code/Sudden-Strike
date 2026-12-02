# Gebäudetexturen – Lizenz

Alle Bilddateien in diesem Ordner stammen von **ambientCG** (https://ambientcg.com) und stehen unter
**CC0 1.0 Universal (Public Domain Dedication)** – https://creativecommons.org/publicdomain/zero/1.0/ .
Eine Namensnennung ist nicht erforderlich; sie erfolgt hier freiwillig.

Die Texturen wurden mit `tools/textures/prep.py` aufbereitet (Umgebungsverdeckung in die Farbe eingerechnet,
Sättigung/Helligkeit für die Einfärbung über die Materialfarbe angeglichen, auf 1024 px und 512 px verkleinert,
als JPG gespeichert; Plattenbau-Fugen, Lehm-Strohanteile und Schmutzfahnen ergänzt).

| Datei-Präfix   | Verwendung                         | ambientCG-Quelle        |
|----------------|------------------------------------|-------------------------|
| `plaster`      | Kalkputz hell                      | Plaster007              |
| `plaster_old`  | Putz verwittert (Ziegel sichtbar)  | PaintedPlaster016       |
| `brick`        | Ziegel alt/rot                     | Bricks094               |
| `brick_yellow` | Ziegel gelb (Klinker)              | Bricks053               |
| `stone`        | Naturstein/Bruchstein              | Bricks075A              |
| `panel`        | Beton/Plattenbau (mit Fugenraster) | Concrete036             |
| `mud`          | Lehm/Adobe-Putz                    | Concrete012             |
| `corr`         | Wellblech                          | CorrugatedSteel005      |
| `tile`         | Dachziegel                         | RoofingTiles014B        |
| `slate`        | Schiefer                           | RoofingTiles001         |
| `shingle`      | Holzschindeln                      | WoodSiding011           |
| `plank`        | Holzbretter                        | WoodSiding008           |
| `bitu`         | Bitumen-/Flachdach                 | Asphalt022              |

Dateinamen: `<präfix>_<karte>_<größe>.jpg` mit Karte `c` = Farbe (sRGB), `n` = Normale (OpenGL), `r` = Rauheit.

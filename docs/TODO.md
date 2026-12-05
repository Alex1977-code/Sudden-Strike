# TODO

## Englische Sprachversion (zurückgestellt)

Stand: angefangen, auf Wunsch angehalten. Das Spiel bleibt standardmäßig **deutsch**; die Sprachumschaltung in den
Einstellungen ist für Englisch deaktiviert. Vorschau des bisherigen Stands: URL-Parameter `?lang=en`.

Vorhanden:
- `js/i18n.js` – `t()`, `tr()`, `unitName/abilityName/weaponName`, `setLang/getLang`, Browsersprache-Erkennung
  (greift erst, wenn Englisch freigeschaltet ist), Freischaltung per `registerStrings('en', …, { makeAvailable: true })`.
- `js/i18n/en_ui*.js`, `en_units.js`, `engine.js`, `domtr.js` – Oberfläche, Einheiten-/Fähigkeits-/Waffennamen
  (Teil A, nicht abgeschlossen: Stapel D/E unvollständig, Abschlusstest fehlt).
- `js/i18n/runtime.js`, `js/i18n/en_missions/*.js` – Missions-/Kampagnentexte, Funksprüche, Ziele (Teil B, nicht
  abgeschlossen: Ukraine/Tutorial/Westalliierte begonnen, Rote Armee und deutsche Seite offen, Afghanistan leer).

Offen:
1. Teil A fertigstellen (restliche UI-Texte inkl. Speichern/Laden, Medaillen, Schwierigkeit, Sichtlinien-Werkzeug,
   Sprachfunk mit englischer Stimme, Wiederholungen/Zuschauer/Koop), DOM-Restfund-Test = 0.
2. Teil B fertigstellen (alle Kampagnen inkl. Afghanistan), Restquote ≤ 2 % (`window.__i18nMissing`).
3. Danach in `js/i18n.js` `makeAvailable: true` setzen (EN_PREVIEW entfernen).

## Neue Epochen (vorgemerkt, noch nicht begonnen)

Beide Epochen brauchen eine eigene Kampfmechanik (Nahkampf, geschlossene Formationen, Moral/Flucht, Reiterei,
kein bzw. frühes Pulver) – also mehr als nur neue Einheiten und Karten. Umsetzung erst nach Freigabe durch den Nutzer.

### Römer
- Kampagnen-Ideen: Gallischer Krieg (Alesia), Varusschlacht/Teutoburger Wald (aus römischer und germanischer Sicht),
  Hadrianswall/Britannien, ggf. Punische Kriege (Cannae).
- Einheiten: Legionäre (Pilum, Schildkröte/Testudo), Auxiliar-Bogenschützen, Reiterei, Skorpione/Ballisten/Onager,
  germanische und gallische Krieger, Streitwagen (Britannien).
- Mechanik: Nahkampf, Formation (Testudo, Keil, Linie), Ermüdung, Moral, Lagerbau (Pioniere → Wall/Graben),
  Belagerung (Rampe, Turm).

### Dreißigjähriger Krieg (1618–1648)
- Kampagnen-Ideen: Breitenfeld (1631), Lützen (1632), Belagerung von Magdeburg, Nördlingen (1634) – mehrere Perspektiven
  (Kaiserliche/Liga, Schweden, Sachsen). Neutral als Machtkonflikt dargestellt, keine konfessionelle Verherrlichung,
  Zivilisten nie Ziel.
- Einheiten: Pikeniere, Musketiere (Luntenschloss, Salvenfeuer, Nachladezeit), Kürassiere, Arkebusiere/Dragoner,
  Feldgeschütze (Regimentsstücke), Tross.
- Mechanik: Tercio/schwedische Brigade als Formation, Pikenblock gegen Reiterei, Pulverdampf als Sichtbehinderung,
  Wetter (Regen → Lunten versagen).

### Amerikanischer Bürgerkrieg – Nordstaaten/Südstaaten (1861–1865)
- Kampagnen-Ideen: Bull Run, Antietam, Gettysburg (Little Round Top, Pickett's Charge), Vicksburg – beide Perspektiven.
- Einheiten: Linieninfanterie mit Vorderlader (Minié), Scharfschützen, Kavallerie (auch abgesessen), Feldartillerie
  (Napoleon-Kanone, Parrott), Pioniere (Brustwehren, Pontons), Eisenbahn als Nachschub.
- Rahmen: Sklaverei als Kriegsursache nicht verharmlosen, keine Verherrlichung der Konföderation; die
  Konföderierten-Kampfflagge nicht als Symbol/Emblem verwenden (Regimentsfahnen, Uniformfarben genügen). Zivilisten nie Ziel.

### Wilder Westen – Siedler/US-Kavallerie und Indianische Nationen
- Kampagnen-Ideen: Little Bighorn (1876) aus Sicht der Lakota/Cheyenne und der 7. Kavallerie, Red Clouds Krieg
  (Fort Phil Kearny), Postkutschen-/Eisenbahn-Szenarien; kleinere Gefechte mit Reiterei.
- Einheiten: Kavallerie (Karabiner, Revolver), Scouts, Gatling, Planwagen/Fort; Krieger zu Pferd (Bogen, Gewehr,
  Lanze), Späher, Lager.
- Rahmen: Indianische Nationen respektvoll und historisch benannt (Lakota, Cheyenne, Arapaho …), keine Klischees
  oder Karikaturen, keine heiligen/zeremoniellen Gegenstände als Spieldeko; Massaker an Zivilisten
  (z. B. Sand Creek, Wounded Knee) nicht spielbar. Zivilisten nie Ziel.

### Amazonen (Sagenwelt, ausdrücklich fiktional)
- Als Mythos-Epoche gekennzeichnet: Amazonen gegen griechische Heere (Troja-Sage, Themiskyra); Bogenschützinnen
  zu Pferd, Peltasten, Hopliten, Streitwagen. Respektvolle Darstellung, keine sexualisierte Gestaltung.

### Kreuzzüge (1096–1291)
- Kampagnen-Ideen: Belagerung von Antiochia, Hattin (1187), Arsuf/Akkon (1191) – aus Sicht der Kreuzfahrer und
  der Heere Saladins/der Ayyubiden gleichberechtigt.
- Einheiten: Ritter, Fußknechte, Armbrustschützen, Turkopolen, berittene Bogenschützen, Mamluken, Belagerungsgerät
  (Trebuchet, Turm), Wasserversorgung/Hitze als Mechanik.
- Rahmen: neutral als historischer Konflikt, keine Verherrlichung von Religionskrieg, keine Herabsetzung einer Religion;
  Wappen/Heraldik statt religiöser Symbole als Spiel-Embleme; Massaker an Zivilisten (z. B. Jerusalem 1099) nicht
  spielbar. Zivilisten nie Ziel.

## Weitere Ideen (zur Auswahl durch den Nutzer)
- Epochen: Erster Weltkrieg (Grabenkrieg, Somme/Verdun, erste Panzer), Napoleonische Kriege, Koreakrieg.
- Kampagnen-Kernarmee wie im Original: überlebende Einheiten samt Erfahrung wandern in die nächste Mission.
- Nachtgefechte mit Leuchtgranaten/Leuchtspur und Nachtsicht (modern).
- Zivilisten evakuieren als Missionsziel (Schutzaufgabe, nie Ziel).
- Handy-Hochformat: kompaktere Befehlsleiste (Fähigkeiten in ausklappbarem Ring).
- Herausforderungs-Modus (feste Szenarien mit Bestzeit/Wertung), Mod-Austausch über Datei.

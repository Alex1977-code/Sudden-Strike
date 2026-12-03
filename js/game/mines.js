// V6-B: Einzeln gelegte Minen (Pioniere, Kommando {t:'laymines'} in logistics.js) – Typen und Modelle.
//
// mine_at (Panzermine) / mine_ap (Schützenmine): verdeckte Bauwerke (build.hidden) mit genau einer Mine. Für das eigene Team
// sichtbar (kleines Modell mit Markierungsstab, im HUD zusätzlich ein Symbol), für den Gegner unsichtbar, bis sie auslöst oder
// von Pionieren/Aufklärern entdeckt wird (logistics.detectMines). Auslösung und Schaden: logistics.mineTick (mineKind 'at'|'ap').
// Gilt in allen Epochen und Spielmodi (Kampagne ohne Logistikmodus eingeschlossen).
import * as THREE from 'three';
import { registerUnitTypes, UNIT_TYPES } from './unitTypes.js';
import { registerModel } from './models.js';

const MINE_TYPES = {
  mine_at: { name: 'Panzermine', icon: '💣', cls: 'struct', model: 'mine_at', hp: 60, armor: 'struct', sight: 0, radius: 2.4, weapons: [], noAutoTarget: true, laid: true, mineKind: 'at', hidden: true,
    build: { cost: 0, time: 1, w: 2.2, d: 2.2, mines: 1, hidden: true, mineKind: 'at', laid: true }, desc: 'Gelegte Panzermine: für den Gegner unsichtbar, beschädigt Fahrzeuge schwer (Kette). Infanterie ist zu leicht.' },
  mine_ap: { name: 'Schützenmine', icon: '💣', cls: 'struct', model: 'mine_ap', hp: 40, armor: 'struct', sight: 0, radius: 2.6, weapons: [], noAutoTarget: true, laid: true, mineKind: 'ap', hidden: true,
    build: { cost: 0, time: 1, w: 2.4, d: 2.4, mines: 1, hidden: true, mineKind: 'ap', laid: true }, desc: 'Gelegte Schützenmine: für den Gegner unsichtbar, gefährlich für Infanterie.' },
};
registerUnitTypes(Object.fromEntries(Object.entries(MINE_TYPES).filter(([k]) => !UNIT_TYPES[k])));
export const LAY_KINDS = { at: 'mine_at', ap: 'mine_ap' };

// Kleines Modell: halb eingegrabener Minenkörper, Erdring, Markierungsstab mit Fähnchen (rot = Panzermine, gelb = Schützenmine)
let _flagAT = null, _flagAP = null;
function mineModel(kind, K) {
  const { add, box, cyl, M } = K;
  const g = new THREE.Group();
  if (!_flagAT) { _flagAT = new THREE.MeshStandardMaterial({ color: 0xc8402c, roughness: 0.8 }); _flagAP = new THREE.MeshStandardMaterial({ color: 0xe0b52a, roughness: 0.8 }); }
  cyl(g, 0.62, 0.78, 0.07, M.trenchEarth || M.charred, 0, 0.02, 0, 0, 0, 0, 10); // aufgewühlte Erde
  if (kind === 'at') {
    cyl(g, 0.32, 0.34, 0.1, M.darkMetal, 0, 0.07, 0, 0, 0, 0, 12);  // Tellerminen-Körper
    cyl(g, 0.08, 0.08, 0.06, M.darkMetal, 0, 0.14, 0, 0, 0, 0, 8);  // Zünder
  } else {
    cyl(g, 0.12, 0.13, 0.12, M.darkMetal, 0, 0.07, 0, 0, 0, 0, 8);  // Schützenmine
    for (const a of [0, 2.1, 4.2]) box(g, 0.02, 0.1, 0.02, M.darkMetal, Math.sin(a) * 0.05, 0.17, Math.cos(a) * 0.05); // Zünderfühler
  }
  box(g, 0.04, 0.75, 0.04, M.wood, 0.55, 0.37, 0.2);              // Markierungsstab (nur eigene Seite sieht ihn)
  add(g, K.boxG(0.3, 0.18, 0.02), kind === 'at' ? _flagAT : _flagAP, 0.7, 0.66, 0.2);
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return { root: g, height: 0.7 };
}
registerModel('mine_at', (side, type, K) => mineModel('at', K));
registerModel('mine_ap', (side, type, K) => mineModel('ap', K));

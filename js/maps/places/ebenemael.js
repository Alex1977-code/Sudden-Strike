// Fort Eben-Emael 1940 – angelehnt an das Fort auf dem Plateau über dem Albert-Kanal (Caster-Einschnitt).
import { bldg, faceTo, road, river, water, hill, settlement, bridge, landmarksOf } from './_kit.js';

// V5-EMAEL: Festungsplateau als natürliche Anhöhe statt Rhombus mit 20 m tiefem V-Graben („eckig“): abgerundeter,
// leicht unregelmäßiger Umriss (Chaikin-Glättung + seedbasierte Verbeulung), flaches Plateau mit verrauschten Böschungen,
// zum Albert-Kanal hin steiler Abbruch (Caster-Einschnitt). Der historische Fortgraben ist im verdichteten Maßstab entfallen.
function rnd(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function softOutline(pts, iter = 3, wob = 3, seed = 1005) {
  let P = pts;
  for (let k = 0; k < iter; k++) {
    const Q = [];
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; Q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    P = Q;
  }
  const r = rnd(seed);
  let cx = 0, cz = 0; for (const [x, z] of P) { cx += x; cz += z; } cx /= P.length; cz /= P.length;
  return P.map(([x, z], i) => { const d = Math.hypot(x - cx, z - cz) || 1, w = (r() - 0.5) * 2 * wob + Math.sin(i * 0.7) * wob * 0.5; return [Math.round((x + (x - cx) / d * w) * 10) / 10, Math.round((z + (z - cz) / d * w) * 10) / 10]; });
}
// Umriss: Spitze im Norden (Maastricht), lange Kanalseite im Osten, Spitze im Süden (Visé), Westflanke zum Geer-Tal
const PLATEAU = softOutline([[-10, -212], [70, -176], [138, -112], [156, -30], [156, 60], [146, 126], [64, 178], [-10, 198], [-98, 128], [-172, 26], [-160, -62], [-96, -156]]);
const feats = [
  // Albert-Kanal im tiefen Einschnitt am Ostrand des Plateaus
  water([[150, -260], [196, -260], [196, 260], [150, 260]], { depth: 5, bank: 3 }),
  // Plateau: flache Kuppe, Böschung ~24 m mit Rauschen; leichte Wellung der Grasfläche
  { type: 'plateau', poly: PLATEAU, h: 16, edge: 24 },
  hill(-30, -20, 120, 1.4), hill(40, 70, 70, 0.9),
  // Geer-Tal (Süden) und Kanne-Brücke
  river([[-260, 230], [-80, 215], [80, 228], [150, 236]], 8, { depth: 2, bank: 3, name: 'Geer (Jeker)' }),
  ...bridge([[146, 190], [200, 190]], 8, 'Brücke Kanne (gesprengt)', true, 'concrete_beam'),
  road([[-260, 190], [-60, 200], [146, 190]], 7), road([[200, 190], [260, 200]], 7),
  road([[-176, 18], [-192, 80], [-200, 190]], 6, false, { name: 'Zufahrt Bloc 1' }),
  // Kasematten, Kuppeln und Eingang (Gebäude) – Namen wie im Original
  bldg('casemate', -184, 12, 18, 10, faceTo(-184, 12, -165, 30), 1, 'Bloc 1 (Eingang)'),
  bldg('casemate', -20, -150, 12, 8, Math.PI, 1, 'Maastricht 1'),
  bldg('casemate', 30, -110, 12, 8, Math.PI, 1, 'Maastricht 2'),
  bldg('casemate', -40, 120, 12, 8, 0, 1, 'Visé 1'),
  bldg('casemate', 20, 110, 12, 8, 0, 1, 'Visé 2'),
  bldg('panzerkuppel', -10, -10, 8, 8, 0, 1, 'Kuppel 120 (Doppelturm)'),
  bldg('panzerkuppel', -60, -80, 7, 7, 0, 1, 'Kuppel Nord'),
  bldg('panzerkuppel', -50, 60, 7, 7, 0, 1, 'Kuppel Süd'),
  bldg('casemate', 96, -60, 9, 7, -Math.PI / 2, 1, 'Kanal Nord'),
  bldg('casemate', 92, 60, 9, 7, -Math.PI / 2, 1, 'Kanal Süd'),
  bldg('casemate', -100, -10, 9, 7, -Math.PI / 2, 1, 'Mi-Nord'),
];
feats.push(
  settlement('normandy_village', -170, 230, 60, 1940, { mainRoadAngle: 0.05, density: 0.6, cemetery: false }),
  settlement('normandy_village', 235, 120, 42, 1941, { mainRoadAngle: Math.PI / 2, density: 0.55, cemetery: false }),
);

export default {
  id: 'ebenemael', name: 'Fort Eben-Emael', label: 'angelehnt an Fort Eben-Emael (1940)', era: 'ww2', size: 520,
  date: '10. Mai 1940, 04:25 Uhr',
  map: { size: 520, seed: 1005, season: 'summer', palette: 'spring', relief: 2, baseHeight: 4, seaLevel: 0, scatterTrees: 40, features: feats },
  env: { season: 'summer', sunElev: 8, sunAzim: 80, fogDensity: 0.0035 },
  camera: { x: -10, z: -10, dist: 140 },
  landmarks: landmarksOf(feats, [{ name: 'Albert-Kanal', x: 173, z: -150 }, { name: 'Landefläche (Lastensegler)', x: -10, z: -40 }, { name: 'Eben-Emael', x: -170, z: 230 }, { name: 'Kanne', x: 235, z: 120 }]),
  structures: [{ kind: 'bunker', x: -20, z: -165 }, { kind: 'bunker', x: 30, z: -126 }, { kind: 'bunker', x: 104, z: -30 }, { kind: 'bunker', x: 100, z: 30 }],
  spawns: { A: [-10, -40], B: [-200, 60] },
  notes: 'Rhombusförmiges Fort auf einem Plateau mit Graben, steiler Abfall in den Kanaleinschnitt des Albert-Kanals; Kasematten Maastricht 1/2, Visé 1/2, Kanal Nord/Süd, Kuppeln Nord/Süd und der 120-mm-Doppelturm, Eingang Bloc 1; grasbewachsene Oberfläche als Landefläche; Dörfer Eben-Emael und Kanne, Brücke Kanne.',
};

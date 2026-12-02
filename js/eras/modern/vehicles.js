// V4-VEH-A: Fahrzeuge der Epoche „modern 2024–2026“ mit dem Fahrzeug-Baukasten (ersetzt die Registrierungen aus models.js,
// die dort als Fallback stehen bleiben). Knoten wie bisher: root, turret, barrel, muzzle, radar, height. Vorwärts = +z.
// Kennzeichnung: UA = gelb/blaues Band (iff), RU = weiße Raute – keine „Z“-Symbole.
import * as THREE from 'three';
import { registerModel, MODEL_KIT } from '../../game/models.js';
import { VK } from '../../game/models/vehicles_kit.js';
import { buildRiders } from '../../game/models/infantry.js'; // V4-FIX: sitzende Besatzungen aus dem Soldaten-Baukasten
import { mark, tankHull, wedge, turretPrism, basket, upper, trackedBody, wheeledBody, sideHull, truck, cargoBody, mrap, rws, t72, bmp, pickup, marder } from '../../game/models/vehicles_core.js';

const { SEC, put, grp, pbox, pcyl, tube, gShell, gDome } = VK;
const camo = (side) => VK.paint(VK.schemeFor(side));
const mk = (g, side, y, z) => { if (side === 'UA') MODEL_KIT.iff(g, side, y, z, 1.2); else mark(g, side, y, z); };
// Tarnnetz (UA-Artillerie): flach gerollt
const net = (g, side, x, y, z, len) => { if (side === 'UA') VK.roll(g, x, y, z, len, 0.2, VK.mats().canvasG); };

// ============================================================ KAMPFPANZER
// M1A1 Abrams: flacher, kantiger Turm mit großem Heck-Staukorb, sieben Laufrollen, schwere Schürzen
registerModel('m_abrams', (side) => {
  const g = new THREE.Group(), V = VK.mats(), cam = VK.paint(side === 'UA' ? 'tan' : 'ru');
  const tr = VK.tracks(g, { L: 7.6, x: 1.5, w: 0.64, n: 7, r: 0.32, drive: 'rear', ys: 0.8, yi: 0.72, span: 5.2, wheelMat: cam, hidden: true });
  tankHull(g, cam, { wl: 2.3, W: 3.62, ys: tr.top + 0.02, prof: [[-3.95, 0.9, 1.55], [-3.7, 0.5, 1.62], [2.2, 0.48, 1.62], [3.6, 0.55, 1.28], [3.95, 1.0, 1.15, 1.02]] });
  VK.skirts(g, { kind: 'panels', x: 1.83, y0: 0.6, y1: 1.12, zr: -3.6, zf: 3.7, mat: cam, heavy: 3 });
  VK.grille(g, 0, 1.63, -2.9, 2.2, 1.6, 7);
  pbox(g, 2.3, 0.5, 0.12, V.black, 0, 1.3, -3.97, 0, 0, 0, 0.01); // Turbinenabgas
  VK.hatch(g, 0, 1.55, 3.0, 0.3, cam); VK.periscope(g, 0, 1.52, 3.35, 0, 1);
  for (const s of [-1, 1]) VK.light(g, s * 1.5, 1.5, 3.75, 0.1);
  VK.towHook(g, 1.0, -3.95, 1.9);
  const t = grp(g, 0, 1.62, -0.3);
  turretPrism(t, cam, [[-1.6, -2.4], [1.6, -2.4], [1.75, -1.2], [1.75, 0.9], [0.62, 2.2], [-0.62, 2.2], [-1.75, 0.9], [-1.75, -1.2]], 0, 0.78, { ct: 0.06, top: 0.95 });
  basket(t, cam, -1.65, 1.65, -3.25, -2.4, 0.15, 0.5);
  const gn = VK.gun(t, { y: 0.4, z: 2.15, len: 5.5, r: 0.08, r0: 0.13, mat: cam, sleeves: [[0.2, 2.4, 0.035], [3.1, 5.0, 0.03]], evac: [2.45, 0.6, 0.06], brake: 'mrs', mantlet: { w: 0.75, h: 0.55, d: 0.35, mat: cam } });
  VK.sight(t, 0.95, 0.78, 1.0, 0.5, 0.35, 0.55, cam); // Richtschützenvisier
  VK.cupola(t, 0.75, 0.78, -0.6, 0.42, cam, 6); VK.mg(t, 0.75, 1.2, -0.35, 1.2, true, false, cam);
  VK.hatch(t, -0.75, 0.78, -0.6, 0.36, cam); VK.mg(t, -0.75, 1.0, -0.25, 1.0);
  for (const s of [-1, 1]) VK.smoke(t, s * 1.6, 0.6, 0.5, 6, s * 1.25, 0.5);
  VK.ant(t, 1.4, 0.78, -2.2, 2.6, 0.06); VK.ant(t, -1.4, 0.78, -2.2, 2.4, -0.06);
  if (VK.det(2)) { pcyl(t, 0.025, 0.025, 0.5, V.steel, 0.2, 1.03, -1.9, 0, 0, 0, 4); }
  mk(t, side, 0.8, -1.4);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3 });
});
// Leopard 1A5: gegossener, vorn spitz zulaufender Turm mit geschweißtem Zusatzpanzer, L7-Kanone mit Wärmeschutzhülle
registerModel('m_leo1', (side) => {
  const g = new THREE.Group(), V = VK.mats(), cam = VK.paint('flecktarn');
  const tr = VK.tracks(g, { L: 6.9, x: 1.35, w: 0.55, n: 7, r: 0.33, drive: 'rear', ys: 0.82, yi: 0.72, rollers: 4, span: 4.9, wheelMat: cam });
  tankHull(g, cam, { wl: 2.1, W: 3.25, ys: tr.top + 0.02, prof: [[-3.55, 0.9, 1.55], [-3.3, 0.5, 1.65], [1.9, 0.48, 1.65], [3.0, 0.55, 1.3], [3.55, 1.0, 1.15, 1.02]] });
  VK.skirts(g, { kind: 'plate', x: 1.63, y0: 0.82, y1: 1.12, zr: -3.0, zf: 3.1, mat: cam });
  VK.grille(g, 0, 1.66, -2.4, 2.0, 1.5, 6); VK.hatch(g, 0.55, 1.62, 2.25, 0.28, cam);
  for (const s of [-1, 1]) VK.light(g, s * 1.35, 1.5, 3.05, 0.1);
  VK.tools(g, -1.3, 1.66, 0.0); VK.towHook(g, 0.95, -3.55, 1.7);
  const t = grp(g, 0, 1.65, -0.3);
  turretPrism(t, cam, [[-1.25, -2.2], [1.25, -2.2], [1.55, -0.8], [1.5, 0.6], [0.7, 1.6], [-0.7, 1.6], [-1.5, 0.6], [-1.55, -0.8]], 0, 0.9, { ct: 0.14, top: 0.84 });
  pbox(t, 2.2, 0.45, 0.6, cam, 0, 0.3, -2.4, 0, 0, 0, 0.05);
  const gn = VK.gun(t, { y: 0.42, z: 1.55, len: 5.0, r: 0.07, r0: 0.11, mat: cam, sleeves: [[0.2, 2.2, 0.035], [2.9, 4.6, 0.03]], evac: [2.25, 0.55, 0.06], mantlet: { w: 0.65, h: 0.5, d: 0.35, mat: cam } });
  VK.cupola(t, 0.6, 0.9, -0.5, 0.38, cam, 6); VK.hatch(t, -0.6, 0.9, -0.5, 0.33, cam);
  VK.sight(t, 0.55, 0.88, 0.5, 0.42, 0.3, 0.42, cam); VK.mg(t, -0.6, 1.08, -0.2, 1.0);
  for (const s of [-1, 1]) VK.smoke(t, s * 1.45, 0.55, -0.6, 4, s * 1.5, 0.5);
  VK.ant(t, -1.0, 0.85, -1.9, 2.4, -0.06);
  mk(t, side, 0.92, -1.4);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 2.9 });
});
// T-64BV: kleine Laufrollen, Kontakt-1; T-80BV: Gasturbine; „Schildkröte“: T-72B3M mit Vollkäfig
registerModel('m_t64', (side) => t72(side, 't72', { k1: true, cage: false, run: { n: 6, r: 0.29, rollers: 4, spoked: false, span: 4.8, rr: 0.11 }, skirt: 'rubber' }));
registerModel('m_t80', (side) => t72(side, 't72', { k1: true, cage: false, turbine: true, drums: false, run: { n: 6, r: 0.34, rollers: 5, spoked: false, span: 4.8, rr: 0.1 }, skirt: 'rubber', dome: { rf: 1.5, rb: 1.55 } }));
registerModel('m_turtle', (side) => {
  const r = t72(side, 't72', { cage: false });
  const V = VK.mats(), g = r.root, t = r.turret;
  // Turmkäfig (dreht mit) und Wannenkäfig aus Stahlrohr + Blechdach
  const c = grp(t, 0, 0, -0.1);
  pbox(c, 3.4, 0.05, 4.2, V.cage, 0, 1.25, -0.2, 0, 0, 0, 0.01);
  for (const s of [-1, 1]) { for (const z of [-2.2, -0.2, 1.8]) pcyl(c, 0.035, 0.035, 1.25, V.cage, s * 1.68, 0.62, z, 0, 0, 0, 4); pbox(c, 0.04, 0.05, 4.2, V.cage, s * 1.68, 0.4, -0.2, 0, 0, 0, 0.005); }
  pbox(c, 3.4, 0.05, 1.3, V.cage, 0, 0.95, 2.5, 0.55, 0, 0, 0.01);
  if (VK.det(2)) for (let i = 0; i < 7; i++) pbox(c, 0.04, 0.04, 4.2, V.steel, -1.5 + i * 0.5, 1.28, -0.2, 0, 0, 0, 0.005);
  pbox(g, 3.3, 0.05, 2.8, V.cage, 0, 2.45, -2.0, 0, 0, 0, 0.01);
  for (const s of [-1, 1]) for (const z of [-3.2, -0.8]) pcyl(g, 0.035, 0.035, 0.8, V.cage, s * 1.6, 2.05, z, 0, 0, 0, 4);
  pbox(g, 3.0, 0.05, 1.6, V.cage, 0, 2.05, 2.6, -0.35, 0, 0, 0.01);
  mark(g, side, 2.49, -2.0);
  r.height = 3.1;
  return r;
});

// ============================================================ SCHÜTZEN-/RADPANZER
// CV9040: steiler Bug, kantiger Turm mit 40-mm-Kanone
registerModel('m_cv90', (side) => {
  const g = new THREE.Group(), V = VK.mats(), cam = VK.paint(side === 'UA' ? 'flecktarn' : 'ru');
  const L = 6.6, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.15, x: 1.28, w: 0.53, n: 7, r: 0.3, drive: 'front', rollers: 0, skirt: 'panels', hullProf: [[-hl, 0.55, 1.2], [-hl + 0.2, 0.45, 1.25], [hl - 1.0, 0.45, 1.25], [hl, 0.9, 1.2]] });
  upper(g, cam, [[-hl, 1.2, 2.1, 3.1, 2.85], [hl - 1.6, 1.2, 2.1, 3.1, 2.85], [hl - 0.05, 1.2, 1.4, 3.1, 2.85], [hl, 1.2, 1.32, 3.0, 2.8]]);
  VK.hatch(g, -0.8, 2.1, hl - 1.85, 0.28, cam); VK.grille(g, 0.75, 2.11, hl - 1.9, 0.9, 0.8, 5);
  pbox(g, 1.7, 1.0, 0.08, cam, 0, 1.55, -hl - 0.03, 0, 0, 0, 0.02);
  for (const s of [-1, 1]) VK.light(g, s * 1.25, 1.25, hl + 0.02, 0.09);
  VK.towHook(g, 0.9, -hl - 0.05, 1.7);
  mk(g, side, 2.12, -1.8);
  const t = grp(g, 0, 2.1, 0.1);
  turretPrism(t, cam, [[-1.1, -1.4], [1.1, -1.4], [1.2, 0.3], [0.7, 1.25], [-0.7, 1.25], [-1.2, 0.3]], 0, 0.72, { ct: 0.06, top: 0.84 });
  pbox(t, 1.8, 0.4, 0.55, cam, 0, 0.25, -1.6, 0, 0, 0, 0.04);
  const gn = VK.gun(t, { y: 0.38, z: 1.15, len: 3.0, r: 0.05, r0: 0.11, mat: V.gun, sleeves: [[0.1, 1.6, 0.04]], brake: 'pepper', mantlet: { w: 0.55, h: 0.45, d: 0.3, mat: cam } });
  VK.sight(t, 0.5, 0.72, -0.4, 0.4, 0.4, 0.42, V.steel); VK.hatch(t, -0.45, 0.72, -0.5, 0.3, cam);
  for (const s of [-1, 1]) VK.smoke(t, s * 1.05, 0.35, 0.6, 4, s * 0.9, 0.45);
  VK.ant(t, -0.8, 0.72, -1.2, 2.2, -0.05);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 2.8 });
});
registerModel('m_marder', (side) => { const { g, t, gn } = marder(side, VK.paint('flecktarn')); mk(g, side, 2.26, -2.4); return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 2.9 }); });
registerModel('m_bmp3', (side) => bmp(side, 'bmp3'));
// Stryker M1126: Achtrad-Kasten mit Gitterpanzerung und Waffenstation
registerModel('m_stryker', (side) => {
  const g = new THREE.Group(), V = VK.mats(), cam = VK.paint('usGreen');
  const L = 6.95, hl = L / 2, W = 2.75;
  wheeledBody(g, cam, { L, W, r: 0.55, tw: 0.42, axles: [2.3, 1.0, -0.9, -2.2], rim: cam, prof: [
    [-hl, 0.7, 1.4, 2.4, 2.2, 2.75, 2.65], [hl - 1.7, 0.65, 1.4, 2.4, 2.2, 2.75, 2.65], [hl - 0.4, 0.7, 1.35, 1.75, 2.0, 2.7, 2.5], [hl, 1.0, 1.25, 1.4, 1.5, 2.3, 2.0]] });
  // Gitter (Slat) an den Seiten und am Heck
  if (VK.det(1)) for (const s of [-1, 1]) {
    pbox(g, 0.04, 0.05, 5.8, V.cage, s * (W / 2 + 0.3), 2.25, -0.3, 0, 0, 0, 0.005); pbox(g, 0.04, 0.05, 5.8, V.cage, s * (W / 2 + 0.3), 1.2, -0.3, 0, 0, 0, 0.005);
    for (let i = 0; i < (VK.det(2) ? 12 : 6); i++) pbox(g, 0.03, 1.05, 0.03, V.cage, s * (W / 2 + 0.3), 1.72, -3.1 + i * 5.6 / ((VK.det(2) ? 12 : 6) - 1), 0, 0, 0, 0);
  }
  for (const s of [-1, 1]) VK.light(g, s * 0.9, 1.35, hl - 0.1, 0.08);
  pbox(g, 1.5, 1.2, 0.08, cam, 0, 1.6, -hl - 0.03, 0, 0, 0, 0.02);
  VK.hatch(g, -0.6, 2.4, hl - 1.9, 0.3, cam); VK.hatch(g, 0.0, 2.4, -2.0, 0.45, cam);
  VK.ant(g, -1.0, 2.4, -2.8, 2.6, -0.05); VK.towHook(g, 1.0, -hl, 1.5);
  mk(g, side, 2.42, -1.2);
  const w = rws(g, 0.6, 2.4, 0.2, cam, { len: 1.2 });
  return VK.finish({ root: g, turret: w.turret, barrel: w.barrel, muzzle: w.muzzle, height: 3 });
});
// Roshel Senator: gepanzerter Geländewagen mit Ringlafette
registerModel('m_senator', (side) => {
  const cam = camo(side);
  const m = mrap(cam, { L: 6.2, W: 2.35, r: 0.5, tw: 0.36, wb: 3.7, fa: 1.0, noseL: 1.75, H: 1.0, y: 1.08, slope: 0.6, noseH: 0.42, belt: 0.3 });
  const w = rws(m.g, 0, m.roofY, -0.8, cam, { len: 1.1 });
  mk(m.g, side, m.roofY + 0.02, -2.2);
  return VK.finish({ root: m.g, turret: w.turret, barrel: w.barrel, muzzle: w.muzzle, height: 2.8 });
});

// ============================================================ ARTILLERIE
// Kettenhaubitze (PzH 2000 / Krab): Motor vorn, großer Turm hinten, langes Rohr mit Mündungsbremse
function tracked155(side, o) {
  const g = new THREE.Group(), V = VK.mats(), cam = o.paint || camo(side);
  const L = o.L, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.45, x: 1.38, w: 0.55, n: 7, r: 0.33, drive: 'front', rollers: 0, skirt: 'panels', hullProf: [[-hl, 0.6, 1.62], [-hl + 0.2, 0.45, 1.65], [hl - 1.1, 0.45, 1.65], [hl - 0.25, 0.6, 1.3], [hl, 0.95, 1.18]] });
  VK.grille(g, 0.6, 1.66, hl - 1.5, 1.4, 1.2, 6); VK.hatch(g, -0.8, 1.66, hl - 1.1, 0.3, cam);
  for (const s of [-1, 1]) VK.light(g, s * 1.35, 1.5, hl - 0.2, 0.09);
  pbox(g, 3.0, 0.2, 0.7, V.steel, 0, 0.95, -hl - 0.15, 0.3, 0, 0, 0.02); // Heckspaten
  const t = grp(g, 0, 1.65, o.tz ?? -0.7);
  turretPrism(t, cam, [[-o.tw / 2, -o.tl / 2], [o.tw / 2, -o.tl / 2], [o.tw / 2, o.tl / 2 - 0.6], [o.tw / 2 - 0.45, o.tl / 2], [-o.tw / 2 + 0.45, o.tl / 2], [-o.tw / 2, o.tl / 2 - 0.6]], 0, o.th, { ct: 0.08, top: 0.95 });
  VK.cupola(t, 0.8, o.th, -0.5, 0.36, cam, 5); VK.mg(t, 0.8, o.th + 0.4, -0.3, 1.0, false, false, cam);
  VK.hatch(t, -0.8, o.th, -0.6, 0.32, cam); VK.sight(t, 0.2, o.th, 0.6, 0.4, 0.3, 0.4, V.steel);
  for (const s of [-1, 1]) { VK.smoke(t, s * (o.tw / 2 + 0.02), o.th - 0.35, o.tl / 2 - 0.5, 4, s * 1.4, 0.5); VK.stow(t, s * (o.tw / 2 + 0.15), 0.25, -0.9, 0.3, 0.5, 1.6, cam); }
  VK.ant(t, -1.2, o.th, -o.tl / 2 + 0.3, 2.4, -0.05);
  net(t, side, 0, o.th + 0.22, -o.tl / 2 + 0.6, 2.4);
  const gn = VK.gun(t, { y: o.th * 0.55, z: o.tl / 2 - 0.05, len: o.len, r: 0.09, r0: 0.15, mat: cam, sleeves: o.sleeve ? [[0.3, 3.2, 0.05]] : [], evac: [o.len * 0.55, 0.9, 0.08], brake: 'pepper', mantlet: { w: 0.8, h: 0.75, d: 0.5, mat: cam } });
  mk(g, side, 1.68, hl - 1.6);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3.3 });
}
registerModel('m_pzh2000', (side) => tracked155(side, { L: 7.6, tw: 3.3, th: 1.15, tl: 4.6, len: 7.2, sleeve: true, paint: VK.paint('flecktarn') }));
registerModel('m_krab', (side) => tracked155(side, { L: 7.4, tw: 3.1, th: 1.2, tl: 4.0, len: 6.8, sleeve: false }));
// Radhaubitze auf Lkw (Caesar / Bohdana): Geschütz am Heck, Erdsporn
function truckGun(side, o) {
  const V = VK.mats(), cam = camo(side);
  const tk = truck(cam, { L: o.L, cab: 'over', r: 0.6, W: 2.55, cabL: 1.8, cabH: 1.7, slope: 0.3, axles: o.axles, visor: true });
  const g = tk.g;
  pbox(g, 2.4, 0.25, tk.zc - tk.zr - 0.3, cam, 0, tk.deckY + 0.12, (tk.zc + tk.zr) / 2, 0, 0, 0, 0.03);
  for (const s of [-1, 1]) VK.stow(g, s * 0.9, tk.deckY + 0.25, tk.zc - 0.9, 0.6, 0.6, 1.2, cam);
  const t = grp(g, 0, tk.deckY + 0.25, tk.zr + 1.4);
  pbox(t, 1.8, 0.3, 1.8, V.steel, 0, 0.15, 0, 0, 0, 0, 0.03);
  pbox(t, 1.0, 0.7, 1.5, cam, 0, 0.6, -0.1, 0, 0, 0, 0.05); // Wiege
  if (o.shield) pbox(t, 2.0, 1.0, 0.08, cam, 0, 0.8, 0.75, 0, 0, 0, 0.02);
  const gn = VK.gun(t, { y: 0.85, z: 0.6, len: o.len, r: 0.09, r0: 0.14, mat: cam, evac: [o.len * 0.5, 0.7, 0.07], brake: 'baffle' });
  const sp = grp(g, 0, tk.deckY - 0.1, tk.zr - 0.1); sp.rotation.x = 0.5;
  pbox(sp, 2.3, 0.15, 0.9, V.steel, 0, -0.2, -0.4, 0, 0, 0, 0.02);
  net(g, side, 0, tk.deckY + 1.95, tk.zc - 0.4, 2.3);
  mk(g, side, tk.deckY + 1.9, tk.zf - 1.0);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3.3 });
}
registerModel('m_caesar', (side) => truckGun(side, { L: 9, axles: [3.3, -2.0, -3.4], len: 5.6, shield: false }));
registerModel('m_bohdana', (side) => truckGun(side, { L: 9.6, axles: [3.6, 2.2, -2.2, -3.6], len: 6.2, shield: true }));
// Archer: Knicklenker-Muldenkipper-Fahrgestell mit gepanzerter Kabine und Geschützmodul
registerModel('m_archer', (side) => {
  const V = VK.mats(), cam = VK.paint(side === 'UA' ? 'flecktarn' : 'ru'), g = new THREE.Group();
  for (const z of [3.2, -1.2, -2.9]) for (const s of [-1, 1]) VK.wheel(g, s * 1.15, 0.75, z, 0.75, 0.6, { style: 'mil', rim: cam });
  VK.nose(g, { W: 2.4, z: 2.3, L: 2.3, y: 1.2, H: 0.9, mat: cam, slope: 0.15 });
  VK.cab(g, { W: 2.9, H: 1.5, L: 1.9, z: 2.6, y: 1.9, mat: cam, slope: 0.3, win: { side: 1 }, visor: true });
  pbox(g, 0.6, 0.6, 1.2, V.steel, 0, 1.3, 0.6, 0, 0, 0, 0.03); // Knickgelenk
  const mod = put(g, gShell([{ z: -4.6, p: SEC.box(2.9, 1.3, 2.4, 0.1) }, { z: 0.2, p: SEC.box(2.9, 1.3, 2.4, 0.1) }, { z: 0.5, p: SEC.box(2.7, 1.4, 2.2, 0.08) }]), cam);
  const t = grp(g, 0, 2.4, -1.6);
  turretPrism(t, cam, [[-1.1, -1.6], [1.1, -1.6], [1.1, 0.9], [0.6, 1.5], [-0.6, 1.5], [-1.1, 0.9]], 0, 0.8, { ct: 0.08, top: 0.9 });
  const gn = VK.gun(t, { y: 0.45, z: 1.45, len: 6.2, r: 0.09, r0: 0.14, mat: cam, evac: [3.5, 0.8, 0.07], brake: 'pepper' });
  VK.ant(g, -1.2, 3.4, 1.0, 2.4, -0.05);
  mk(g, side, 3.42, 1.6);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3.7 });
});
// 2S7 Pion: sehr langes Fahrgestell, freistehendes 203-mm-Rohr am Heck, Kabine vorn
registerModel('m_2s7', (side) => {
  const g = new THREE.Group(), V = VK.mats(), cam = camo(side);
  const L = 8.6, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.4, x: 1.38, w: 0.58, n: 7, r: 0.36, drive: 'front', rollers: 5, spoked: true, skirt: 'plate', skirtY0: 0.85, hullProf: [[-hl, 0.6, 1.45], [-hl + 0.3, 0.45, 1.5], [hl - 1.2, 0.45, 1.5], [hl, 0.9, 1.3]] });
  upper(g, cam, [[hl - 2.6, 1.5, 2.45, 3.3, 3.0], [hl - 0.5, 1.5, 2.45, 3.3, 3.0], [hl - 0.1, 1.5, 1.9, 3.3, 3.0]]);
  for (const s of [-1, 1]) { pbox(g, 0.7, 0.4, 0.04, V.glass, s * 0.8, 2.15, hl - 0.28, -0.6, 0, 0, 0); }
  VK.hatch(g, 0.8, 2.45, hl - 1.5, 0.3, cam); VK.hatch(g, -0.8, 2.45, hl - 1.5, 0.3, cam);
  const sp = grp(g, 0, 1.0, -hl); sp.rotation.x = 0.3; pbox(sp, 3.3, 0.2, 1.1, V.steel, 0, 0, -0.45, 0, 0, 0, 0.03);
  const t = grp(g, 0, 1.5, -1.6);
  pbox(t, 2.0, 0.5, 2.6, cam, 0, 0.25, 0, 0, 0, 0, 0.04);
  for (const s of [-1, 1]) pbox(t, 0.25, 0.9, 1.6, V.steel, s * 0.65, 0.8, 0.3, 0, 0, 0, 0.02);
  const gn = VK.gun(t, { y: 1.1, z: 0.6, len: 8.3, r: 0.13, r0: 0.22, mat: cam, sleeves: [[0.2, 2.4, 0.08]], mantlet: { w: 0.8, h: 0.7, d: 0.8, mat: V.steel } });
  mk(g, side, 2.47, hl - 1.0);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3.2 });
});
// TOS-1A: T-72-Fahrgestell mit gepanzertem 24-Rohr-Werferkasten
registerModel('m_tos1a', (side) => {
  const r = t72(side, 't72', { cage: false, drums: false });
  const V = VK.mats(), cam = camo(side), t = r.turret;
  // Turm ersetzen: Werferträger statt Kanonenturm
  t.clear();
  pbox(t, 2.5, 0.5, 2.8, cam, 0, 0.25, 0, 0, 0, 0, 0.05);
  const barrel = grp(t, 0, 1.05, 0.6);
  pbox(barrel, 2.6, 1.55, 3.8, cam, 0, 0, 0, 0, 0, 0, 0.08);
  for (let rr = 0; rr < 4; rr++) for (let c = 0; c < 6; c++) put(barrel, VK.gCyl(0.15, 0.15, 0.03, 8), V.black, -1.0 + c * 0.4, -0.57 + rr * 0.38, 1.91, Math.PI / 2, 0, 0);
  if (VK.det(2)) for (let i = 0; i < 3; i++) pbox(barrel, 2.65, 0.05, 0.08, cam, 0, 0.78, -1.4 + i * 1.4, 0, 0, 0, 0);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 2.2); barrel.add(muzzle);
  mark(r.root, side, 1.72, -1.2);
  return VK.finish({ root: r.root, turret: t, barrel, muzzle, height: 3.4 });
});

// ============================================================ FLUGABWEHR / RAKETENWERFER
// Startgerät auf Lkw: Kanister-/Rohrpaket auf Drehkranz (turret), Paket hebt an (barrel)
function launcherTruck(side, o) {
  const V = VK.mats(), cam = o.paint || camo(side);
  const tk = truck(cam, { L: o.L, cab: o.cab || 'over', r: 0.58, W: 2.55, axles: o.axles });
  const g = tk.g;
  pbox(g, 2.4, 0.22, tk.zc - tk.zr - 0.3, cam, 0, tk.deckY + 0.11, (tk.zc + tk.zr) / 2, 0, 0, 0, 0.03);
  for (const s of [-1, 1]) pbox(g, 0.25, 0.9, 0.3, V.steel, s * 1.25, tk.deckY - 0.35, tk.zr + 0.5, 0, 0, 0, 0.02);
  const t = grp(g, 0, tk.deckY + 0.22, o.tz ?? tk.zr + 2.0);
  pbox(t, 2.2, 0.35, 2.4, V.steel, 0, 0.17, 0, 0, 0, 0, 0.03);
  const barrel = grp(t, 0, 0.55, o.bz ?? -1.0);
  o.build(barrel, cam, V);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, o.my ?? 0.6, o.mz ?? 2.5); barrel.add(muzzle);
  net(g, side, 0, tk.deckY + 2.0, tk.zc - 0.4, 2.3);
  mk(g, side, tk.deckY + 1.95, tk.zf - 0.9);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: o.h || 3.8 });
}
registerModel('m_nasams', (side) => launcherTruck(side, { L: 9.2, axles: [3.4, -2.1, -3.4], mz: 2.6, build: (b, cam, V) => {
  const pod = grp(b, 0, 0.6, 0); pod.rotation.x = -0.45;
  for (let rr = 0; rr < 2; rr++) for (let c = 0; c < 3; c++) { pbox(pod, 0.66, 0.5, 4.0, cam, -0.7 + c * 0.7, -0.27 + rr * 0.55, 1.6, 0, 0, 0, 0.04); put(pod, VK.gBox(0.5, 0.36, 0.02, 0), V.white, -0.7 + c * 0.7, -0.27 + rr * 0.55, 3.61); }
} }));
registerModel('m_skynex', (side) => {
  const V = VK.mats(), cam = VK.paint(side === 'UA' ? 'flecktarn' : 'ru');
  const tk = truck(cam, { L: 8.2, cab: 'over', r: 0.56, axles: [2.9, -2.0, -3.2] });
  const g = tk.g;
  pbox(g, 2.4, 0.22, tk.zc - tk.zr - 0.3, cam, 0, tk.deckY + 0.11, (tk.zc + tk.zr) / 2, 0, 0, 0, 0.03);
  const t = grp(g, 0, tk.deckY + 0.22, -1.6);
  turretPrism(t, cam, [[-0.85, -0.9], [0.85, -0.9], [0.9, 0.4], [0.5, 0.95], [-0.5, 0.95], [-0.9, 0.4]], 0, 0.9, { ct: 0.08, top: 0.85 });
  const barrel = grp(t, 0, 0.75, 0.6);
  pbox(barrel, 0.9, 0.45, 1.0, cam, 0, 0, 0, 0, 0, 0, 0.04);
  for (const s of [-1, 1]) { VK.tube(barrel, 0.045, 2.6, V.gun, s * 0.26, 0, 0.4, 6); VK.tube(barrel, 0.075, 0.6, V.gun, s * 0.26, 0, 0.4, 8); }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0.26, 0, 3.0); barrel.add(muzzle);
  pcyl(g, 0.06, 0.06, 1.5, V.steel, 0.8, tk.deckY + 1.0, tk.zr + 0.8, 0, 0, 0, 6);
  const radar = grp(g, 0.8, tk.deckY + 1.9, tk.zr + 0.8);
  pbox(radar, 1.3, 0.8, 0.14, V.radar, 0, 0.1, 0, 0, 0, 0, 0.03);
  mk(g, side, tk.deckY + 1.95, tk.zf - 0.9);
  return VK.finish({ root: g, turret: t, barrel, muzzle, radar, height: 4.2 });
});
registerModel('m_interceptor', (side) => {
  const r = pickup(side, { noGun: true, cargo: false });
  const V = VK.mats(), cam = camo(side), g = r.root;
  const t = grp(g, 0, 1.17, -1.5);
  pbox(t, 1.5, 0.25, 1.5, V.steel, 0, 0.12, 0, 0, 0, 0, 0.02);
  const barrel = grp(t, 0, 0.55, 0.1);
  const rack = grp(barrel, 0, 0, 0); rack.rotation.x = -0.6;
  pbox(rack, 1.4, 0.85, 1.6, cam, 0, 0, 0, 0, 0, 0, 0.05);
  for (let rr = 0; rr < 2; rr++) for (let c = 0; c < 3; c++) put(rack, VK.gCyl(0.15, 0.15, 0.03, 8), V.black, -0.45 + c * 0.45, -0.2 + rr * 0.42, 0.81, Math.PI / 2, 0, 0);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.5, 1.0); barrel.add(muzzle);
  VK.ant(g, 0.8, 1.15, -0.4, 2.2, 0.05);
  mk(g, side, 1.96, 0.0);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 3 });
});
// Tor-M2: Kettenfahrgestell, Turm mit senkrechten Startbehältern, Rundsuchradar oben (dreht), Folgeradar vorn
registerModel('m_tor', (side) => {
  const g = new THREE.Group(), V = VK.mats(), cam = camo(side);
  const L = 7.0, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.3, x: 1.3, w: 0.55, n: 6, r: 0.33, drive: 'front', rollers: 3, skirt: 'plate', skirtY0: 0.85, hullProf: [[-hl, 0.55, 1.65], [-hl + 0.2, 0.45, 1.7], [hl - 1.2, 0.45, 1.7], [hl, 0.9, 1.5]] });
  for (const s of [-1, 1]) VK.light(g, s * 1.2, 1.5, hl - 0.1, 0.09);
  VK.hatch(g, -0.8, 1.7, hl - 0.9, 0.3, cam);
  const t = grp(g, 0, 1.7, -0.3);
  turretPrism(t, cam, [[-1.2, -1.6], [1.2, -1.6], [1.25, 0.8], [0.8, 1.4], [-0.8, 1.4], [-1.25, 0.8]], 0, 1.55, { ct: 0.08, top: 0.92 });
  pbox(t, 1.0, 0.8, 0.5, V.radar, 0, 1.05, 1.5, -0.2, 0, 0, 0.04); put(t, VK.gCyl(0.38, 0.38, 0.05, 12), V.black, 0, 1.05, 1.78, Math.PI / 2 - 0.2, 0, 0);
  const barrel = grp(t, 0, 1.55, 0.2);
  if (VK.det(1)) for (let i = 0; i < 8; i++) put(barrel, VK.gCyl(0.16, 0.16, 0.03, 8), V.black, -0.55 + (i % 4) * 0.37, 0.005, -0.5 + Math.floor(i / 4) * 0.5, 0, 0, 0);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.2, 0); barrel.add(muzzle);
  pcyl(t, 0.1, 0.12, 0.6, V.steel, 0, 1.85, -1.0, 0, 0, 0, 6);
  const radar = grp(t, 0, 2.2, -1.0);
  pbox(radar, 2.2, 0.75, 0.14, V.radar, 0, 0.15, 0, -0.2, 0, 0, 0.03);
  mk(g, side, 1.72, -2.6);
  return VK.finish({ root: g, turret: t, barrel, muzzle, radar, height: 4 });
});
// Buk-M2: Startfahrzeug mit vier Lenkflugkörpern auf Schienen, Radar vorn am Turm
registerModel('m_buk', (side) => {
  const g = new THREE.Group(), V = VK.mats(), cam = camo(side);
  const L = 7.6, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.3, x: 1.3, w: 0.55, n: 6, r: 0.33, drive: 'rear', rollers: 3, skirt: 'plate', skirtY0: 0.85, hullProf: [[-hl, 0.55, 1.65], [-hl + 0.2, 0.45, 1.7], [hl - 1.3, 0.45, 1.7], [hl, 0.9, 1.4]] });
  for (const s of [-1, 1]) VK.light(g, s * 1.2, 1.45, hl - 0.1, 0.09);
  const t = grp(g, 0, 1.7, -0.5);
  turretPrism(t, cam, [[-1.2, -1.4], [1.2, -1.4], [1.2, 1.0], [-1.2, 1.0]], 0, 0.55, { ct: 0.06 });
  pbox(t, 1.2, 1.0, 0.8, cam, 0, 1.0, 1.0, 0, 0, 0, 0.05); put(t, VK.gRev([[0.55, -0.04], [0.55, 0.04], [0, 0.18]], { axis: 'z', segs: 12 }), V.radar, 0, 1.05, 1.42);
  const barrel = grp(t, 0, 0.8, -0.6);
  const rack = grp(barrel, 0, 0, 0); rack.rotation.x = -0.45;
  for (const s of [-1, 1]) for (const k of [0.35, 0.85]) {
    tube(rack, 0.2, 4.4, V.missile, s * k, 0.32, -1.6, 10); put(rack, VK.gCyl(0.02, 0.2, 0.6, 10), V.missile, s * k, 0.32, 3.1, Math.PI / 2, 0, 0);
    if (VK.det(2)) for (let f = 0; f < 4; f++) pbox(rack, 0.02, 0.6, 0.5, V.missile, s * k, 0.32, -1.2, 0, 0, f * Math.PI / 4, 0);
  }
  pbox(rack, 2.0, 0.1, 4.6, V.steel, 0, 0.05, 0.4, 0, 0, 0, 0.02);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.9, 1.6); barrel.add(muzzle);
  mk(g, side, 1.72, -2.9);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 4.1 });
});
// Transport-/Startfahrzeuge für Marschflugkörper bzw. ballistische Raketen
function telModel(side, o) {
  const V = VK.mats(), cam = camo(side);
  const tk = truck(cam, { L: o.L, cab: o.cab || 'over', r: 0.62, W: 2.8, axles: o.axles, cabH: 1.75 });
  const g = tk.g;
  pbox(g, 2.6, 0.22, tk.zc - tk.zr - 0.3, cam, 0, tk.deckY + 0.11, (tk.zc + tk.zr) / 2, 0, 0, 0, 0.03);
  const t = grp(g, 0, tk.deckY + 0.22, tk.zr + 3.2);
  pbox(t, 2.4, 0.4, 4.0, V.steel, 0, 0.2, 0, 0, 0, 0, 0.03);
  const barrel = grp(t, 0, 0.85, 0.6);
  const pod = grp(barrel, 0, 0, 0); pod.rotation.x = -0.18;
  for (const s of [-1, 1]) {
    if (o.cover) pbox(pod, o.r * 2.3, o.r * 2.3, o.ml, cam, s * 0.65, 0, 0, 0, 0, 0, 0.08);
    else { tube(pod, o.r, o.ml * 0.86, V.missile, s * 0.65, 0, -o.ml / 2, 12); put(pod, VK.gCyl(0.03, o.r, o.ml * 0.14, 12), V.missile, s * 0.65, 0, o.ml * 0.43, Math.PI / 2, 0, 0); if (VK.det(2)) for (let f = 0; f < 4; f++) pbox(pod, 0.03, o.r * 2.6, 0.45, V.missile, s * 0.65, 0, -o.ml / 2 + 0.3, 0, 0, f * Math.PI / 4, 0); }
  }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.2, o.ml / 2); barrel.add(muzzle);
  net(g, side, 0, tk.deckY + 2.0, tk.zc - 0.4, 2.5);
  mk(g, side, tk.deckY + 1.95, tk.zf - 0.9);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 3.8 });
}
registerModel('m_neptun_tel', (side) => telModel(side, { L: 10, axles: [4.0, 2.6, -2.6, -3.9], r: 0.3, ml: 6.6 }));
registerModel('m_iskander_tel', (side) => telModel(side, { L: 11, axles: [4.4, 3.0, -2.8, -4.2], r: 0.45, ml: 7.4, cover: true, cab: 'bonnet' }));

// ============================================================ BODENROBOTER
function ugvBase(side, o = {}) {
  const g = new THREE.Group(), V = VK.mats(), cam = camo(side);
  const L = o.L || 3.2, W = o.W || 1.8;
  VK.tracks(g, { L: L - 0.1, x: W / 2 - 0.25, w: 0.42, n: 4, r: 0.2, drive: 'rear', rollers: 0, span: L - 1.2 });
  put(g, gShell([{ z: -L / 2 + 0.1, p: SEC.trap(W - 0.55, 0.3, W - 0.6, 0.85, 0.05) }, { z: L / 2 - 0.45, p: SEC.trap(W - 0.55, 0.3, W - 0.6, 0.85, 0.05) }, { z: L / 2, p: SEC.trap(W - 0.6, 0.45, W - 0.7, 0.75, 0.04) }], { endCh: 0.03 }), cam);
  for (const s of [-1, 1]) pbox(g, 0.42, 0.04, L - 0.3, cam, s * (W / 2 - 0.25), 0.62, 0, 0, 0, 0, 0.01);
  VK.ant(g, -0.45, 0.85, -L / 2 + 0.35, 1.6, -0.1);
  put(g, VK.gCyl(0.05, 0.05, 0.05, 6), side === 'UA' ? MODEL_KIT.M.greenLight : MODEL_KIT.M.redLight, 0.4, 0.88, L / 2 - 0.4);
  VK.sight(g, 0, 0.85, L / 2 - 0.3, 0.25, 0.18, 0.2, V.steel);
  return { g, cam, V, L, W };
}
registerModel('m_ugv_mg', (side) => {
  const { g, cam, V } = ugvBase(side);
  const w = rws(g, 0, 0.85, 0.0, cam, { len: 1.0 });
  mk(g, side, 0.87, -1.0);
  return VK.finish({ root: g, turret: w.turret, barrel: w.barrel, muzzle: w.muzzle, height: 1.5 });
});
registerModel('m_ugv_kami', (side) => {
  const { g, cam, V, L } = ugvBase(side, { L: 3.0, W: 1.7 });
  const bomb = VK.mats().can;
  put(g, gShell([{ z: -0.8, p: SEC.ell(0.38, 0.38, 1.25, 10) }, { z: 0.6, p: SEC.ell(0.38, 0.38, 1.25, 10) }, { z: 1.0, p: SEC.ell(0.18, 0.18, 1.25, 10) }], { smooth: true }), bomb);
  for (const z of [-0.5, 0.3]) pbox(g, 0.85, 0.06, 0.06, V.steel, 0, 0.9, z, 0, 0, 0, 0);
  mk(g, side, 0.87, -1.1);
  const muzzle = new THREE.Object3D(); g.add(muzzle);
  return VK.finish({ root: g, muzzle, height: 1.7 });
});
registerModel('m_ugv_log', (side) => {
  const V = VK.mats(), cam = camo(side), g = new THREE.Group();
  const L = 3.8, W = 2.1;
  for (const z of [-1.25, 0, 1.25]) for (const s of [-1, 1]) VK.wheel(g, s * (W / 2 - 0.2), 0.42, z, 0.42, 0.38, { style: 'mil', rim: cam });
  put(g, gShell([{ z: -L / 2, p: SEC.box(W - 0.75, 0.5, 0.95, 0.06) }, { z: L / 2 - 0.3, p: SEC.box(W - 0.75, 0.5, 0.95, 0.06) }, { z: L / 2, p: SEC.box(W - 0.8, 0.55, 0.85, 0.05) }]), cam);
  pbox(g, W - 0.2, 0.08, L - 0.6, cam, 0, 0.99, -0.2, 0, 0, 0, 0.02);
  VK.stow(g, -0.45, 1.03, -0.6, 0.8, 0.55, 0.8, V.can); VK.stow(g, 0.45, 1.03, -0.4, 0.8, 0.5, 0.8, V.canvasS); VK.stow(g, -0.45, 1.58, -0.6, 0.7, 0.35, 0.7, V.can);
  VK.ant(g, 0.8, 1.0, -1.6, 1.8, 0.1); VK.sight(g, 0, 0.95, L / 2 - 0.3, 0.25, 0.18, 0.2, V.steel);
  mk(g, side, 1.04, 1.2);
  const muzzle = new THREE.Object3D(); g.add(muzzle);
  return VK.finish({ root: g, muzzle, height: 1.9 });
});

// ============================================================ LEICHTE FAHRZEUGE
// Geländebuggy (Sturmtrupps): Rohrrahmen, Besatzung, MG
registerModel('m_buggy', (side, type, ctx) => {
  const V = VK.mats(), cam = camo(side), M = MODEL_KIT.M, g = new THREE.Group();
  for (const z of [1.2, -1.1]) for (const s of [-1, 1]) VK.wheel(g, s * 0.95, 0.5, z, 0.5, 0.36, { style: 'mil', rim: V.steel });
  put(g, gShell([{ z: -1.6, p: SEC.box(1.3, 0.55, 0.85, 0.05) }, { z: 1.4, p: SEC.box(1.3, 0.55, 0.85, 0.05) }, { z: 1.9, p: SEC.box(1.1, 0.65, 0.8, 0.04) }]), cam);
  for (const s of [-1, 1]) { pcyl(g, 0.035, 0.035, 1.0, V.steel, s * 0.7, 1.35, 0.6, -0.35, 0, 0, 5); pcyl(g, 0.035, 0.035, 0.95, V.steel, s * 0.7, 1.32, -0.9, 0, 0, 0, 5); pcyl(g, 0.035, 0.035, 1.6, V.steel, s * 0.7, 1.8, -0.15, Math.PI / 2, 0, 0, 5); }
  pcyl(g, 0.035, 0.035, 1.4, V.steel, 0, 1.8, 0.75, 0, 0, Math.PI / 2, 5);
  // V4-FIX: Fahrer + Beifahrer (sitzend, Soldaten-Baukasten statt Quaderfiguren)
  const look = side === 'UA' ? 'UA' : 'RU', iffRU = side !== 'UA';
  g.add(buildRiders([{ look, iffRU, weapon: 'none', x: -0.36, y: 0.88, z: 0.15, scale: 1.12 }, { look, iffRU, weapon: side === 'UA' ? undefined : 'ak74', x: 0.36, y: 0.88, z: 0.15, scale: 1.12 }], ctx && ctx.quality));
  const t = grp(g, 0, 1.82, -1.0);
  const barrel = grp(t, 0, 0.12, 0); pbox(barrel, 0.12, 0.14, 0.55, V.gun, 0, 0, 0.1, 0, 0, 0, 0.01); VK.tube(barrel, 0.025, 0.9, V.gun, 0, 0.02, 0.35, 6);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, 1.25); barrel.add(muzzle);
  if (side === 'RU') put(g, VK.gBox(0.35, 0.02, 0.35, 0), M.iffRU, 0, 0.86, 1.35, 0, Math.PI / 4, 0); else MODEL_KIT.iff(g, side, 0.86, 1.2, 0.9);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 2.4 });
});
// MT-LB mit Aufbau, Gitterschutz und MG-Türmchen
registerModel('m_mtlb', (side) => {
  const g = new THREE.Group(), V = VK.mats(), cam = camo(side);
  const L = 6.45, hl = L / 2, W = 2.85;
  trackedBody(g, cam, { L, W, x: 1.12, w: 0.5, n: 6, r: 0.3, drive: 'front', rollers: 0, skirt: 'none', hullProf: [[-hl, 0.5, 1.4], [-hl + 0.15, 0.4, 1.45], [hl - 1.3, 0.4, 1.45], [hl - 0.1, 0.6, 1.25], [hl, 0.85, 1.2]] });
  upper(g, cam, [[-hl, 1.4, 1.85, W - 0.05, W - 0.3], [hl - 2.3, 1.4, 1.85, W - 0.05, W - 0.3], [hl - 1.2, 1.4, 1.85, W - 0.05, W - 0.3], [hl - 0.75, 1.4, 1.48, W - 0.05, W - 0.35]]);
  for (const s of [-1, 1]) pbox(g, 0.5, 0.35, 0.05, V.glass, s * 0.6, 1.62, hl - 1.0, -0.5, 0, 0, 0);
  // Schlitzschutz über dem Aufbau
  if (VK.det(1)) { pbox(g, W - 0.2, 0.05, 3.4, V.cage, 0, 2.55, -1.4, 0, 0, 0, 0.01); for (const s of [-1, 1]) for (const z of [-2.9, -1.4, 0.1]) pcyl(g, 0.03, 0.03, 0.7, V.cage, s * (W / 2 - 0.15), 2.2, z, 0, 0, 0, 4); }
  for (const s of [-1, 1]) VK.light(g, s * 1.1, 1.3, hl - 0.1, 0.08);
  VK.hatch(g, -0.6, 1.85, -1.8, 0.35, cam); VK.hatch(g, 0.6, 1.85, -1.8, 0.35, cam);
  VK.jerrycan(g, 1.1, 1.85, -2.8, 0); VK.towHook(g, 0.8, -hl, 1.5);
  const t = grp(g, -0.6, 1.85, 0.8);
  pcyl(t, 0.42, 0.45, 0.35, cam, 0, 0.17, 0, 0, 0, 0, 10);
  const barrel = grp(t, 0, 0.25, 0.3); VK.tube(barrel, 0.03, 1.2, V.gun, 0, 0, 0, 6); VK.tube(barrel, 0.06, 0.3, V.gun, 0, 0, 0, 6);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 1.25); barrel.add(muzzle);
  VK.ant(g, 1.0, 1.85, -2.9, 2.6, 0.08);
  mk(g, side, 1.87, -0.6);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 3.1 });
});

// ============================================================ GEZOGENE GESCHÜTZE, GEGENBATTERIE-RADAR
registerModel('m_towgun', (side, type) => {
  const V = VK.mats(), cam = camo(side), g = new THREE.Group(), how = type.gunKind === 'howitzer';
  for (const s of [-1, 1]) {
    VK.wheel(g, s * 1.0, 0.55, 0.2, 0.55, 0.32, { style: 'mil', rim: cam });
    const leg = grp(g, s * 0.25, 0.42, -0.2); leg.rotation.y = s * 0.24; pbox(leg, 0.16, 0.16, 2.6, cam, 0, 0, -1.3, 0.1, 0, 0, 0.02);
    if (VK.det(2)) pbox(leg, 0.5, 0.06, 0.35, V.steel, 0, -0.22, -2.5, 0, 0, 0, 0.01);
  }
  pbox(g, 1.9, 0.18, 0.5, cam, 0, 0.6, 0.2, 0, 0, 0, 0.03);
  const turret = grp(g, 0, 0.9, 0.2);
  pbox(turret, 1.7, 0.95, 0.06, cam, 0, 0.35, 0.45, -0.12, 0, 0, 0.01); // Schutzschild
  pbox(turret, 0.5, 0.42, 1.0, cam, 0, 0.15, 0, 0, 0, 0, 0.04);
  const len = how ? 3.6 : 4.4, r = how ? 0.08 : 0.06;
  const gn = VK.gun(turret, { y: 0.3, z: 0.3, len, r, r0: r * 1.6, mat: cam, brake: how ? 'baffle' : 'pepper' });
  if (how) gn.barrel.rotation.x = -0.18;
  mark(g, side, 1.0, -0.2, 0.4);
  return VK.finish({ root: g, turret, barrel: gn.barrel, muzzle: gn.muzzle, height: 1.8 });
});
registerModel('m_cbradar', (side, type) => {
  const V = VK.mats(), cam = camo(side);
  let g, ry;
  if (type.tracked) {
    g = new THREE.Group();
    trackedBody(g, cam, { L: 6.4, W: 2.85, x: 1.12, w: 0.5, n: 6, r: 0.3, drive: 'front', rollers: 0, skirt: 'none' });
    upper(g, cam, [[-3.2, 1.45, 2.5, 2.7, 2.4], [0.8, 1.45, 2.5, 2.7, 2.4], [1.6, 1.45, 1.9, 2.7, 2.4]]);
    ry = 2.5;
  } else {
    const tk = truck(cam, { L: 7.2, cab: side === 'RU' ? 'over' : 'bonnet', r: 0.55 }); g = tk.g;
    pbox(g, 2.4, 1.5, tk.zc - tk.zr - 0.4, cam, 0, tk.deckY + 0.75, (tk.zc + tk.zr) / 2 - 0.1, 0, 0, 0, 0.06);
    ry = tk.deckY + 1.5;
  }
  const radar = grp(g, 0, ry, -1.4);
  pcyl(radar, 0.12, 0.14, 0.7, V.steel, 0, 0.35, 0, 0, 0, 0, 6);
  const p = grp(radar, 0, 1.3, 0); p.rotation.x = -0.25;
  pbox(p, 2.6, 1.6, 0.18, V.radar, 0, 0, 0, 0, 0, 0, 0.04);
  if (VK.det(2)) for (let i = 0; i < 4; i++) pbox(p, 0.04, 1.4, 0.04, V.steel, -0.9 + i * 0.6, 0, 0.11, 0, 0, 0, 0);
  VK.ant(g, 0.9, ry, 1.2, 2.4, 0.05);
  mk(g, side, ry + 0.02, 1.0);
  return VK.finish({ root: g, radar, height: 4.2 });
});

// Sturm-Motorrad (zwei Mann, Sozius mit Gewehr)
registerModel('m_moto', (side, type, ctx) => {
  const V = VK.mats(), M = MODEL_KIT.M, g = new THREE.Group(), cam = camo(side), uni = side === 'UA' ? M.uniformUA : M.uniformRU;
  for (const z of [0.8, -0.75]) VK.wheel(g, 0.001, 0.4, z, 0.4, 0.16, { style: 'mil', rim: V.steel, both: true }); // V4-END: beidseitig (sonst halber Ring von links)
  pbox(g, 0.12, 0.14, 1.3, V.steel, 0, 0.62, 0.0, 0.18, 0, 0, 0.02);
  put(g, gShell([{ z: 0.0, p: SEC.box(0.3, 0.78, 1.0, 0.08, 0.04) }, { z: 0.55, p: SEC.box(0.3, 0.82, 1.02, 0.08, 0.04) }]), cam); // Tank
  pbox(g, 0.28, 0.1, 0.8, V.black, 0, 0.96, -0.4, 0, 0, 0, 0.03); // Sitzbank
  pbox(g, 0.3, 0.3, 0.42, V.wornSteel, 0, 0.5, 0.12, 0, 0, 0, 0.04); // V4-END: Motorblock (statt freiem Rahmen)
  pcyl(g, 0.025, 0.025, 0.65, V.steel, 0, 0.85, 0.68, 0.35, 0, 0, 4); pcyl(g, 0.02, 0.02, 0.75, V.steel, 0, 1.15, 0.6, 0, 0, Math.PI / 2, 4);
  if (VK.det(2)) { pcyl(g, 0.04, 0.05, 0.6, V.steel, 0.17, 0.55, -0.45, Math.PI / 2, 0, 0, 5); }
  // V4-FIX: Fahrer + Sozius mit Gewehr (sitzend, Soldaten-Baukasten statt Quaderfiguren; Maßstab im 1,3-fach skalierten Modell)
  const look = side === 'UA' ? 'UA' : 'RU', iffRU = side !== 'UA';
  g.add(buildRiders([{ look, iffRU, weapon: 'none', y: 1.0, z: -0.12, scale: 1.05 }, { look, iffRU, weapon: side === 'UA' ? undefined : 'ak74', y: 1.04, z: -0.62, scale: 1.05 }], ctx && ctx.quality));
  if (side === 'RU') put(g, VK.gBox(0.25, 0.02, 0.25, 0), M.iffRU, 0, 1.02, -0.85, 0, Math.PI / 4, 0); else MODEL_KIT.iff(g, side, 1.02, -0.85, 0.3);
  g.scale.setScalar(1.3);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0.28, 1.45, -0.05); g.add(muzzle);
  const r = VK.finish({ root: g, muzzle, height: 2.8 });
  if (ctx && (ctx.quality === 'low' || ctx.quality === 'medium')) g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return r;
});

// Satelliten-/Drohnen-Bodenstation: Phased-Array-Antenne auf Dreibein, Bedienkiste mit Laptop, Kabel, Akku – neutral, ohne Markenzeichen
registerModel('m_satterm', (side) => {
  const V = VK.mats(), g = new THREE.Group();
  const H = 1.15, foot = 0.62, tilt = -Math.atan2(foot, H);
  for (let i = 0; i < 3; i++) { const leg = grp(g, 0, 0, 0); leg.rotation.y = i * 2.094 + 0.5; pcyl(leg, 0.025, 0.035, Math.hypot(H, foot), V.steel, 0, H / 2, foot / 2, tilt, 0, 0, 5); }
  pcyl(g, 0.045, 0.045, 0.6, V.wornSteel, 0, H + 0.25, 0, 0, 0, 0, 6);
  const head = grp(g, 0, H + 0.6, 0); head.rotation.x = -0.75;
  pbox(head, 1.05, 0.07, 0.66, V.white, 0, 0.04, 0, 0, 0, 0, 0.02);
  pbox(head, 0.95, 0.012, 0.56, V.radar, 0, 0.08, 0, 0, 0, 0, 0);
  pbox(head, 0.16, 0.12, 0.16, V.steel, 0, -0.06, 0, 0, 0, 0, 0.01);
  // Bedienkiste mit aufgeklapptem Laptop, Akku, Kabel
  pbox(g, 0.6, 0.35, 0.4, V.can, 0.85, 0.175, -0.4, 0, 0.4, 0, 0.03);
  const lp = grp(g, 0.85, 0.36, -0.4); lp.rotation.y = 0.4;
  pbox(lp, 0.36, 0.02, 0.25, V.black, 0, 0, 0, 0, 0, 0, 0); pbox(lp, 0.36, 0.24, 0.015, V.black, 0, 0.12, -0.12, -0.25, 0, 0, 0);
  if (VK.det(1)) put(lp, VK.cached('pl_lp', () => VK.boxUV(new THREE.PlaneGeometry(0.32, 0.2))), V.glassG, 0, 0.12, -0.11, -0.25, 0, 0, false);
  pbox(g, 0.3, 0.22, 0.2, V.steel, -0.6, 0.11, -0.55, 0, -0.3, 0, 0.02);
  pbox(g, 0.04, 0.025, 0.95, V.rubber, 0.42, 0.015, -0.2, 0, 0.9, 0, 0);
  if (side === 'UA') pbox(g, 0.2, 0.05, 0.04, MODEL_KIT.M.iffUA, 0.85, 0.37, -0.62, 0, 0.4, 0, 0);
  g.scale.setScalar(1.35);
  return VK.finish({ root: g, height: 2.6 });
});

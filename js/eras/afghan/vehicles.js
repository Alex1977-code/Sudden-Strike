// V4-VEH-A: Fahrzeuge und Hubschrauber der Afghanistan-Epoche mit dem Fahrzeug-Baukasten. Farben aus type.faction
// (BW = NATO-Sand, SA = Sowjet-Oliv, TAL/MUJ = verwittert/zivil). Registrierung je Fraktion (<name>_<FAC>) wie in models.js,
// dort stehen die alten Modelle als Fallback. Kennzeichen: BW-Signet, roter Stern (SA) – über die Helfer aus models.js.
import * as THREE from 'three';
import { registerModel, MODEL_KIT } from '../../game/models.js';
import { VK } from '../../game/models/vehicles_kit.js';
import { buildRiders } from '../../game/models/infantry.js'; // V4-FIX: sitzende Besatzungen aus dem Soldaten-Baukasten
import { star, bwCross, emblem } from './models.js';
import { tankHull, upper, trackedBody, wheeledBody, truck, cargoBody, mrap, rws, t72, bmp, btr, pickup, turretPrism, wedge, marder, recovery } from '../../game/models/vehicles_core.js';

const { SEC, put, grp, pbox, pcyl, tube, gShell } = VK;
const FACS = ['BW', 'TAL', 'SA', 'MUJ', 'ALL'];
const reg = (base, fn) => { for (const f of FACS) registerModel(`${base}_${f}`, fn); };
const ctx = () => MODEL_KIT; // Emblem-Helfer erwarten add/box/M/camoTexture
const pnt = (fac, o) => VK.paint(VK.schemeFor(null, fac === 'ALL' ? 'MUJ' : fac, o));
const em = (fac, g, x, y, z, nx, s) => emblem(ctx(), fac, g, x, y, z, nx, s);
const emSides = (fac, g, x, y, z, s) => { for (const k of [-1, 1]) em(fac, g, k * x, y, z, k > 0 ? '+x' : '-x', s); };

// ====================== Bundeswehr: Radfahrzeuge ======================
// Dingo 2 / Eagle IV: geschützte Fahrzeuge mit V-Boden und Waffenstation
function bwMrap(side, type, eagle) {
  const cam = pnt('BW');
  const m = eagle
    ? mrap(cam, { L: 5.4, W: 2.25, r: 0.52, tw: 0.4, wb: 3.3, fa: 0.85, noseL: 1.25, H: 1.15, y: 1.12, slope: 0.4, noseH: 0.5, belt: 0.36 })
    : mrap(cam, { L: 6.1, W: 2.4, r: 0.6, tw: 0.44, wb: 3.8, fa: 0.85, noseL: 1.05, H: 1.3, y: 1.22, slope: 0.32, noseH: 0.55, belt: 0.4 });
  const g = m.g;
  VK.ant(g, -0.85, m.roofY, -1.6, 2.4, -0.08); VK.ant(g, 0.85, m.roofY, -1.9, 1.8, 0.06);
  emSides('BW', g, m.W / 2 + 0.01, m.roofY - 0.55, -0.9, 0.42);
  const w = rws(g, 0.25, m.roofY, 0.1, cam, { len: eagle ? 1.25 : 1.0 });
  return VK.finish({ root: g, turret: w.turret, barrel: w.barrel, muzzle: w.muzzle, height: 3.4 });
}
reg('af_dingo', (side, type) => bwMrap(side, type, false));
reg('af_eagle', (side, type) => bwMrap(side, type, true));
// Fennek: flacher Spähwagen mit Sichtmast
reg('af_fennek', (side) => {
  const V = VK.mats(), cam = pnt('BW'), g = new THREE.Group();
  for (const z of [1.65, -1.55]) for (const s of [-1, 1]) VK.wheel(g, s * 1.02, 0.55, z, 0.55, 0.42, { style: 'mil', rim: cam });
  put(g, gShell([{ z: -2.75, p: SEC.hex(1.5, 0.55, 2.3, 1.0, 2.0, 1.45, 0.06) }, { z: 0.2, p: SEC.hex(1.5, 0.5, 2.3, 1.0, 2.05, 1.62, 0.06) }, { z: 1.9, p: SEC.hex(1.4, 0.5, 2.25, 0.95, 1.9, 1.35, 0.05) }, { z: 2.8, p: SEC.hex(1.2, 0.7, 2.0, 0.9, 1.6, 1.1, 0.04) }], { endCh: 0.04 }), cam);
  put(g, gShell([{ z: -1.7, p: SEC.trap(1.75, 1.55, 1.5, 2.0, 0.06) }, { z: 0.1, p: SEC.trap(1.75, 1.55, 1.5, 2.0, 0.06) }, { z: 0.9, p: SEC.trap(1.75, 1.55, 1.5, 1.68, 0.04) }]), cam);
  for (const s of [-1, 1]) pbox(g, 0.6, 0.3, 0.03, V.glass, s * 0.4, 1.83, 0.5, -0.95, 0, 0, 0);
  for (const s of [-1, 1]) { for (const z of [1.65, -1.55]) VK.fender(g, s, 1.02, z, 0.6, 0.45, cam, 0.55); VK.light(g, s * 0.7, 1.15, 2.75, 0.08); }
  VK.roll(g, 0.95, 1.75, -0.7, 1.6, 0.18, V.canvasS);
  pcyl(g, 0.05, 0.06, 1.3, V.steel, -0.55, 2.6, -1.3, 0, 0, 0, 6); VK.sight(g, -0.55, 3.25, -1.3, 0.35, 0.3, 0.3, V.steel);
  VK.stow(g, 0, 1.45, -2.3, 1.2, 0.3, 0.8, cam); VK.ant(g, 0.75, 1.45, -2.4, 2.4, 0.08);
  emSides('BW', g, 1.16, 1.2, 0.7, 0.38);
  const t = grp(g, 0, 2.0, -1.2);
  pcyl(t, 0.32, 0.34, 0.12, V.steel, 0, 0.06, 0, 0, 0, 0, 10);
  const barrel = grp(t, 0, 0.3, 0); pbox(barrel, 0.3, 0.26, 0.6, V.gun, 0, 0, 0.1, 0, 0, 0, 0.02); VK.tube(barrel, 0.045, 0.75, V.gun, 0, 0.02, 0.35, 6);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, 1.15); barrel.add(muzzle);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 2.2 });
});
// Wiesel 1 (MK 20 / TOW): kleiner Kettenträger
function wiesel(side, type, tow) {
  const V = VK.mats(), cam = pnt('BW'), g = new THREE.Group();
  VK.tracks(g, { L: 3.4, x: 0.8, w: 0.38, n: 3, r: 0.26, drive: 'front', rollers: 1, rr: 0.08, span: 1.7, ys: 0.55, yi: 0.5, wheelMat: cam });
  put(g, gShell([{ z: -1.75, p: SEC.T(1.15, 0.38, 1.85, 0.72, 1.18, 0.05) }, { z: 0.6, p: SEC.T(1.15, 0.32, 1.85, 0.72, 1.2, 0.05) }, { z: 1.55, p: SEC.T(1.15, 0.45, 1.85, 0.72, 0.95, 0.04) }, { z: 1.8, p: SEC.T(1.1, 0.68, 1.75, 0.72, 0.85, 0.03) }], { endCh: 0.03 }), cam);
  put(g, gShell([{ z: -1.4, p: SEC.trap(1.5, 1.15, 1.3, 1.5, 0.05) }, { z: 0.0, p: SEC.trap(1.5, 1.15, 1.3, 1.5, 0.05) }, { z: 0.5, p: SEC.trap(1.5, 1.15, 1.3, 1.2, 0.03) }]), cam);
  pbox(g, 1.0, 0.25, 0.04, V.glass, 0.25, 1.38, 0.25, -0.9, 0, 0, 0);
  VK.grille(g, -0.35, 1.19, 0.85, 0.6, 0.6, 4); VK.light(g, 0.7, 0.95, 1.65, 0.07);
  VK.ant(g, 0.55, 1.5, -1.3, 2.0, 0.1);
  emSides('BW', g, 0.93, 1.0, -0.4, 0.3);
  const t = grp(g, -0.15, 1.5, -0.5);
  pcyl(t, 0.3, 0.32, 0.12, V.steel, 0, 0.06, 0, 0, 0, 0, 10);
  const barrel = grp(t, 0, 0.35, 0.1);
  let muzzle;
  if (!tow) {
    pbox(t, 0.8, 0.42, 0.85, cam, 0, 0.3, 0, 0, 0, 0, 0.04);
    const gn = VK.gun(t, { y: 0.32, z: 0.4, len: 1.8, r: 0.035, r0: 0.06, mat: V.gun, sleeves: [[0.1, 0.7, 0.03]], mantlet: { w: 0.35, h: 0.3, d: 0.25, mat: cam } });
    return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 2.4 });
  }
  pbox(t, 0.25, 0.4, 0.25, V.steel, 0, 0.2, 0, 0, 0, 0, 0.02);
  for (const s of [-1, 1]) { VK.tube(barrel, 0.15, 1.35, V.canvasS, s * 0.3, 0.1, -0.5, 10); put(barrel, VK.gCyl(0.13, 0.13, 0.02, 10), V.black, s * 0.3, 0.1, 0.86, Math.PI / 2, 0, 0); }
  VK.sight(barrel, 0, 0.05, -0.2, 0.3, 0.3, 0.4, V.steel);
  muzzle = new THREE.Object3D(); muzzle.position.set(0.3, 0.1, 0.9); barrel.add(muzzle);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 2.6 });
}
reg('af_wiesel_mk', (s, t) => wiesel(s, t, false));
reg('af_wiesel_tow', (s, t) => wiesel(s, t, true));
reg('af_marder', (side) => {
  const { g, t, gn } = marder(side, pnt('BW'), { cross: (g) => emSides('BW', g, 1.7, 1.75, -0.6, 0.5) });
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3.2 });
});
// Mungo: offener Ladeaufbau, Überrollbügel, MG
reg('af_mungo', (side) => {
  const V = VK.mats(), cam = pnt('BW'), g = new THREE.Group();
  for (const z of [1.4, -1.3]) for (const s of [-1, 1]) VK.wheel(g, s * 0.98, 0.5, z, 0.5, 0.42, { style: 'mil', rim: cam });
  put(g, gShell([{ z: -2.3, p: SEC.box(1.9, 0.55, 1.15, 0.05) }, { z: 2.0, p: SEC.box(1.9, 0.55, 1.15, 0.06) }, { z: 2.35, p: SEC.box(1.8, 0.6, 1.05, 0.05) }]), cam);
  VK.cab(g, { W: 1.85, H: 0.8, L: 1.1, z: 2.3, y: 1.15, mat: cam, slope: 0.35, win: { side: 1 }, belt: 0.25 });
  for (const s of [-1, 1]) { pbox(g, 0.06, 0.5, 2.6, cam, s * 0.93, 1.4, -0.9, 0, 0, 0, 0.01); pcyl(g, 0.04, 0.04, 1.0, V.steel, s * 0.85, 1.9, 0.2, 0, 0, 0, 5); VK.light(g, s * 0.7, 0.95, 2.36, 0.08); }
  pcyl(g, 0.04, 0.04, 1.7, V.steel, 0, 2.4, 0.2, 0, 0, Math.PI / 2, 5);
  pbox(g, 1.8, 0.05, 2.6, V.black, 0, 1.17, -0.9, 0, 0, 0, 0.005);
  VK.ant(g, 0.75, 1.65, -2.0, 2.0, 0.1);
  emSides('BW', g, 0.96, 0.9, 1.3, 0.3);
  const t = grp(g, 0, 1.4, -0.8);
  pcyl(t, 0.06, 0.06, 0.6, V.steel, 0, 0.3, 0, 0, 0, 0, 5);
  const barrel = grp(t, 0, 0.65, 0); pbox(barrel, 0.12, 0.14, 0.55, V.gun, 0, 0, 0.1, 0, 0, 0, 0.01); VK.tube(barrel, 0.025, 0.8, V.gun, 0, 0.02, 0.35, 6);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, 1.2); barrel.add(muzzle);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 2.5 });
});
// Wolf (G-Klasse): kantiger Geländewagen mit Lafette
reg('af_wolf', (side) => {
  const V = VK.mats(), cam = pnt('BW'), g = new THREE.Group();
  for (const z of [1.3, -1.15]) for (const s of [-1, 1]) VK.wheel(g, s * 0.82, 0.42, z, 0.42, 0.3, { style: 'car', rim: cam });
  put(g, gShell([{ z: -2.2, p: SEC.box(1.75, 0.5, 1.25, 0.05) }, { z: 2.05, p: SEC.box(1.75, 0.5, 1.25, 0.06) }, { z: 2.2, p: SEC.box(1.68, 0.55, 1.2, 0.05) }]), cam);
  VK.cab(g, { W: 1.72, H: 0.85, L: 3.2, z: 1.0, y: 1.24, mat: V.canvasS, slope: 0.12, win: { side: 2, rear: true }, belt: 0.1, ct: 0.06 });
  for (const s of [-1, 1]) { for (const z of [1.3, -1.15]) VK.fender(g, s, 0.82, z, 0.44, 0.32, cam, 0.42); VK.light(g, s * 0.6, 1.0, 2.21, 0.09); }
  pbox(g, 1.85, 0.12, 0.14, V.steel, 0, 0.62, 2.25, 0, 0, 0, 0.02); VK.spare(g, 0, 1.1, -2.35, 0.4, 0.28);
  VK.ant(g, 0.7, 2.09, -1.6, 2.0, 0.08);
  emSides('BW', g, 0.88, 0.95, -0.6, 0.32);
  const t = grp(g, 0, 2.09, -0.7);
  pcyl(t, 0.2, 0.2, 0.08, V.steel, 0, 0.04, 0, 0, 0, 0, 8);
  const barrel = grp(t, 0, 0.32, 0); pbox(barrel, 0.12, 0.14, 0.55, V.gun, 0, 0, 0.1, 0, 0, 0, 0.01); VK.tube(barrel, 0.025, 0.75, V.gun, 0, 0.02, 0.35, 6);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, 1.1); barrel.add(muzzle);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 3 });
});
// MAN-Lkw (BW, Frontlenker) bzw. Ural-4320 (SA/TAL/MUJ, Haube)
function cargo(side, type) {
  const fac = type.faction, bw = fac === 'BW', cam = pnt(fac);
  const tk = truck(cam, bw ? { L: 8.0, cab: 'over', r: 0.6, W: 2.55, axles: [2.8, 1.3, -2.0, -3.2] } : { L: 7.4, cab: 'bonnet', r: 0.6, W: 2.5, noseL: 1.7, noseH: 0.95, axles: [2.4, -1.6, -2.95] });
  const V = VK.mats();
  cargoBody(tk.g, cam, tk.deckY, tk.zr + 0.1, tk.zc - 0.15, tk.W, { tarp: bw ? V.canvasS : fac === 'SA' ? V.canvasG : VK.mats().canvasW });
  if (bw) emSides('BW', tk.g, tk.W / 2 + 0.01, tk.deckY + 1.0, tk.zc + 0.9, 0.5);
  if (fac === 'SA') star(ctx(), tk.g, tk.W / 2 + 0.01, tk.deckY + 0.95, tk.zc + 0.9, '+x', 0.5);
  const muzzle = new THREE.Object3D(); tk.g.add(muzzle);
  return VK.finish({ root: tk.g, muzzle, height: 3.4 });
}
reg('af_truck', cargo); reg('af_ural', cargo);
// V6-B: Bergepanzer der Sowjetarmee (Kettenbergefahrzeug, Grundform des Bergepanzers mit Olivlack, ohne Kennung)
reg('af_brem', () => recovery('N', { paint: pnt('SA') }));
// Büffel (Bergepanzer 3)
reg('af_buffel', (side) => {
  const V = VK.mats(), cam = pnt('BW'), g = new THREE.Group();
  const L = 7.3, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.4, x: 1.35, w: 0.6, n: 7, r: 0.34, drive: 'rear', rollers: 4, skirt: 'panels', hullProf: [[-hl, 0.7, 1.6], [-hl + 0.25, 0.45, 1.68], [hl - 1.0, 0.45, 1.68], [hl - 0.3, 0.55, 1.4], [hl, 0.95, 1.2]] });
  upper(g, cam, [[hl - 2.8, 1.66, 2.65, 2.4, 2.1], [hl - 0.9, 1.66, 2.65, 2.4, 2.1], [hl - 0.35, 1.66, 2.1, 2.4, 2.1]]);
  for (const s of [-1, 1]) VK.periscope(g, s * 0.5, 2.65, hl - 0.75, 0, 1);
  const blade = grp(g, 0, 0.9, hl + 0.35); pbox(blade, 3.4, 0.85, 0.2, cam, 0, 0.1, 0, -0.3, 0, 0, 0.04);
  pbox(g, 2.8, 0.12, 2.8, V.steel, 0, 1.75, -2.0, 0, 0, 0, 0.02);
  VK.stow(g, 0.8, 1.81, -2.4, 0.9, 0.7, 0.9, cam); VK.stow(g, -0.8, 1.81, -2.6, 0.9, 0.55, 0.9, V.canvasS);
  const crane = grp(g, 1.0, 1.72, 0.0);
  pcyl(crane, 0.35, 0.4, 0.5, V.steel, 0, 0.25, 0, 0, 0, 0, 10);
  const boom = grp(crane, 0, 0.5, 0); boom.rotation.x = -0.45; pbox(boom, 0.32, 0.36, 3.8, cam, 0, 0, -1.7, 0, 0, 0, 0.04);
  pcyl(g, 0.02, 0.02, 1.4, V.black, 1.0, 2.6, -3.2, 0, 0, 0, 3);
  pbox(g, 0.14, 0.14, 0.14, MODEL_KIT.M.redLight, -0.9, 2.72, hl - 1.6, 0, 0, 0, 0);
  VK.ant(g, -0.9, 2.65, hl - 2.4, 2.2, -0.08); VK.towHook(g, 0.95, -hl, 1.7);
  emSides('BW', g, 1.71, 1.4, 0, 0.5);
  const muzzle = new THREE.Object3D(); g.add(muzzle);
  return VK.finish({ root: g, muzzle, height: 3.4 });
});
// PzH 2000 (BW)
reg('af_pzh2000', (side) => {
  const g = new THREE.Group(), V = VK.mats(), cam = pnt('BW');
  const L = 7.6, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.45, x: 1.38, w: 0.55, n: 7, r: 0.33, drive: 'front', rollers: 0, skirt: 'panels', hullProf: [[-hl, 0.6, 1.62], [-hl + 0.2, 0.45, 1.65], [hl - 1.1, 0.45, 1.65], [hl - 0.25, 0.6, 1.3], [hl, 0.95, 1.18]] });
  VK.grille(g, 0.6, 1.66, hl - 1.5, 1.4, 1.2, 6); VK.hatch(g, -0.8, 1.66, hl - 1.1, 0.3, cam);
  emSides('BW', g, 1.75, 1.35, 1.5, 0.5);
  const t = grp(g, 0, 1.65, -0.7);
  turretPrism(t, cam, [[-1.65, -2.3], [1.65, -2.3], [1.65, 1.7], [1.2, 2.3], [-1.2, 2.3], [-1.65, 1.7]], 0, 1.15, { ct: 0.08, top: 0.95 });
  VK.cupola(t, 0.8, 1.15, -0.5, 0.36, cam, 5); VK.hatch(t, -0.8, 1.15, -0.6, 0.32, cam);
  for (const s of [-1, 1]) VK.smoke(t, s * 1.67, 0.8, 1.8, 4, s * 1.4, 0.5);
  VK.ant(t, -1.2, 1.15, -2.0, 2.4, -0.05);
  const gn = VK.gun(t, { y: 0.63, z: 2.25, len: 7.2, r: 0.09, r0: 0.15, mat: cam, sleeves: [[0.3, 3.2, 0.05]], evac: [3.9, 0.9, 0.08], brake: 'pepper', mantlet: { w: 0.8, h: 0.75, d: 0.5, mat: cam } });
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3.6 });
});

// ====================== Sowjetische / erbeutete Fahrzeuge ======================
const sovStars = (fac) => (fac === 'SA' ? (g, W, roof) => { for (const s of [-1, 1]) star(ctx(), g, s * (W / 2 + 0.01), 1.55, -1.0, s > 0 ? '+x' : '-x', 0.5); } : null);
reg('af_bmp', (side, type) => bmp('N', 'bmp1', { paint: pnt(type.faction), stars: sovStars(type.faction) }));
reg('af_bmp2', (side, type) => bmp('N', 'bmp2', { paint: pnt(type.faction), stars: sovStars(type.faction) }));
reg('af_bmd', (side, type) => bmp('N', 'bmd', { paint: pnt(type.faction), stars: sovStars(type.faction) }));
reg('af_btr70', (side, type) => btr('N', 'btr70', { paint: pnt(type.faction), stars: type.faction === 'SA' ? (g, W) => { for (const s of [-1, 1]) star(ctx(), g, s * 1.36, 1.7, 0.4, s > 0 ? '+x' : '-x', 0.5); } : null }));
reg('af_btr80', (side, type) => btr('N', 'btr80', { paint: pnt(type.faction), stars: type.faction === 'SA' ? (g, W) => { for (const s of [-1, 1]) star(ctx(), g, s * 1.36, 1.7, 0.4, s > 0 ? '+x' : '-x', 0.5); } : null }));
// T-55 / T-62: halbkugeliger Gussturm, fünf große Laufrollen ohne Stützrollen, Zusatztanks
function tank55(side, type, t62) {
  const fac = type.faction, cam = pnt(fac), V = VK.mats(), g = new THREE.Group();
  const L = t62 ? 6.6 : 6.4, hl = L / 2;
  const tr = VK.tracks(g, { L: L - 0.2, x: 1.3, w: 0.58, n: 5, r: 0.41, drive: 'rear', ys: 0.75, yi: 0.65, rs: 0.32, ri: 0.32, rollers: 0, spoked: true, span: 4.4, wheelMat: cam });
  tankHull(g, cam, { wl: 2.0, W: 3.25, ys: tr.top + 0.03, prof: [[-hl, 0.75, 1.48], [-hl + 0.2, 0.45, 1.52], [hl - 1.0, 0.45, 1.55], [hl - 0.2, 0.55, 1.15], [hl, 0.95, 1.05, 0.98]] });
  for (const s of [-1, 1]) pbox(g, 0.62, 0.04, L - 0.5, cam, s * 1.3, tr.top + 0.05, -0.1, 0, 0, 0, 0.01);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) pcyl(g, 0.22, 0.22, 0.75, cam, s * 1.35, tr.top + 0.3, -0.5 - i * 0.85, Math.PI / 2, 0, 0, 10); // Außentanks auf der Kettenabdeckung
  if (VK.det(1)) for (const s of [-1, 1]) pcyl(g, 0.28, 0.28, 0.95, cam, s * 0.65, 1.85, -hl - 0.05, 0, 0, Math.PI / 2, 10);
  VK.grille(g, 0, 1.53, -2.1, 1.9, 1.4, 6);
  VK.light(g, -1.0, 1.4, hl - 0.6, 0.1); VK.hatch(g, -0.6, 1.5, hl - 1.2, 0.27, cam);
  if (fac === 'SA') star(ctx(), g, 0, 1.25, hl - 0.15, '+z', 0.45);
  const t = grp(g, 0, 1.52, 0.35);
  put(t, VK.gDome({ rf: 1.25, rb: 1.3, rx: 1.2, h: 0.75, flat: 0.15 }), cam);
  put(t, VK.gRev([[1.28, -0.1], [1.25, 0.04], [1.15, 0.04]], { axis: 'y', segs: VK.sg(18, 14, 12, 8) }), cam);
  VK.cupola(t, -0.5, 0.62, -0.25, 0.35, cam, 4); VK.hatch(t, 0.5, 0.62, -0.3, 0.32, cam);
  VK.mg(t, 0.5, 0.82, -0.05, 1.2, true, false, cam);
  pbox(t, 0.3, 0.3, 0.25, V.steel, -0.6, 0.35, 0.9, 0, 0, 0, 0.02); put(t, VK.gCyl(0.12, 0.12, 0.03, 8), V.lens, -0.6, 0.35, 1.03, Math.PI / 2, 0, 0); // IR-Scheinwerfer
  if (fac === 'SA') for (const s of [-1, 1]) star(ctx(), t, s * 1.22, 0.25, 0.0, s > 0 ? '+x' : '-x', 0.5);
  VK.ant(t, -0.9, 0.3, -0.9, 2.2, -0.08);
  const gn = VK.gun(t, { y: 0.28, z: 1.1, len: t62 ? 4.7 : 4.3, r: 0.065, r0: 0.1, mat: cam, evac: t62 ? [1.2, 0.55, 0.06] : [3.2, 0.55, 0.06], mantlet: { w: 0.6, h: 0.45, d: 0.3, round: true, mat: cam } });
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 2.9 });
}
reg('af_t55', (s, t) => tank55(s, t, false)); reg('af_t62', (s, t) => tank55(s, t, true));
// ZSU-23-4 Schilka: flacher, breiter Turm, Rundsuchradar (dreht), vier Rohre
reg('af_shilka', (side, type) => {
  const fac = type.faction, cam = pnt(fac), V = VK.mats(), g = new THREE.Group();
  const L = 6.5, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.05, x: 1.22, w: 0.5, n: 6, r: 0.3, drive: 'front', rollers: 0, skirt: 'plate', skirtY0: 0.8, hullProf: [[-hl, 0.55, 1.5], [-hl + 0.2, 0.42, 1.55], [hl - 1.0, 0.42, 1.55], [hl, 0.85, 1.25]] });
  for (const s of [-1, 1]) if (fac === 'SA') star(ctx(), g, s * 1.54, 1.35, -1.8, s > 0 ? '+x' : '-x', 0.5);
  VK.hatch(g, -0.7, 1.55, hl - 0.9, 0.28, cam);
  const t = grp(g, 0, 1.55, -0.4);
  turretPrism(t, cam, [[-1.4, -1.3], [1.4, -1.3], [1.45, 0.8], [1.1, 1.35], [-1.1, 1.35], [-1.45, 0.8]], 0, 0.85, { ct: 0.08, top: 0.95 });
  for (const s of [-1, 1]) VK.stow(t, s * 1.48, 0.15, -0.2, 0.2, 0.55, 1.4, cam);
  pcyl(t, 0.08, 0.1, 0.5, V.steel, 0, 1.1, -0.9, 0, 0, 0, 6);
  const radar = grp(t, 0, 1.4, -0.9);
  put(radar, VK.gRev([[0.65, -0.04], [0.65, 0.04], [0.1, 0.18]], { axis: 'z', segs: VK.sg(14, 12, 10, 8) }), V.radar, 0, 0.1, 0, -0.4, 0, 0);
  VK.hatch(t, 0.6, 0.85, -0.6, 0.3, cam);
  const barrel = grp(t, 0, 0.55, 1.3); barrel.rotation.x = -0.35;
  pbox(barrel, 1.4, 0.3, 0.7, cam, 0, 0.1, 0.1, 0, 0, 0, 0.04);
  for (const [x, y] of [[-0.55, 0.0], [-0.25, 0.2], [0.25, 0.2], [0.55, 0.0]]) VK.tube(barrel, 0.035, 2.1, V.gun, x, y, 0.3, 6);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.1, 2.4); barrel.add(muzzle);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 3.3, radar });
});
// BM-21 Grad auf Ural-4320
reg('af_bm21', (side, type) => {
  const fac = type.faction, cam = pnt(fac), V = VK.mats();
  const tk = truck(cam, { L: 7.4, cab: 'bonnet', r: 0.6, W: 2.5, noseL: 1.7, noseH: 0.95, axles: [2.4, -1.6, -2.95] });
  const g = tk.g;
  if (fac === 'SA') for (const s of [-1, 1]) star(ctx(), g, s * 1.26, tk.deckY + 1.0, tk.zc + 0.9, s > 0 ? '+x' : '-x', 0.5);
  pbox(g, 2.3, 0.3, tk.zc - tk.zr - 0.3, cam, 0, tk.deckY + 0.15, (tk.zc + tk.zr) / 2, 0, 0, 0, 0.03);
  const t = grp(g, 0, tk.deckY + 0.3, tk.zr + 1.2);
  pcyl(t, 0.6, 0.65, 0.3, V.steel, 0, 0.15, 0, 0, 0, 0, 12);
  const barrel = grp(t, 0, 0.75, -0.4); barrel.rotation.x = -0.3;
  pbox(barrel, 2.1, 1.45, 0.25, cam, 0, 0.25, -0.2, 0, 0, 0, 0.03);
  const nr = VK.det(2) ? 5 : 3, nc = VK.det(2) ? 8 : 5;
  for (let r = 0; r < nr; r++) for (let q = 0; q < nc; q++) VK.tube(barrel, 0.075 * (VK.det(2) ? 1 : 1.5), 3.0, V.gun, -0.84 + q * 1.68 / (nc - 1), -0.22 + r * 1.0 / (nr - 1) + (q % 2) * 0.04, -0.2, 6);
  for (const zz of [0.4, 2.2]) pbox(barrel, 2.15, 1.3, 0.08, V.steel, 0, 0.27, zz, 0, 0, 0, 0.01);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.2, 2.9); barrel.add(muzzle);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 3.6 });
});
// 2S1 Gwosdika
reg('af_2s1', (side, type) => {
  const fac = type.faction, cam = pnt(fac), V = VK.mats(), g = new THREE.Group();
  const L = 7.2, hl = L / 2;
  trackedBody(g, cam, { L, W: 2.85, x: 1.15, w: 0.5, n: 7, r: 0.28, drive: 'front', rollers: 0, skirt: 'plate', skirtY0: 0.78, hullProf: [[-hl, 0.55, 1.5], [-hl + 0.2, 0.42, 1.55], [hl - 1.3, 0.42, 1.55], [hl, 0.85, 1.3]] });
  upper(g, cam, [[hl - 2.3, 1.55, 1.85, 2.8, 2.5], [hl - 0.4, 1.55, 1.85, 2.8, 2.5], [hl, 1.4, 1.48, 2.7, 2.4]]);
  for (const s of [-1, 1]) if (fac === 'SA') star(ctx(), g, s * 1.44, 1.3, 2.0, s > 0 ? '+x' : '-x', 0.5);
  VK.hatch(g, -0.6, 1.85, hl - 1.0, 0.27, cam); VK.grille(g, 0.6, 1.86, hl - 1.3, 0.9, 1.0, 5);
  const t = grp(g, 0, 1.55, -1.0);
  turretPrism(t, cam, [[-1.25, -1.4], [1.25, -1.4], [1.3, 0.7], [0.9, 1.4], [-0.9, 1.4], [-1.3, 0.7]], 0, 1.0, { ct: 0.08, top: 0.88 });
  VK.cupola(t, -0.55, 1.0, -0.4, 0.34, cam, 4); VK.hatch(t, 0.55, 1.0, -0.4, 0.3, cam);
  VK.ant(t, -1.0, 1.0, -1.1, 2.0, -0.08);
  const gn = VK.gun(t, { y: 0.55, z: 1.35, len: 3.8, r: 0.065, r0: 0.11, mat: cam, evac: [1.6, 0.6, 0.06], brake: 'baffle', mantlet: { w: 0.6, h: 0.5, d: 0.4, mat: cam } });
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3.2 });
});
// UAZ-469 mit Plane und MG
reg('af_uaz', (side, type) => {
  const fac = type.faction, cam = pnt(fac), V = VK.mats(), g = new THREE.Group();
  for (const z of [1.15, -1.2]) for (const s of [-1, 1]) VK.wheel(g, s * 0.78, 0.42, z, 0.42, 0.28, { style: 'car', rim: cam });
  put(g, gShell([{ z: -1.95, p: SEC.box(1.68, 0.52, 1.18, 0.05) }, { z: 1.3, p: SEC.box(1.68, 0.52, 1.18, 0.05) }, { z: 1.9, p: SEC.box(1.5, 0.55, 1.05, 0.06) }]), cam);
  put(g, gShell([{ z: 0.85, p: SEC.box(1.55, 1.15, 1.32, 0.05) }, { z: 1.95, p: SEC.box(1.4, 1.1, 1.2, 0.05) }]), cam);
  VK.cab(g, { W: 1.66, H: 0.85, L: 2.6, z: 0.85, y: 1.17, mat: V.canvasG, slope: 0.12, win: { side: 2 }, belt: 0.15, ct: 0.08 });
  for (const s of [-1, 1]) { for (const z of [1.15, -1.2]) VK.fender(g, s, 0.78, z, 0.44, 0.3, cam, 0.42); VK.light(g, s * 0.55, 1.0, 1.92, 0.08); }
  if (fac === 'SA') for (const s of [-1, 1]) star(ctx(), g, s * 0.85, 0.9, 0.2, s > 0 ? '+x' : '-x', 0.32);
  VK.spare(g, 0, 1.0, -2.1, 0.4, 0.25); VK.ant(g, 0.7, 2.02, -1.4, 1.8, 0.1);
  const t = grp(g, 0, 2.02, -0.7);
  pcyl(t, 0.06, 0.07, 0.4, V.steel, 0, 0.2, 0, 0, 0, 0, 5);
  const barrel = grp(t, 0, 0.45, 0); pbox(barrel, 0.12, 0.14, 0.55, V.gun, 0, 0, 0.1, 0, 0, 0, 0.01); VK.tube(barrel, 0.025, 0.75, V.gun, 0, 0.02, 0.35, 6);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, 1.1); barrel.add(muzzle);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 2.8 });
});

// ====================== Taliban / Mudschaheddin ======================
function hilux(side, type, kind, ctx) {
  const fac = type.faction, civ = VK.paint(kind === 'technical' ? 'civil' : 'civilBlue'), V = VK.mats(), M = MODEL_KIT.M;
  const r = pickup('N', { paint: civ, noGun: kind !== 'technical', shield: true, cargo: true });
  const g = r.root;
  if (kind === 'technical') { pbox(r.turret, 0.25, 0.25, 0.25, VK.mats().can, 0.3, 0.75, 0.0, 0, 0, 0, 0.02); return r; }
  // Kämpfer auf der Ladefläche – V4-FIX: sitzend auf den Bordwänden, Blick nach innen, Füße auf der Ladefläche
  // (Soldaten-Baukasten statt Quaderfiguren; Zivilkleidung in 4 Farbvarianten, ohne religiöse Symbole)
  const look = fac === 'MUJ' ? 'MUJ' : 'TAL';
  const list = [];
  // 3 Kämpfer (Dreiecksbudget Fahrzeug ~4 000): links vorn/hinten, rechts Mitte
  for (const [i, sd, z] of [[0, -1, -1.0], [1, 1, -1.5], [2, -1, -2.05]]) list.push({ look, variant: 11 + i * 23, x: sd * 0.72, y: 1.52, z, ry: -sd * Math.PI / 2, scale: 1.1 });
  g.add(buildRiders(list, ctx && ctx.quality));
  return r;
}
reg('af_technical', (s, t, c) => hilux(s, t, 'technical', c)); reg('af_pickup', (s, t, c) => hilux(s, t, 'transport', c));
// Motorrad mit Fahrer
reg('af_bike', (side, type, ctx) => {
  const V = VK.mats(), M = MODEL_KIT.M, g = new THREE.Group(), body = VK.paint('rust');
  for (const z of [0.72, -0.68]) VK.wheel(g, 0.001, 0.36, z, 0.36, 0.12, { style: 'car', rim: V.steel, both: true }); // V4-END: beidseitig
  pbox(g, 0.18, 0.2, 1.2, V.steel, 0, 0.6, 0.0, 0.15, 0, 0, 0.02); pbox(g, 0.32, 0.26, 0.55, body, 0, 0.85, 0.2, 0, 0, 0, 0.04); pbox(g, 0.26, 0.1, 0.7, V.black, 0, 0.88, -0.35, 0, 0, 0, 0.02);
  pbox(g, 0.26, 0.26, 0.36, V.wornSteel, 0, 0.47, 0.08, 0, 0, 0, 0.03); // V4-END: Motorblock
  pcyl(g, 0.025, 0.025, 0.6, V.steel, 0, 0.8, 0.62, 0.35, 0, 0, 4); pcyl(g, 0.02, 0.02, 0.7, V.steel, 0, 1.08, 0.5, 0, 0, Math.PI / 2, 4);
  // V4-FIX: Fahrer (sitzend, Soldaten-Baukasten statt Quaderfigur; Zivilkleidung, Gewehr in Bereithaltung)
  g.add(buildRiders([{ look: type.faction === 'MUJ' ? 'MUJ' : 'TAL', variant: 37, y: 0.95, z: -0.3, scale: 1.12 }], ctx && ctx.quality));
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 1.6, 0.4); g.add(muzzle);
  return VK.finish({ root: g, muzzle, height: 2.3 });
});
// ZPU-1 / ZU-23-2: Flak auf Zweirad-Lafette
function flak(side, type, twin) {
  const V = VK.mats(), cam = pnt(type.faction === 'SA' ? 'SA' : 'MUJ'), g = new THREE.Group();
  for (const s of [-1, 1]) VK.wheel(g, s * (twin ? 1.15 : 0.85), 0.42, 0, 0.42, 0.22, { style: 'mil', rim: cam });
  pbox(g, twin ? 2.1 : 1.5, 0.22, 1.3, cam, 0, 0.6, 0, 0, 0, 0, 0.03); pbox(g, 0.18, 0.16, 1.9, V.steel, 0, 0.5, -1.5, 0.12, 0, 0, 0.02);
  if (twin) for (const s of [-1, 1]) { const l = grp(g, s * 0.9, 0.45, 0.6); l.rotation.y = s * 0.5; pbox(l, 0.12, 0.12, 1.2, V.steel, 0, 0, 0.5, 0, 0, 0, 0.01); }
  const turret = grp(g, 0, 0.75, 0);
  pcyl(turret, 0.35, 0.4, 0.2, cam, 0, 0.1, 0, 0, 0, 0, 10);
  pbox(turret, 0.4, 0.08, 0.4, V.black, -0.65, 0.3, -0.3, 0, 0, 0, 0.01); pbox(turret, 0.4, 0.08, 0.4, V.black, 0.65, 0.3, -0.3, 0, 0, 0, 0.01);
  pbox(turret, 1.3, 0.75, 0.05, cam, 0, 0.75, 0.5, -0.15, 0, 0, 0.01);
  const barrel = grp(turret, 0, 0.6, 0.2); barrel.rotation.x = -0.5;
  pbox(barrel, 0.45, 0.3, 0.7, cam, 0, 0, 0.1, 0, 0, 0, 0.03);
  for (const x of twin ? [-0.22, 0.22] : [0]) { VK.tube(barrel, 0.035, 2.0, V.gun, x, 0, 0.3, 6); if (VK.det(2)) VK.tube(barrel, 0.06, 0.2, V.gun, x, 0, 2.15, 6); }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 2.4); barrel.add(muzzle);
  return VK.finish({ root: g, turret, barrel, muzzle, height: 2.2 });
}
reg('af_zpu1', (s, t) => flak(s, t, false)); reg('af_zu23', (s, t) => flak(s, t, true));

// ====================== Hubschrauber ======================
// Rumpf aus elliptischen Querschnitten: st = [[z, rx, ry, cy, flat]…] (weich schattiert)
function fuselage(g, mat, st, n = VK.sg(14, 12, 10, 8)) { return put(g, gShell(st.map(([z, rx, ry, cy, fl]) => ({ z, p: SEC.ell(rx, ry, cy, n, fl || 0) })), { smooth: true }), mat); }
// Glaskanzel als halbe Ellipsenschale über der Rumpfoberseite
function canopy(g, mat, st, n = VK.sg(10, 8, 8, 6)) {
  const half = (rx, ry, cy) => { const o = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; o.push([Math.cos(a) * rx, cy + Math.sin(a) * ry]); } return o; };
  return put(g, gShell(st.map(([z, rx, ry, cy]) => ({ z, p: half(rx, ry, cy) })), { smooth: true }), mat);
}
function gear(g, V, pts) { for (const [x, z, h] of pts) { pcyl(g, 0.05, 0.05, h, V.steel, x, -h / 2 - 0.5, z, 0, 0, 0, 5); put(g, VK.gCyl(0.22, 0.22, 0.16, 10), V.tire, x, -h - 0.55, z, 0, 0, Math.PI / 2); } }
function heli(side, type, v) {
  const V = VK.mats(), fac = type.faction || (side === 'RU' ? 'SA' : 'BW');
  const bw = fac === 'BW', g = VK.airGroup();
  const cam = bw ? VK.paint(v === 'nh90' || v === 'tiger' ? 'flecktarn' : 'usGreen') : side === 'UA' ? VK.paint('ua') : VK.paint('sovOlive');
  const rotors = [];
  let turret = null, barrel = null, muzzle = new THREE.Object3D();
  if (v === 'hind') {
    fuselage(g, cam, [[-2.6, 0.45, 0.55, 0.25], [-1.6, 0.85, 0.85, 0.05], [0.4, 0.95, 0.95, 0.0, 0.2], [1.6, 0.75, 0.8, -0.15], [2.6, 0.5, 0.55, -0.3], [3.3, 0.25, 0.3, -0.4]]);
    fuselage(g, cam, [[-7.4, 0.12, 0.18, 0.55], [-2.5, 0.42, 0.5, 0.3]]);
    canopy(g, V.glass, [[2.0, 0.42, 0.42, 0.15], [2.8, 0.32, 0.38, -0.05], [3.2, 0.12, 0.2, -0.2]]); canopy(g, V.glass, [[0.9, 0.48, 0.55, 0.55], [1.7, 0.42, 0.45, 0.45]]);
    for (const s of [-1, 1]) { fuselage(g, cam, [[-1.6, 0.32, 0.3, 0], [0.9, 0.36, 0.34, 0]], 10).position.set(s * 0.6, 1.0, 0); put(g, VK.gCyl(0.27, 0.27, 0.03, 10), V.black, s * 0.6, 1.0, 0.92, Math.PI / 2, 0, 0); }
    const wing = grp(g, 0, -0.05, 0.3); for (const s of [-1, 1]) { pbox(wing, 2.4, 0.12, 0.9, cam, s * 2.0, -0.2, 0, 0, 0, s * -0.22, 0.03); for (const dx of [1.4, 2.3, 3.0]) { VK.tube(wing, 0.17, 1.3, V.steel, s * dx, -0.55 - (dx - 1.4) * 0.22, -0.5, 8); } }
    pbox(g, 0.08, 1.3, 1.0, cam, 0, 1.05, -7.1, -0.25, 0, 0, 0.02); pbox(g, 2.2, 0.07, 0.6, cam, 0, 0.55, -6.6, 0, 0, 0, 0.02);
    gear(g, V, [[0, 2.4, 0.5], [-1.0, -0.8, 0.7], [1.0, -0.8, 0.7]]);
    pcyl(g, 0.4, 0.45, 0.4, V.steel, 0, 1.3, 0.4, 0, 0, 0, 10);
    rotors.push(VK.rotor(g, 0, 1.6, 0.4, 8.5, 5, { chord: 0.5 }));
    const tr = VK.rotor(g, 0.25, 1.3, -7.2, 1.6, 3, { chord: 0.25, disc: false }); tr.rotation.z = Math.PI / 2; rotors.push(tr);
    if (fac === 'SA') for (const s of [-1, 1]) star(ctx(), g, s * 0.5, 0.45, -4.0, s > 0 ? '+x' : '-x', 0.55);
    turret = grp(g, 0, -0.55, 2.9); barrel = grp(turret, 0, 0, 0);
    put(barrel, VK.gRev([[0.22, -0.2], [0.22, 0.1], [0, 0.25]], { axis: 'z', segs: 8 }), V.steel, 0, 0, 0); VK.tube(barrel, 0.035, 0.9, V.gun, 0, -0.05, 0.2, 6);
    muzzle.position.set(0, -0.05, 1.15); barrel.add(muzzle);
  } else if (v === 'tiger') {
    fuselage(g, cam, [[-2.3, 0.35, 0.5, 0.25], [-1.0, 0.6, 0.8, 0.1], [0.8, 0.62, 0.85, 0.0], [2.0, 0.5, 0.65, -0.1], [3.0, 0.2, 0.3, -0.25]]);
    fuselage(g, cam, [[-6.4, 0.12, 0.16, 0.5], [-2.2, 0.32, 0.45, 0.3]]);
    canopy(g, V.glass, [[1.6, 0.42, 0.45, 0.4], [2.6, 0.25, 0.25, 0.05]]); canopy(g, V.glass, [[0.4, 0.45, 0.5, 0.75], [1.3, 0.42, 0.45, 0.6]]);
    for (const s of [-1, 1]) { fuselage(g, cam, [[-1.3, 0.28, 0.28, 0], [0.4, 0.3, 0.3, 0]], 10).position.set(s * 0.55, 0.95, 0); pbox(g, 1.9, 0.09, 0.7, cam, s * 1.35, -0.15, 0.3, 0, 0, s * -0.12, 0.02); for (const dx of [1.3, 2.0]) VK.tube(g, 0.15, 1.3, V.steel, s * dx, -0.45, -0.3, 8); }
    pbox(g, 0.07, 1.1, 0.8, cam, 0, 0.9, -6.2, -0.2, 0, 0, 0.02); pbox(g, 1.8, 0.07, 0.5, cam, 0, 0.5, -5.9, 0, 0, 0, 0.02);
    gear(g, V, [[0, -5.7, 0.4], [-0.75, 1.3, 0.55], [0.75, 1.3, 0.55]]);
    pcyl(g, 0.06, 0.06, 0.9, V.steel, 0, 1.5, 0.4, 0, 0, 0, 6); put(g, VK.gRev([[0.22, -0.15], [0.22, 0.15], [0, 0.25]], { axis: 'y', segs: 10 }), V.glass, 0, 2.05, 0.4);
    rotors.push(VK.rotor(g, 0, 1.4, 0.4, 6.5, 4));
    const tr = VK.rotor(g, 0.25, 1.0, -6.3, 1.2, 3, { chord: 0.2, disc: false }); tr.rotation.z = Math.PI / 2; rotors.push(tr);
    bwCrossSides(g, 0.62, 0.3, -2.6);
    turret = grp(g, 0, -0.5, 2.3); barrel = grp(turret, 0, 0, 0);
    put(barrel, VK.gRev([[0.2, -0.2], [0.2, 0.1], [0, 0.22]], { axis: 'z', segs: 8 }), V.steel, 0, 0, 0); VK.tube(barrel, 0.035, 1.1, V.gun, 0, -0.03, 0.15, 6);
    muzzle.position.set(0, -0.03, 1.3); barrel.add(muzzle);
  } else { // ch53 / nh90 / mi8: Transporthubschrauber
    const big = v === 'ch53', nh = v === 'nh90';
    const R = big ? 1.45 : nh ? 1.2 : 1.25, Lf = big ? 4.4 : nh ? 3.3 : 3.6;
    fuselage(g, cam, [[-Lf - 0.4, R * 0.6, R * 0.75, 0.3], [-Lf + 0.6, R, R, 0.0, 0.25], [Lf - 1.2, R, R, 0.0, 0.25], [Lf - 0.2, R * 0.85, R * 0.8, -0.15, 0.2], [Lf + 0.5, R * 0.55, R * 0.5, -0.35], [Lf + 0.85, R * 0.2, R * 0.25, -0.45]]);
    fuselage(g, cam, [[-Lf - 5.6, 0.16, 0.22, 0.6], [-Lf - 0.3, R * 0.45, R * 0.55, 0.35]]);
    canopy(g, V.glass, [[Lf - 0.3, R * 0.78, R * 0.55, 0.05], [Lf + 0.45, R * 0.5, R * 0.35, -0.2], [Lf + 0.8, R * 0.2, R * 0.15, -0.35]]);
    for (const s of [-1, 1]) { fuselage(g, cam, [[-1.6, 0.38, 0.36, 0], [0.9, 0.42, 0.4, 0]], 10).position.set(s * (R * 0.45), R + 0.15, nh ? -0.6 : 0.3); }
    if (VK.det(2)) for (const s of [-1, 1]) for (let i = 0; i < (big ? 6 : 4); i++) put(g, VK.gCyl(0.16, 0.16, 0.03, 8), V.glass, s * (R - 0.04), 0.35, Lf - 1.8 - i * 0.85, 0, 0, Math.PI / 2);
    if (big) for (const s of [-1, 1]) { fuselage(g, cam, [[-1.6, 0.5, 0.45, 0], [1.3, 0.5, 0.45, 0]], 10).position.set(s * (R + 0.35), -0.65, 0.2); }
    if (v === 'mi8') for (const s of [-1, 1]) { fuselage(g, cam, [[-0.2, 0.32, 0.32, 0], [1.5, 0.32, 0.32, 0]], 10).position.set(s * (R + 0.2), -0.4, 0.4); }
    pbox(g, 0.1, 1.6, 1.1, cam, 0, 1.4, -Lf - 5.4, -0.25, 0, 0, 0.02); pbox(g, 2.4, 0.07, 0.6, cam, 0, 0.8, -Lf - 5.0, 0, 0, 0, 0.02);
    gear(g, V, [[0, Lf - 0.3, 0.5], [-R * 0.9, -1.0, 0.55], [R * 0.9, -1.0, 0.55]]);
    pcyl(g, 0.4, 0.45, 0.45, V.steel, 0, R + 0.65, 0.3, 0, 0, 0, 10);
    rotors.push(VK.rotor(g, 0, R + 0.9, 0.3, big ? 9.5 : nh ? 7.8 : 8.5, big ? 6 : nh ? 4 : 5, { chord: 0.55 }));
    const tr = VK.rotor(g, 0.3, 1.5, -Lf - 5.5, big ? 2.0 : 1.5, 4, { chord: 0.25, disc: false }); tr.rotation.z = Math.PI / 2; rotors.push(tr);
    if (nh) { for (const s of [-1, 1]) { put(g, VK.gBox(0.02, 0.9, 0.9, 0), V.white, s * (R + 0.01), 0.3, 0.6); put(g, VK.gBox(0.03, 0.6, 0.14, 0), MODEL_KIT.M.redLight, s * (R + 0.02), 0.3, 0.6); put(g, VK.gBox(0.03, 0.14, 0.6, 0), MODEL_KIT.M.redLight, s * (R + 0.02), 0.3, 0.6); } }
    if (bw) bwCrossSides(g, R + 0.01, 0.2, -1.6);
    else if (fac === 'SA' || side === 'RU') for (const s of [-1, 1]) star(ctx(), g, s * 0.5, 0.6, -Lf - 2.0, s > 0 ? '+x' : '-x', 0.6);
    else if (side === 'UA') MODEL_KIT.iff(g, side, R + 0.05, -1.5, 0.9);
    g.add(muzzle);
  }
  return VK.finish({ root: g, turret, barrel, muzzle, height: 2.6, rotors });
}
function bwCrossSides(g, x, y, z) { for (const s of [-1, 1]) bwCross(ctx(), g, s * x, y, z, s > 0 ? '+x' : '-x', 0.6); }
for (const v of ['ch53', 'nh90', 'tiger', 'hind', 'mi8']) reg(`af_${v}`, (s, t) => heli(s, t, v));
// Modern-Epoche nutzt 'af_mi8' ohne Fraktionsendung (UA/RU)
registerModel('af_mi8', (side, type) => heli(side, { faction: side === 'RU' ? 'SA' : 'UAX' }, 'mi8'));

// V4-VEH-A: Neubau der Grund-Fahrzeuge (Ukraine-Kampagne/Gefecht: leopard, t72, t90, bradley, bmp, btr, tankdestroyer,
// gepard, himars, patriot, irist, s400, radartruck, pantsir, spg, pickup, truck, recovery, heli) mit dem Fahrzeug-Baukasten.
// Registrierung über registerModel (Vorrang vor den alten Funktionen in models.js, die weiter über MODEL_KIT aufrufbar sind).
// Knoten wie bisher: root, turret (Drehung), barrel (Höhenrichtung), muzzle (Mündungsfeuer), radar/radar2, rotors, height.
import * as THREE from 'three';
import { registerModel, MODEL_KIT } from '../models.js';
import { VK } from './vehicles_kit.js';

const { SEC, put, grp, pbox, pcyl, tube, gShell, gPrism, gDome, gBox, gRev } = VK;
const camo = (side) => VK.paint(VK.schemeFor(side));
// RU-Kennung: weiße Raute (wie modern/models.js), UA: gelb/blaues Band
export function mark(g, side, y, z, s = 0.5) {
  if (side === 'UA') MODEL_KIT.iff(g, side, y, z, Math.min(1.2, s * 2));
  else if (side === 'RU') put(g, VK.gBox(s, 0.03, s, 0.005), MODEL_KIT.M.iffRU, 0, y, z, 0, Math.PI / 4, 0);
}

// ---------------------------------------------------------------- gemeinsame Bauteile
// Kampfpanzerwanne aus T-Querschnitten: prof = [[z, yb, yt]…] (von hinten nach vorn), ys = Kettenabdeckung unten
export function tankHull(g, mat, o) {
  const st = o.prof.map(([z, yb, yt, ys]) => { const yS = Math.min(ys ?? o.ys, yt - 0.03); return { z, p: SEC.T(o.wl, Math.min(yb, yS - 0.02), o.W, yS, yt, o.ct ?? 0.07) }; });
  return put(g, gShell(st, { endCh: o.endCh ?? 0.04 }), mat);
}
// Wanne mit geneigten Seiten (Schützenpanzer, Radpanzer): prof = [[z, yb, ym, yt, wb, wm, wt]…]
export function sideHull(g, mat, prof, o = {}) {
  const st = prof.map(([z, yb, ym, yt, wb, wm, wt]) => ({ z, p: SEC.hex(wb, yb, wm, ym, wt, yt, o.ct ?? 0.06) }));
  return put(g, gShell(st, { endCh: o.endCh ?? 0.04 }), mat);
}
// Keil (Zusatzpanzerung): Viereck-Querschnitte entlang z, x0..x1 innen/außen, yb..yt
export function wedge(p, mat, secs, side = 1) {
  const st = secs.map(([z, x0, x1, yb, yt]) => ({ z, p: VK.chamferPoly([[side * x0, yb], [side * x1, yb], [side * x1, yt], [side * x0, yt]], 0.025) }));
  return put(p, gShell(st), mat);
}
// Turm aus Grundriss (x,z), y0..y1
export const turretPrism = (p, mat, poly, y0, y1, o) => put(p, gPrism(poly, y0, y1, o), mat);
// Heckkorb (Stauraum) am Turm: Rahmen + Säcke
export function basket(t, mat, x0, x1, z0, z1, y, h = 0.4) {
  const V = VK.mats();
  if (!VK.det(1)) return;
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  pbox(t, w, 0.04, 0.04, V.steel, cx, y + h, z0, 0, 0, 0, 0.01);
  for (const x of [x0, x1]) pbox(t, 0.04, 0.04, d, V.steel, x, y + h, cz, 0, 0, 0, 0.01);
  if (VK.det(2)) {
    pbox(t, w * 0.45, h * 0.8, d * 0.7, V.canvasG, cx - w * 0.22, y + h * 0.42, cz, 0, 0.05, 0, 0.08);
    pbox(t, w * 0.4, h * 0.65, d * 0.6, V.canvasS, cx + w * 0.25, y + h * 0.34, cz + 0.05, 0, -0.08, 0, 0.08);
  }
}

// ================================================================= LEOPARD 2A6
export function leopard2(side, o = {}) {
  const g = new THREE.Group(), V = VK.mats(), cam = o.paint || camo(side);
  const L = 7.4;
  const tr = VK.tracks(g, { L: 7.0, x: 1.4, w: 0.64, n: 7, r: 0.34, drive: 'rear', ys: 0.82, yi: 0.72, rs: 0.34, ri: 0.32, span: 4.75, wheelMat: cam, hidden: true });
  tankHull(g, cam, { wl: 2.15, W: 3.42, ys: tr.top + 0.02, prof: [[-3.7, 0.95, 1.6], [-3.45, 0.5, 1.72], [2.25, 0.48, 1.72], [3.2, 0.5, 1.42], [3.72, 1.0, 1.24, 1.02]] });
  VK.skirts(g, { kind: 'panels', x: 1.72, y0: 0.62, y1: 1.15, zr: -3.35, zf: 3.5, mat: cam, heavy: 2 });
  // Deck: Motorraumgitter, Auspuffgitter, Fahrerluke + Winkelspiegel, Scheinwerfer, Werkzeug
  VK.grille(g, 0, 1.74, -2.55, 2.0, 1.5, 7);
  if (VK.det(2)) for (const s of [-1, 1]) VK.grille(g, s * 1.45, 1.4, -3.2, 0.5, 0.8, 4);
  VK.hatch(g, 0.55, 1.73, 2.45, 0.3, cam);
  for (const dx of [-0.25, 0, 0.25]) VK.periscope(g, 0.55 + dx, 1.73, 2.85, 0, 0.9);
  for (const s of [-1, 1]) { VK.light(g, s * 1.45, 1.62, 3.32, 0.11); if (VK.det(2)) pbox(g, 0.36, 0.3, 0.05, V.steel, s * 1.45, 1.58, 3.47, -0.3, 0, 0, 0.01); }
  VK.tools(g, -1.35, 1.73, -0.3);
  if (VK.det(2)) { VK.stow(g, 1.35, 1.72, 0.6, 0.45, 0.3, 1.2, cam); VK.stow(g, -1.35, 1.72, 1.4, 0.4, 0.25, 0.9, cam); }
  VK.towHook(g, 1.0, -3.7, 1.8);
  VK.tailLights(g, 3.0, 1.45, -3.72);
  // Turm
  const t = grp(g, 0, 1.72, -0.35);
  turretPrism(t, cam, [[-1.5, -2.75], [1.5, -2.75], [1.62, -1.6], [1.62, 0.75], [1.4, 1.3], [-1.4, 1.3], [-1.62, 0.75], [-1.62, -1.6]], 0, 0.84, { ct: 0.07, top: 0.985 });
  for (const s of [-1, 1]) wedge(t, cam, [[0.7, 0.46, 1.63, 0.08, 0.84], [1.3, 0.46, 1.44, 0.08, 0.8], [2.15, 0.46, 0.78, 0.16, 0.5], [2.35, 0.46, 0.56, 0.22, 0.36]], s);
  // Seitliche Zusatzmodule (Turmwangen)
  for (const s of [-1, 1]) wedge(t, cam, [[-0.3, 1.62, 1.75, 0.15, 0.78], [0.75, 1.62, 1.75, 0.12, 0.82]], s);
  const gn = VK.gun(t, { y: 0.42, z: 1.35, len: 6.4, r: 0.07, r0: 0.12, sleeves: [[0.2, 3.3, 0.035], [4.4, 6.0, 0.025]], evac: [3.4, 0.85, 0.055], brake: 'mrs', mat: cam, mantlet: { w: 0.8, h: 0.6, d: 0.5, z: 0.15, mat: cam } });
  // Visiere, Luken, PERI, MG, Nebelwerfer, Antennen, Heckkorb, Windsensor
  VK.sight(t, 0.95, 0.84, 0.75, 0.55, 0.32, 0.5, cam); // EMES-Hauptvisier
  const peri = VK.sight(t, 0.62, 0.84, -0.15, 0.36, 0.42, 0.4, V.steel); // PERI R17
  VK.hatch(t, 0.62, 0.84, -0.85, 0.34, cam); VK.hatch(t, -0.65, 0.84, -0.75, 0.34, cam);
  if (VK.det(2)) for (let i = 0; i < 5; i++) VK.periscope(t, 0.62 + Math.sin(i * 1.2 + 2) * 0.42, 0.84, -0.85 + Math.cos(i * 1.2 + 2) * 0.42, i * 1.2 + 2, 0.8);
  VK.mg(t, -0.65, 1.05, -0.45, 1.0);
  for (const s of [-1, 1]) VK.smoke(t, s * 1.72, 0.55, -0.85, 4, s * 1.45, 0.55);
  VK.ant(t, 1.3, 0.84, -2.5, 2.6, 0.06); VK.ant(t, -1.3, 0.84, -2.5, 2.4, -0.06);
  if (VK.det(2)) { pcyl(t, 0.025, 0.025, 0.5, V.steel, -0.2, 1.09, -2.2, 0, 0, 0, 4); pbox(t, 0.12, 0.08, 0.12, V.steel, -0.2, 1.35, -2.2, 0, 0, 0, 0.01); }
  basket(t, cam, -1.45, 1.45, -3.25, -2.75, 0.2, 0.42);
  mark(t, side, 0.87, -1.7);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3 });
}

// ================================================================= T-72B3 / T-90A
export function t72(side, variant = 't72', o = {}) {
  const g = new THREE.Group(), V = VK.mats(), cam = o.paint || camo(side);
  const t90 = variant === 't90', L = 6.9;
  const tr = VK.tracks(g, { L: 6.6, x: 1.36, w: 0.58, n: 6, r: 0.38, drive: 'rear', ys: 0.82, yi: 0.7, rs: 0.33, ri: 0.33, rollers: 3, spoked: true, span: 4.5, rr: 0.12, wheelMat: o.wheelMat || cam, ...(o.run || {}) });
  tankHull(g, cam, { wl: 2.1, W: 3.32, ys: tr.top + 0.02, prof: [[-3.45, 0.75, 1.62], [-3.25, 0.45, 1.66], [2.1, 0.45, 1.68], [3.05, 0.5, 1.4], [3.45, 0.95, 1.18, 1.0]] });
  // Wannenbug: Kontakt-5 auf dem Oberbug (schräg), Spritzschutzbrett
  if (o.era !== false && !o.k1) VK.eraRow(g, 0, 1.56, 2.6, 6, 0.44, 0.1, 0.5, -0.32, 0, V.era);
  if (o.k1) for (let r = 0; r < 2; r++) VK.eraRow(g, 0, 1.5 + r * 0.1, 2.35 + r * 0.32, 7, 0.4, 0.1, 0.3, -0.32, 0, V.era);
  if (o.turbine && VK.det(1)) pbox(g, 2.2, 0.35, 0.12, V.black, 0, 1.4, -3.47, 0, 0, 0, 0.01);
  if (VK.det(2)) pbox(g, 2.2, 0.16, 0.06, cam, 0, 1.76, 2.15, -0.9, 0, 0, 0.01);
  VK.skirts(g, { kind: o.skirt || (t90 ? 'era' : 'rubber'), x: 1.66, y0: 0.72, y1: 1.12, zr: -2.9, zf: 3.1, mat: cam, eraMat: V.era });
  for (const s of [-1, 1]) pbox(g, 0.66, 0.04, 6.4, cam, s * 1.36, tr.top + 0.03, -0.15, 0, 0, 0, 0.01); // Kettenabdeckung
  // Heck: Zusatztanks (Fässer), Grabenbalken, Lüftergitter, Auspuff links
  VK.grille(g, 0, 1.69, -2.3, 2.0, 1.5, 6);
  if (VK.det(1) && o.drums !== false) for (const s of [-1, 1]) pcyl(g, 0.28, 0.28, 1.05, cam, s * 0.72, 1.98, -3.45, 0, 0, Math.PI / 2, 10);
  if (VK.det(2)) pcyl(g, 0.12, 0.12, 2.9, V.wood, 0, 1.78, -3.05, 0, 0, Math.PI / 2, 6);
  if (VK.det(2)) pbox(g, 0.4, 0.25, 0.7, V.black, -1.5, 1.38, -2.6, 0, 0, 0, 0.02);
  for (const s of [-1, 1]) { VK.light(g, s * 1.25, 1.62, 2.95, 0.09); }
  VK.hatch(g, 0, 1.6, 2.35, 0.28, cam); VK.periscope(g, 0, 1.6, 2.65, 0, 0.9);
  for (const s of [-1, 1]) VK.jerrycan(g, s * 1.45, 1.72, -1.6 + s * 0.3, 0);
  VK.towHook(g, 0.95, -3.45, 1.6);
  mark(g, side, 1.72, -1.2);
  // Turm
  const t = grp(g, 0, 1.68, -0.15);
  if (!t90) {
    put(t, gDome({ rf: 1.45, rb: 1.6, rx: 1.42, h: 0.78, flat: 0.35, y0: -0.02, ...(o.dome || {}) }), cam);
    put(t, gRev([[1.5, -0.12], [1.46, 0.04], [1.38, 0.04]], { axis: 'y', segs: VK.sg(20, 16, 12, 8) }), cam, 0, 0, -0.05);
    if (o.k1) { // Kontakt-1: Bausteinreihen im Bogen um die Turmfront und auf dem Dach
      for (let row = 0; row < 2; row++) for (let i = 0; i < 9; i++) { const a = -1.05 + i * 0.2625; if (Math.abs(a) < 0.18) continue; pbox(t, 0.34, 0.18, 0.3, V.era, Math.sin(a) * (1.36 - row * 0.3), 0.32 + row * 0.28, Math.cos(a) * (1.34 - row * 0.35), -0.25 - row * 0.3, a, 0, 0.02); }
    } else if (o.era !== false) {
      // Kontakt-5 „Muschel“-Keile vorn, Dachkacheln
      for (const s of [-1, 1]) {
        const k = grp(t, s * 0.72, 0.36, 1.12); k.rotation.y = s * 0.42;
        pbox(k, 0.92, 0.5, 0.5, V.era, 0, 0, 0, -0.15, 0, 0, 0.04);
        if (VK.det(2)) for (let i = 0; i < 3; i++) pbox(k, 0.28, 0.05, 0.4, V.era, -0.3 + i * 0.3, 0.27, -0.02, -0.15, 0, 0, 0.01);
      }
      if (VK.det(2)) for (const s of [-1, 1]) VK.eraRow(t, s * 0.75, 0.72, 0.35, 3, 0.3, 0.07, 0.45, 0, 0, V.era);
    }
  } else {
    // T-90A: geschweißter, kantiger Turm mit Kontakt-5
    turretPrism(t, cam, [[-1.2, -1.75], [1.2, -1.75], [1.55, -0.9], [1.6, 0.4], [1.3, 1.05], [-1.3, 1.05], [-1.6, 0.4], [-1.55, -0.9]], -0.05, 0.72, { ct: 0.08, top: 0.92 });
    for (const s of [-1, 1]) wedge(t, V.era, [[0.55, 0.42, 1.55, 0.05, 0.74], [1.05, 0.42, 1.32, 0.05, 0.7], [1.75, 0.42, 0.7, 0.15, 0.38]], s);
    if (VK.det(2)) for (const s of [-1, 1]) VK.eraRow(t, s * 0.72, 0.74, 0.1, 3, 0.32, 0.07, 0.5, 0, 0, V.era);
    // Shtora-Blender („rote Augen“) und Laserwarner
    for (const s of [-1, 1]) { pbox(t, 0.34, 0.3, 0.3, V.steel, s * 0.95, 0.55, 1.12, 0, 0, 0, 0.04); put(t, VK.gCyl(0.11, 0.11, 0.04, 10), MODEL_KIT.M.redLight, s * 0.95, 0.55, 1.28, Math.PI / 2, 0, 0); }
  }
  const gn = VK.gun(t, { y: 0.28, z: 1.25, len: 5.3, r: 0.07, r0: 0.12, sleeves: [[0.15, 1.5, 0.04], [2.3, 4.7, 0.035]], evac: [1.55, 0.65, 0.06], mat: cam, mantlet: { w: 0.7, h: 0.5, d: 0.35, z: 0.05, round: true, mat: cam } });
  VK.sight(t, -0.6, 0.62, 0.5, 0.42, 0.38, 0.5, V.steel); // 1A40/Sosna
  VK.cupola(t, 0.55, t90 ? 0.7 : 0.68, -0.35, 0.4, cam, 5);
  VK.mg(t, 0.55, 1.15, -0.05, 1.2, true, false, cam);
  VK.hatch(t, -0.55, t90 ? 0.72 : 0.7, -0.5, 0.34, cam);
  for (const s of [-1, 1]) VK.smoke(t, s * 1.15, 0.45, 0.6, 4, s * 0.9, 0.5);
  VK.ant(t, -0.9, 0.55, -1.25, 2.2, -0.08);
  if (VK.det(2)) for (const s of [-1, 1]) VK.stow(t, s * 1.05, 0.25, -1.45, 0.7, 0.4, 0.5, cam, s * 0.6);
  // Käfig gegen Drohnen („Cope Cage“) – nur T-72
  if (!t90 && o.cage !== false && VK.det(2)) {
    const c = grp(t, 0, 0, -0.1);
    for (const s of [-1, 1]) for (const z of [-1.3, 0.9]) pcyl(c, 0.03, 0.03, 0.9, V.cage, s * 1.3, 0.85, z, 0, 0, s * 0.25, 4);
    for (let i = 0; i < 6; i++) pbox(c, 0.05, 0.04, 2.8, V.cage, -1.25 + i * 0.5, 1.28, -0.2, 0, 0, 0, 0.005);
    for (const z of [-1.6, 0.0, 1.1]) pbox(c, 2.75, 0.04, 0.05, V.cage, 0, 1.28, z, 0, 0, 0, 0.005);
  }
  mark(t, side, 0.75, -1.1, 0.45);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3 });
}

// ================================================================= Gemeinsame Familien
// Aufbau mit geneigten Seiten: prof = [[z, yb, yt, wb, wt]…]
export function upper(g, mat, prof, o = {}) {
  const st = prof.map(([z, yb, yt, wb, wt]) => ({ z, p: SEC.trap(wb, yb, wt ?? wb, yt, o.ct ?? 0.06, 0.02) }));
  return put(g, gShell(st, { endCh: o.endCh ?? 0.03 }), mat);
}
// Kettenfahrzeug-Wanne (Schützenpanzer/Artillerie): untere Wanne + Aufbau. o: L, W, x (Kette), n, r, drive, rollers,
// deck (Oberkante Kettenabdeckung), roof, nose (z der Bugspitze unten), glacis (z wo das Dach beginnt), skirt
export function trackedBody(g, cam, o) {
  const V = VK.mats();
  const L = o.L, hl = L / 2;
  const tr = VK.tracks(g, { L: o.trackL ?? L - 0.2, x: o.x, w: o.w ?? 0.55, n: o.n ?? 6, r: o.r ?? 0.32, drive: o.drive ?? 'front', rollers: o.rollers ?? 3, spoked: o.spoked, ys: o.ys, yi: o.yi, rs: o.rs, ri: o.ri, wheelMat: o.wheelMat || V.steel, hidden: o.skirt === 'full' || o.skirt === 'panels', span: o.span });
  const ys = tr.top + 0.02, deck = o.deck ?? ys + 0.3;
  tankHull(g, cam, { wl: o.wl ?? (o.x * 2 - (o.w ?? 0.55) - 0.1), W: o.W, ys, prof: o.hullProf || [[-hl, 0.5, deck - 0.05], [-hl + 0.25, 0.42, deck], [hl - 0.9, 0.42, deck], [hl, 0.75, deck - 0.12, ys]] });
  if (o.skirt && o.skirt !== 'none') VK.skirts(g, { kind: o.skirt, x: o.W / 2 - 0.02, y0: o.skirtY0 ?? tr.wheelTop - 0.08, y1: ys + 0.06, zr: -hl + 0.5, zf: hl - 0.4, mat: cam });
  return { tr, ys, deck };
}
// Rad-Fahrgestell eines Radpanzers (Wanne mit geneigten Seiten), Achsen axles, Radradius r
export function wheeledBody(g, cam, o) {
  const { L, W, r = 0.55, axles, prof, tw = 0.42 } = o;
  for (const z of axles) for (const s of [-1, 1]) VK.wheel(g, s * (W / 2 - tw / 2 - 0.08), r, z, r, tw, { style: 'mil', rim: o.rim });
  sideHull(g, cam, prof);
}
// Lkw-Fahrgestell: Rahmen, Achsen, Kabine (cab: 'over' | 'bonnet'), Kraftstofftank, Kotflügel. Front bei z = L/2.
// → { g, deckY, zc (Kabinenrückwand), zr (Heck), W }
export function truck(paintMat, o = {}) {
  const V = VK.mats(), g = o.g || new THREE.Group(), cam = paintMat;
  const { L = 7.5, W = 2.5, r = 0.55, tw = 0.42, cab = 'over', cabL = 1.9, cabH = 1.65, frameY = r + 0.35, cabW = W } = o;
  const zf = L / 2, zr = -L / 2;
  const axles = o.axles || [zf - (cab === 'over' ? 1.15 : 1.4), ...(o.nAx === 2 ? [zr + 1.5] : o.nAx === 4 ? [zf - 2.55, zr + 2.6, zr + 1.2] : [zr + 2.5, zr + 1.15])];
  for (const z of axles) for (const s of [-1, 1]) VK.wheel(g, s * (W / 2 - tw / 2 - 0.04), r, z, r, tw, { style: o.wheelStyle || 'mil', rim: o.rim || cam });
  // Rahmen + Querträger
  for (const s of [-1, 1]) pbox(g, 0.16, 0.3, L - 0.5, V.steel, s * 0.5, frameY, -0.15, 0, 0, 0, 0.02);
  pbox(g, W - 0.1, 0.2, 0.18, V.steel, 0, frameY - 0.05, zr + 0.15, 0, 0, 0, 0.02); // Heckträger
  VK.tailLights(g, W - 0.1, frameY + 0.02, zr + 0.05);
  VK.towHook(g, frameY - 0.05, zr + 0.06, W * 0.6);
  let zc;
  const cabY = frameY + 0.12;
  if (cab === 'over') {
    const c = VK.cab(g, { W: cabW, H: cabH, L: cabL, z: zf - 0.12, y: cabY, mat: cam, slope: o.slope ?? 0.22, win: { side: 1, rear: true }, roofHatch: o.roofHatch, visor: o.visor, belt: o.belt });
    zc = c.zb;
    pbox(g, cabW, 0.45, 0.24, cam, 0, cabY + 0.1, zf - 0.02, 0, 0, 0, 0.04); // Front unten / Stoßfänger
    if (VK.det(1)) { const gw = cabW * 0.6; pbox(g, gw, 0.3, 0.03, V.black, 0, cabY + 0.42, zf - 0.11, 0, 0, 0, 0.005); }
    for (const s of [-1, 1]) VK.light(g, s * (cabW / 2 - 0.25), cabY + 0.12, zf + 0.1, 0.09);
    for (const s of [-1, 1]) { const m = VK.fender(g, s, W / 2 - tw / 2 - 0.04, axles[0], r, tw, cam); }
    if (VK.det(2)) for (const s of [-1, 1]) for (let i = 0; i < 2; i++) pbox(g, 0.35, 0.04, 0.18, V.steel, s * (cabW / 2 - 0.2), cabY - 0.12 - i * 0.28, zf - 0.55, 0, 0, 0, 0.01); // Trittstufen
  } else {
    const nL = o.noseL ?? 1.6, zb = zf - nL;
    VK.nose(g, { W: o.noseW ?? W * 0.62, z: zb, L: nL - 0.05, y: cabY, H: o.noseH ?? 0.95, mat: cam, slope: 0.08, lights: 0.9 });
    const c = VK.cab(g, { W: cabW, H: cabH, L: cabL, z: zb, y: cabY, mat: cam, slope: o.slope ?? 0.12, win: { side: 1, rear: true }, roofHatch: o.roofHatch, belt: o.belt ?? 0.48 });
    zc = c.zb;
    for (const s of [-1, 1]) { pbox(g, 0.55, 0.06, nL + 0.25, cam, s * (W / 2 - 0.3), r * 1.42, zf - nL / 2 - 0.1, 0, 0, 0, 0.02); pbox(g, 0.5, r * 0.5, 0.05, cam, s * (W / 2 - 0.3), r * 1.2, zf - 0.05, 0, 0, 0, 0.01); }
  }
  // Kraftstofftank, Batteriekasten
  if (VK.det(1)) { pcyl(g, 0.28, 0.28, 1.1, V.steel, W / 2 - 0.45, frameY - 0.15, zc - 0.7, Math.PI / 2, 0, 0, 10); pbox(g, 0.5, 0.45, 0.6, cam, -(W / 2 - 0.4), frameY - 0.12, zc - 0.6, 0, 0, 0, 0.03); }
  // hintere Kotflügel
  if (VK.det(1)) for (const z of axles.slice(1)) for (const s of [-1, 1]) pbox(g, tw + 0.1, 0.05, r * 2.1, V.black, s * (W / 2 - tw / 2 - 0.04), r * 2.05, z, 0, 0, 0, 0.01);
  if (VK.det(1)) VK.ant(g, -(cabW / 2 - 0.25), cabY + cabH, zc + 0.3, 2.2, -0.05);
  return { g, deckY: frameY + 0.17, zc, zr, zf, W, axles };
}
// Pritsche mit Bordwänden und Plane (Spriegel), von z0 (hinten) bis z1
export function cargoBody(g, cam, deckY, z0, z1, W, o = {}) {
  const V = VK.mats(), len = z1 - z0, zm = (z0 + z1) / 2;
  pbox(g, W, 0.12, len, V.wood, 0, deckY + 0.06, zm, 0, 0, 0, 0.02);
  for (const s of [-1, 1]) pbox(g, 0.06, 0.55, len, cam, s * (W / 2 - 0.03), deckY + 0.38, zm, 0, 0, 0, 0.02);
  pbox(g, W, 0.55, 0.06, cam, 0, deckY + 0.38, z0 + 0.03, 0, 0, 0, 0.02);
  if (o.tarp !== false) {
    const tm = o.tarp || V.canvasG, h = o.h ?? 1.55, y0 = deckY + 0.6;
    const sec = VK.SEC.rrect(W + 0.04, h * 2, y0, VK.sg(14, 12, 10, 8), 5).filter((q) => q[1] >= y0 - 1e-6);
    const p = [[-(W + 0.04) / 2, y0 - 0.02], [(W + 0.04) / 2, y0 - 0.02], ...sec.filter((q) => q[0] > 0).sort((a, b) => a[1] - b[1]), ...sec.filter((q) => q[0] <= 0).sort((a, b) => b[1] - a[1])];
    put(g, gShell([{ z: z0 + 0.02, p }, { z: z1 - 0.05, p }]), tm);
    if (VK.det(2)) for (let i = 1; i < 4; i++) pbox(g, W + 0.09, 0.05, 0.05, tm, 0, y0 + h - 0.02, z0 + len * i / 4, 0, 0, 0, 0.01);
  }
}

// Geschütztes Radfahrzeug (MRAP / Spähwagen / Geländewagen): V-Unterboden, Motorhaube, gepanzerte Kabine mit Scheiben.
// o: L, W, r, tw, wb (Radstand), noseL, H (Kabinenhöhe), y (Kabinenboden), slope, rear ('box' | 'bed' | 'none'), win (Seitenfenster)
export function mrap(cam, o = {}) {
  const V = VK.mats(), g = o.g || new THREE.Group();
  const { L = 6.0, W = 2.4, r = 0.6, tw = 0.42, wb = 3.6, noseL = 1.35, H = 1.25, y = r + 0.55, slope = 0.45 } = o;
  const zf = L / 2, zr = -L / 2;
  const zFA = zf - (o.fa ?? 0.95), zRA = zFA - wb;
  for (const z of [zFA, zRA]) for (const s of [-1, 1]) VK.wheel(g, s * (W / 2 - tw / 2), r, z, r, tw, { style: 'mil', rim: cam });
  // V-Unterboden
  put(g, gShell([{ z: zr + 0.3, p: SEC.hex(0.5, r * 0.55, W - 0.35, r + 0.15, W - 0.2, y + 0.02, 0.02) }, { z: zf - 0.45, p: SEC.hex(0.5, r * 0.6, W - 0.35, r + 0.15, W - 0.2, y + 0.02, 0.02) }]), cam);
  VK.nose(g, { W: W - 0.15, z: zf - noseL, L: noseL - 0.05, y, H: o.noseH ?? 0.65, mat: cam, slope: 0.12, lights: 0.82 });
  const c = VK.cab(g, { W, H, L: zf - noseL - zr, z: zf - noseL, y, mat: cam, slope, ct: 0.1, belt: o.belt ?? 0.38, win: { side: o.win ?? 2, rear: false }, mirrors: true, split: true });
  for (const s of [-1, 1]) for (const z of [zFA, zRA]) VK.fender(g, s, W / 2 - tw / 2, z, r + 0.04, tw + 0.05, cam, r);
  VK.tailLights(g, W, y + 0.25, zr - 0.005);
  VK.towHook(g, y - 0.2, zr, W * 0.6);
  if (VK.det(2)) { VK.spare(g, 0, y + 0.55, zr - 0.22, r * 0.85, 0.3, 0); }
  if (VK.det(2)) for (const s of [-1, 1]) VK.stow(g, s * (W / 2 - 0.25), y + H, zr + 0.6, 0.35, 0.22, 0.9, V.canvasS);
  return { g, roofY: y + H, zr, zf, W, cab: c };
}
// Fernbedienbare Waffenstation (RWS) bzw. Ringlafette auf dem Dach: turret/barrel/muzzle
export function rws(g, x, y, z, cam, o = {}) {
  const V = VK.mats();
  const t = grp(g, x, y, z);
  pcyl(t, 0.42, 0.45, 0.14, V.steel, 0, 0.07, 0, 0, 0, 0, 12);
  pbox(t, 0.6, 0.38, 0.7, cam, 0, 0.32, -0.05, 0, 0, 0, 0.04);
  const barrel = grp(t, 0, 0.42, 0.05);
  pbox(barrel, 0.24, 0.26, 0.8, V.gun, -0.12, 0, 0.1, 0, 0, 0, 0.02);
  VK.tube(barrel, o.gmg ? 0.05 : 0.03, o.len ?? 1.1, V.gun, -0.12, 0.02, 0.5, 6);
  VK.sight(barrel, 0.25, -0.1, 0.05, 0.26, 0.24, 0.3, V.steel);
  if (VK.det(2)) pbox(t, 0.2, 0.25, 0.3, V.can, -0.42, 0.3, -0.1, 0, 0, 0, 0.01);
  const muzzle = new THREE.Object3D(); muzzle.position.set(-0.12, 0.02, 0.5 + (o.len ?? 1.1)); barrel.add(muzzle);
  return { turret: t, barrel, muzzle };
}

// ================================================================= M2A2/A3 BRADLEY
export function bradley(side, o = {}) {
  const g = new THREE.Group(), V = VK.mats(), cam = o.paint || camo(side);
  const L = 6.55, hl = L / 2;
  const { ys } = trackedBody(g, cam, { L, W: 3.25, x: 1.27, w: 0.53, n: 6, r: 0.31, drive: 'front', rollers: 3, skirt: 'plate', hullProf: [[-hl, 0.55, 1.2], [-hl + 0.2, 0.45, 1.25], [hl - 1.0, 0.45, 1.25], [hl, 0.85, 1.2]] });
  upper(g, cam, [[-hl, 1.2, 2.25, 3.2, 3.05], [hl - 1.45, 1.2, 2.25, 3.2, 3.05], [hl - 0.05, 1.2, 1.45, 3.2, 3.0], [hl, 1.2, 1.38, 3.1, 2.95]]);
  // BUSK-Reaktivkacheln an den Seiten, Trimmbrett vorne, Heckrampe
  for (const s of [-1, 1]) { const r = VK.eraRow(g, s * 1.66, 1.72, -0.4, 6, 0.85, 0.75, 0.14, 0, s * Math.PI / 2, V.era); }
  VK.grille(g, 0.8, 2.26, 1.3, 1.0, 0.9, 5);
  VK.hatch(g, -0.95, 2.26, 1.75, 0.3, cam); VK.periscope(g, -0.95, 2.25, 2.1, 0, 0.9);
  if (VK.det(2)) pbox(g, 2.8, 0.06, 0.6, cam, 0, 1.45, hl - 0.2, -1.0, 0, 0, 0.01);
  pbox(g, 1.8, 1.0, 0.08, cam, 0, 1.3, -hl - 0.03, 0, 0, 0, 0.02); // Heckrampe
  for (const s of [-1, 1]) VK.light(g, s * 1.3, 1.25, hl + 0.02, 0.09);
  VK.towHook(g, 0.9, -hl - 0.05, 1.8);
  VK.hatch(g, -0.5, 2.26, -2.4, 0.5, cam);
  mark(g, side, 2.28, -1.6);
  // Turm (rechts versetzt) mit 25-mm-Kanone und TOW-Doppelstarter links
  const t = grp(g, 0.25, 2.25, 0.2);
  turretPrism(t, cam, [[-0.95, -1.3], [0.95, -1.3], [1.05, 0.2], [0.8, 1.15], [-0.8, 1.15], [-1.05, 0.2]], 0, 0.72, { ct: 0.06, top: 0.86 });
  pbox(t, 1.6, 0.35, 0.6, cam, 0, 0.25, -1.55, 0, 0, 0, 0.04); // Heckstaukasten
  const gn = VK.gun(t, { y: 0.35, z: 1.1, len: 2.7, r: 0.04, r0: 0.07, mat: V.gun, brake: 'slot', mantlet: { w: 0.5, h: 0.45, d: 0.3, mat: cam } });
  const tow = grp(t, -1.3, 0.45, -0.3);
  pbox(tow, 0.42, 0.5, 1.3, cam, 0, 0, 0, 0, 0, 0, 0.04);
  for (const dy of [-0.11, 0.11]) put(tow, VK.gCyl(0.08, 0.08, 0.02, 8), V.black, 0, dy, 0.66, Math.PI / 2, 0, 0);
  VK.sight(t, 0.45, 0.72, -0.4, 0.42, 0.42, 0.45, V.steel); // CIV
  VK.hatch(t, -0.35, 0.72, -0.45, 0.3, cam);
  for (const s of [-1, 1]) VK.smoke(t, s * 0.85, 0.35, 0.95, 4, s * 0.6, 0.45);
  VK.ant(t, -0.7, 0.72, -1.2, 2.2, -0.05);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3.2 });
}

// Marder 1A3: hoher Kasten, Zusatzpanzerung, kleiner Turm mit 20 mm und MILAN
export function marder(side, cam, o = {}) {
  const g = new THREE.Group(), V = VK.mats();
  const L = 6.8, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.25, x: 1.3, w: 0.52, n: 6, r: 0.33, drive: 'front', rollers: 3, skirt: 'plate', skirtY0: 0.85, hullProf: [[-hl, 0.55, 1.2], [-hl + 0.2, 0.45, 1.25], [hl - 1.3, 0.45, 1.25], [hl, 0.85, 1.2]] });
  upper(g, cam, [[-hl, 1.2, 2.2, 3.2, 3.0], [hl - 2.0, 1.2, 2.25, 3.2, 3.0], [hl - 0.1, 1.2, 1.45, 3.15, 2.9], [hl, 1.2, 1.38, 3.05, 2.85]]);
  for (const s of [-1, 1]) VK.eraRow(g, s * 1.62, 1.75, -0.6, 4, 1.25, 0.8, 0.1, 0, s * Math.PI / 2, cam);
  VK.hatch(g, -0.8, 2.22, hl - 2.1, 0.28, cam); VK.grille(g, 0.75, 2.24, hl - 1.7, 1.0, 1.1, 5);
  pbox(g, 1.6, 1.0, 0.08, cam, 0, 1.55, -hl - 0.03, 0, 0, 0, 0.02);
  for (let i = 0; i < 2; i++) VK.hatch(g, -0.6, 2.2, -1.6 - i * 0.9, 0.3, cam);
  for (const s of [-1, 1]) VK.light(g, s * 1.3, 1.3, hl + 0.02, 0.09);
  VK.towHook(g, 0.9, -hl - 0.05, 1.7);
  if (o.cross) o.cross(g);
  const t = grp(g, 0.3, 2.22, 0.2);
  turretPrism(t, cam, [[-0.85, -1.1], [0.85, -1.1], [0.95, 0.3], [0.65, 1.0], [-0.65, 1.0], [-0.95, 0.3]], 0, 0.62, { ct: 0.06, top: 0.82 });
  const gn = VK.gun(t, { y: 0.35, z: 0.95, len: 2.3, r: 0.035, r0: 0.06, mat: V.gun, sleeves: [[0.1, 0.9, 0.03]], mantlet: { w: 0.45, h: 0.35, d: 0.25, mat: cam } });
  const ml = grp(t, -1.05, 0.55, -0.2); pbox(ml, 0.3, 0.32, 0.5, V.steel, 0, 0, 0, 0, 0, 0, 0.02); VK.tube(ml, 0.07, 1.2, V.canvasS, 0, 0.2, -0.3, 8);
  VK.sight(t, 0.35, 0.62, -0.3, 0.35, 0.35, 0.4, V.steel); VK.hatch(t, -0.35, 0.62, -0.5, 0.28, cam);
  for (const s of [-1, 1]) VK.smoke(t, s * 0.85, 0.3, 0.55, 3, s * 1.0, 0.45);
  VK.ant(t, -0.75, 0.62, -0.9, 2.2, -0.05);
  return { g, t, gn };
}

// ================================================================= BMP-1/-2/-3, BMD
export function bmp(side, v = 'bmp2', o = {}) {
  const g = new THREE.Group(), V = VK.mats(), cam = o.paint || camo(side);
  const bmd = v === 'bmd', b3 = v === 'bmp3';
  const L = bmd ? 5.4 : b3 ? 6.7 : 6.7, hl = L / 2, W = bmd ? 2.6 : b3 ? 3.15 : 2.95;
  const { ys } = trackedBody(g, cam, { L, W, x: W / 2 - 0.3, w: bmd ? 0.4 : 0.5, n: bmd ? 5 : 6, r: bmd ? 0.27 : 0.31, drive: b3 ? 'rear' : 'front', rollers: 3, skirt: 'plate', skirtY0: 0.85, hullProf: [[-hl, 0.55, 1.15], [-hl + 0.2, 0.42, 1.2], [hl - 1.6, 0.42, 1.2], [hl, 0.75, 1.15]] });
  // Oberwanne: lang gestreckter, gerippter Bug (BMP) bzw. Bug mit Bugwelle (BMP-3), Dach
  const roof = bmd ? 1.62 : b3 ? 1.95 : 1.82;
  upper(g, cam, [[-hl, 1.15, roof - 0.12, W - 0.05, W - 0.45], [-hl + 0.25, 1.15, roof, W - 0.05, W - 0.4], [hl - 1.8, 1.15, roof, W - 0.05, W - 0.4], [hl - 0.05, 1.12, 1.25, W - 0.2, W - 0.5], [hl, 1.1, 1.18, W - 0.3, W - 0.6]]);
  if (!b3 && VK.det(2)) for (let i = 0; i < 6; i++) pbox(g, W - 0.6, 0.04, 0.05, cam, 0, 1.3 + i * 0.09, hl - 0.25 - i * 0.24, 0, 0, 0, 0.005); // Bugrippen
  if (b3) pbox(g, W - 0.4, 0.08, 0.6, cam, 0, 1.25, hl + 0.05, -0.6, 0, 0, 0.02); // Schwallbrett
  VK.grille(g, -0.75, roof + 0.01, hl - 1.3, 0.9, 0.8, 5);
  VK.hatch(g, -0.6, roof - 0.15, hl - 0.9, 0.28, cam);
  for (const s of [-1, 1]) { VK.light(g, s * (W / 2 - 0.35), 1.32, hl - 0.15, 0.08); if (!b3) for (let i = 0; i < 2; i++) VK.hatch(g, s * 0.55, roof, -0.9 - i * 0.9, 0.3, cam); }
  if (VK.det(1)) for (const s of [-1, 1]) pbox(g, 0.7, 0.75, 0.08, cam, s * 0.52, 1.0, -hl - 0.02, 0, 0, 0, 0.02); // Hecktüren (Kraftstofftanks)
  VK.towHook(g, 0.85, -hl - 0.04, 1.6);
  if (o.stars) o.stars(g, W, roof);
  mark(g, side, roof + 0.02, -1.8, 0.5);
  // Turm: konischer Zwei-Mann-Turm (BMP-2/3) bzw. Einmann (BMP-1/BMD)
  const t = grp(g, 0, roof, b3 ? 0.35 : 0.3);
  const two = v === 'bmp2' || b3;
  put(t, VK.gPrism(two ? [[-0.9, -0.85], [0.9, -0.85], [1.05, 0], [0.75, 0.95], [-0.75, 0.95], [-1.05, 0]] : [[-0.65, -0.7], [0.65, -0.7], [0.8, 0], [0.55, 0.7], [-0.55, 0.7], [-0.8, 0]], 0, 0.55, { ct: 0.08, top: 0.72 }), cam);
  let gn;
  if (v === 'bmp2' || bmd && o.cannon) gn = VK.gun(t, { y: 0.3, z: 0.75, len: 2.9, r: 0.035, r0: 0.06, mat: V.gun, brake: 'slot', mantlet: { w: 0.42, h: 0.32, d: 0.3, mat: cam } });
  else if (b3) { gn = VK.gun(t, { y: 0.32, z: 0.8, len: 2.3, r: 0.07, r0: 0.11, mat: cam, mantlet: { w: 0.8, h: 0.4, d: 0.35, mat: cam } }); VK.tube(gn.barrel, 0.035, 2.1, V.gun, 0.32, -0.02, 0.2, 6); }
  else gn = VK.gun(t, { y: 0.25, z: 0.6, len: 1.75, r: 0.065, r0: 0.08, mat: V.gun, mantlet: { w: 0.4, h: 0.3, d: 0.25, mat: cam } });
  // Panzerabwehrlenkrakete auf dem Turm (Maljutka/Konkurs)
  if (!b3) { const at = grp(t, two ? 0 : 0, 0.62, 0.0); pbox(at, 0.12, 0.12, 0.5, V.steel, 0, -0.05, 0, 0, 0, 0, 0.01); VK.tube(at, two ? 0.07 : 0.06, 1.15, two ? V.canvasS : cam, 0, 0.08, -0.45, 8); }
  VK.sight(t, two ? -0.45 : 0.3, 0.55, 0.25, 0.3, 0.25, 0.35, V.steel);
  VK.hatch(t, two ? 0.45 : -0.2, 0.55, -0.35, 0.28, cam);
  if (two) for (const s of [-1, 1]) VK.smoke(t, s * 0.78, 0.25, -0.5, 3, s * 1.6, 0.4);
  VK.ant(t, -0.55, 0.45, -0.6, 2.0, -0.08);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 2.8 });
}

// ================================================================= BTR-70/80/82
export function btr(side, v = 'btr82', o = {}) {
  const g = new THREE.Group(), V = VK.mats(), cam = o.paint || camo(side);
  const L = 7.6, hl = L / 2, W = 2.9, b70 = v === 'btr70';
  wheeledBody(g, cam, { L, W, r: 0.56, tw: 0.4, axles: [2.2, 0.85, -0.95, -2.3], rim: cam, prof: [
    [-hl, 0.75, 1.3, 1.85, 1.9, 2.9, 2.35], [-hl + 0.4, 0.55, 1.3, 2.05, 1.9, 2.9, 2.3], [hl - 1.9, 0.55, 1.3, 2.05, 1.9, 2.9, 2.3], [hl - 0.6, 0.6, 1.3, 1.6, 1.8, 2.85, 2.2], [hl, 0.95, 1.15, 1.25, 1.2, 2.2, 1.7]] });
  // Seitentür zwischen 2. und 3. Achse, Bugfenster mit Panzerklappen, Rettungs-/Wasserstrahlklappe
  if (VK.det(1)) for (const s of [-1, 1]) { pbox(g, 0.05, 0.6, 0.9, cam, s * 1.32, 1.45, -0.05, 0, 0, s * 0.27, 0.02); }
  for (const s of [-1, 1]) { pbox(g, 0.7, 0.32, 0.06, V.black, s * 0.42, 1.68, hl - 0.95, -0.85, 0, 0, 0.01); if (VK.det(2)) pbox(g, 0.75, 0.06, 0.4, cam, s * 0.42, 1.88, hl - 1.15, -0.2, 0, 0, 0.01); }
  for (const s of [-1, 1]) VK.light(g, s * 0.8, 1.32, hl - 0.15, 0.08);
  VK.grille(g, 0, 2.06, -2.6, 1.5, 1.1, 5);
  for (const z of [0.7, -0.4]) for (const s of [-1, 1]) VK.hatch(g, s * 0.55, 2.05, z, 0.28, cam);
  VK.towHook(g, 1.0, -hl, 1.4);
  if (!b70) VK.jerrycan(g, 1.2, 2.04, -1.6, 0);
  if (o.stars) o.stars(g, W);
  mark(g, side, 2.07, -1.5, 0.5);
  const t = grp(g, 0, 2.05, 0.5);
  put(t, VK.gPrism([[-0.55, -0.5], [0.55, -0.5], [0.65, 0.1], [0.42, 0.6], [-0.42, 0.6], [-0.65, 0.1]], 0, 0.5, { ct: 0.06, top: 0.62 }), cam);
  let gn;
  if (v === 'btr82') { gn = VK.gun(t, { y: 0.28, z: 0.55, len: 2.6, r: 0.035, r0: 0.06, mat: V.gun, brake: 'slot', mantlet: { w: 0.35, h: 0.3, d: 0.25, mat: cam } }); VK.sight(t, -0.35, 0.48, 0.1, 0.24, 0.22, 0.3, V.steel); for (const s of [-1, 1]) VK.smoke(t, s * 0.55, 0.15, -0.3, 3, s * 1.6, 0.4); }
  else gn = VK.gun(t, { y: 0.25, z: 0.55, len: 1.9, r: 0.045, r0: 0.07, mat: V.gun, brake: 'pepper', mantlet: { w: 0.35, h: 0.3, d: 0.25, mat: cam } });
  VK.ant(g, -1.1, 2.0, -1.8, 2.2, -0.06);
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 2.8 });
}

// ================================================================= Panzerjäger (UA: BTR-4E mit Stugna-P; RU: 9P157-2 Chrysanthema-S)
export function tankDestroyer(side) {
  const g = new THREE.Group(), V = VK.mats(), cam = camo(side);
  const L = 7.4, hl = L / 2, W = 2.95, wheeled = side === 'UA';
  let roofY;
  if (wheeled) {
    wheeledBody(g, cam, { L, W, r: 0.58, tw: 0.42, axles: [2.35, 0.95, -0.95, -2.35], rim: cam, prof: [
      [-hl, 0.65, 1.4, 2.35, 2.2, 2.95, 2.75], [hl - 1.6, 0.6, 1.4, 2.35, 2.2, 2.95, 2.75], [hl - 0.5, 0.65, 1.35, 1.75, 2.0, 2.9, 2.6], [hl, 0.95, 1.25, 1.5, 1.4, 2.4, 2.0]] });
    for (const s of [-1, 1]) pbox(g, 0.75, 0.4, 0.06, V.glass, s * 0.5, 2.02, hl - 1.03, -0.75, 0, 0, 0.01);
    pbox(g, 1.4, 1.0, 0.06, cam, 0, 1.6, -hl - 0.02, 0, 0, 0, 0.02);
    roofY = 2.35;
  } else {
    trackedBody(g, cam, { L: 7.1, W: 3.15, x: 1.28, w: 0.5, n: 6, r: 0.32, drive: 'rear', rollers: 3, skirt: 'plate', skirtY0: 0.85 });
    upper(g, cam, [[-3.55, 1.15, 1.85, 3.1, 2.75], [1.6, 1.15, 1.85, 3.1, 2.75], [3.5, 1.12, 1.25, 2.85, 2.5]]);
    pbox(g, 2.8, 0.08, 0.6, cam, 0, 1.25, 3.6, -0.6, 0, 0, 0.02);
    roofY = 1.85;
  }
  for (const s of [-1, 1]) VK.light(g, s * 1.0, 1.35, hl - 0.05, 0.08);
  VK.grille(g, 0, roofY + 0.01, -hl + 1.2, 1.4, 1.0, 5);
  VK.roll(g, 0, roofY + 0.2, -hl + 0.35, 2.2);
  VK.ant(g, -1.0, roofY, -hl + 0.8, 2.2, -0.08);
  mark(g, side, roofY + 0.02, -1.2);
  // Werferturm (dreht), Werfer auf Hubarm (Höhenrichtung)
  const t = grp(g, 0, roofY, 0.5);
  put(t, VK.gPrism([[-0.6, -0.65], [0.6, -0.65], [0.7, 0.3], [0.45, 0.7], [-0.45, 0.7], [-0.7, 0.3]], 0, 0.35, { ct: 0.05, top: 0.85 }), cam);
  pbox(t, 0.22, 0.7, 0.22, V.steel, 0, 0.65, -0.1, 0, 0, 0, 0.02);
  const barrel = grp(t, 0, 1.05, -0.05);
  for (const sx of [-0.33, 0.33]) { VK.tube(barrel, 0.13, 1.6, wheeled ? V.canvasG : cam, sx, 0, -0.45, 10); put(barrel, VK.gCyl(0.14, 0.14, 0.05, 10), V.black, sx, 0, 1.17, Math.PI / 2, 0, 0); }
  VK.sight(barrel, 0, -0.18, -0.1, 0.36, 0.32, 0.45, V.steel);
  if (!wheeled) { pbox(barrel, 0.5, 0.35, 0.4, V.radar, 0, 0.32, 0.1, 0, 0, 0, 0.04); }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0.33, 0, 1.2); barrel.add(muzzle);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 3.1 });
}

// ================================================================= GEPARD 1A2
export function gepard(side) {
  const g = new THREE.Group(), V = VK.mats(), cam = VK.paint('flecktarn');
  const L = 7.0, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.25, x: 1.3, w: 0.55, n: 7, r: 0.33, drive: 'rear', rollers: 0, skirt: 'plate', skirtY0: 0.8, hullProf: [[-hl, 0.7, 1.6], [-hl + 0.3, 0.45, 1.72], [hl - 1.3, 0.45, 1.72], [hl - 0.35, 0.55, 1.4], [hl, 0.95, 1.2]] });
  VK.grille(g, 0, 1.73, -2.5, 1.9, 1.3, 6);
  VK.hatch(g, 0.6, 1.72, 2.1, 0.28, cam);
  for (const s of [-1, 1]) VK.light(g, s * 1.3, 1.55, hl - 0.4, 0.1);
  VK.towHook(g, 1.0, -hl, 1.6);
  mark(g, side, 1.75, -1.6);
  const t = grp(g, 0, 1.72, -0.2);
  turretPrism(t, cam, [[-1.15, -1.5], [1.15, -1.5], [1.25, -0.6], [1.25, 0.8], [0.95, 1.4], [-0.95, 1.4], [-1.25, 0.8], [-1.25, -0.6]], 0, 1.25, { ct: 0.08, top: 0.93 });
  // Suchradar hinten (dreht: radar), Folgeradar vorn (radar2)
  pcyl(t, 0.09, 0.12, 0.6, V.steel, 0, 1.55, -1.1, 0, 0, 0, 6);
  const radar = grp(t, 0, 1.9, -1.1);
  put(radar, VK.gRev([[0.85, -0.04], [0.85, 0.04], [0.15, 0.2], [0, 0.22]], { axis: 'z', segs: VK.sg(16, 12, 10, 8) }), V.radar, 0, 0.1, 0, -0.25, 0, 0);
  const radar2 = grp(t, 0, 0.95, 1.45);
  put(radar2, VK.gRev([[0.55, -0.04], [0.55, 0.04], [0.1, 0.16], [0, 0.18]], { axis: 'z', segs: VK.sg(14, 12, 10, 8) }), V.radar, 0, 0, 0.08);
  VK.hatch(t, -0.45, 1.25, -0.2, 0.3, cam); VK.hatch(t, 0.45, 1.25, -0.2, 0.3, cam);
  for (const s of [-1, 1]) { VK.periscope(t, s * 0.45, 1.25, 0.35, 0, 1); VK.smoke(t, s * 1.27, 0.95, 0.85, 4, s * 1.4, 0.5); }
  // Kanonen außen an den Turmseiten (Höhenrichtung: barrel)
  const barrel = grp(t, 0, 0.75, 0.3);
  for (const s of [-1, 1]) {
    pbox(barrel, 0.45, 0.62, 1.55, cam, s * 1.5, 0, 0.2, 0, 0, 0, 0.06);
    VK.tube(barrel, 0.045, 2.85, V.gun, s * 1.5, 0.05, 0.95, 6);
    VK.tube(barrel, 0.08, 0.7, V.gun, s * 1.5, 0.05, 0.95, 8);
    if (VK.det(2)) VK.tube(barrel, 0.06, 0.25, V.gun, s * 1.5, 0.05, 3.55, 8);
  }
  const muzzle = new THREE.Object3D(); muzzle.position.set(1.5, 0.05, 3.85); barrel.add(muzzle);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 3.5, radar, radar2 });
}

// ================================================================= 2S19 MSTA-S
export function msta(side) {
  const g = new THREE.Group(), V = VK.mats(), cam = camo(side);
  const L = 7.1, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.35, x: 1.33, w: 0.58, n: 6, r: 0.36, drive: 'rear', rollers: 5, spoked: true, skirt: 'rubber', skirtY0: 0.8, hullProf: [[-hl, 0.7, 1.6], [-hl + 0.25, 0.45, 1.68], [hl - 1.0, 0.45, 1.68], [hl - 0.3, 0.55, 1.3], [hl, 0.95, 1.15]] });
  VK.hatch(g, 0, 1.6, 2.5, 0.28, cam);
  pbox(g, 2.6, 0.12, 0.25, V.steel, 0, 1.05, hl + 0.05, 0, 0, 0, 0.02);
  for (const s of [-1, 1]) VK.light(g, s * 1.2, 1.55, hl - 0.6, 0.09);
  VK.grille(g, 0, 1.69, -2.9, 1.8, 0.9, 6);
  mark(g, side, 1.72, -3.0);
  const t = grp(g, 0, 1.68, -0.6);
  turretPrism(t, cam, [[-1.45, -2.3], [1.45, -2.3], [1.55, 0.6], [1.15, 1.6], [-1.15, 1.6], [-1.55, 0.6]], 0, 1.35, { ct: 0.08, top: 0.92 });
  VK.cupola(t, -0.7, 1.35, -0.4, 0.38, cam, 5); VK.mg(t, -0.7, 1.75, -0.2, 1.1, true, false, cam);
  VK.hatch(t, 0.7, 1.35, -0.6, 0.32, cam);
  for (const s of [-1, 1]) { VK.smoke(t, s * 1.4, 1.0, 1.0, 3, s * 1.2, 0.5); VK.stow(t, s * 1.6, 0.35, -0.9, 0.3, 0.5, 1.4, cam); }
  pbox(t, 0.6, 0.4, 0.4, V.steel, 0.9, 1.55, 0.6, 0, 0, 0, 0.03);
  VK.ant(t, -1.2, 1.35, -1.9, 2.4, -0.05);
  const gn = VK.gun(t, { y: 0.75, z: 1.55, len: 7.4, r: 0.1, r0: 0.16, mat: cam, evac: [4.9, 0.9, 0.09], brake: 'baffle', mantlet: { w: 1.0, h: 0.9, d: 0.6, mat: cam } });
  return VK.finish({ root: g, turret: t, barrel: gn.barrel, muzzle: gn.muzzle, height: 3.3 });
}

// ================================================================= Lkw-basierte Systeme
const truckFor = (side, o = {}) => truck(o.paint || camo(side), { cab: side === 'RU' ? 'over' : 'bonnet', ...o });
export function cargoTruck(side, o = {}) {
  const tk = truck(o.paint || camo(side), { L: 7.6, cab: o.cab || (side === 'UA' ? 'bonnet' : 'over'), r: 0.56, ...o });
  cargoBody(tk.g, o.paint || camo(side), tk.deckY, tk.zr + 0.1, tk.zc - 0.15, tk.W, { tarp: o.tarp });
  const muzzle = new THREE.Object3D(); tk.g.add(muzzle);
  if (side === 'UA') MODEL_KIT.iff(tk.g, side, tk.deckY + 2.2, -1.2, 1.4); else if (side === 'RU') mark(tk.g, side, tk.deckY + 2.18, -1.2);
  return VK.finish({ root: tk.g, muzzle, height: 3.4 });
}
export function himars(side) {
  const V = VK.mats(), cam = VK.paint(side === 'UA' ? 'usGreen' : 'ru');
  const tk = truck(cam, { L: 7.0, cab: 'over', r: 0.6, cabL: 1.75, cabH: 1.75, slope: 0.15, nAx: 3, axles: [2.25, -1.05, -2.45], visor: true });
  const g = tk.g;
  pbox(g, 2.3, 0.2, 4.2, cam, 0, tk.deckY + 0.1, -1.1, 0, 0, 0, 0.03);
  const t = grp(g, 0, tk.deckY + 0.2, -1.5);
  pcyl(t, 0.7, 0.75, 0.2, V.steel, 0, 0.1, 0, 0, 0, 0, 12);
  const barrel = grp(t, 0, 0.35, -1.6);
  pbox(barrel, 2.25, 1.1, 4.4, cam, 0, 0.55, 2.05, 0, 0, 0, 0.07);
  if (VK.det(2)) for (let i = 0; i < 4; i++) pbox(barrel, 2.3, 0.05, 0.05, cam, 0, 1.12, 0.3 + i * 1.1, 0, 0, 0, 0.005);
  for (let i = 0; i < 6; i++) { const x = -0.7 + (i % 3) * 0.7, y = 0.3 + Math.floor(i / 3) * 0.5; put(barrel, VK.gCyl(0.2, 0.2, 0.04, 10), V.black, x, y, 4.26, Math.PI / 2, 0, 0); }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.55, 4.3); barrel.add(muzzle);
  mark(g, side, tk.deckY + 1.8, 2.6);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 3.5 });
}
// Startgeräte/Radar auf Lkw: kind 'patriot' | 'irist' | 's400'
export function launcherTruck(side, kind) {
  const V = VK.mats(), cam = camo(side);
  const s400 = kind === 's400';
  const tk = truck(cam, s400 ? { L: 10.5, cab: 'bonnet', r: 0.68, tw: 0.5, W: 2.9, axles: [4.0, 2.4, -2.3, -3.8], noseL: 2.3, noseW: 1.2, cabL: 1.3, cabW: 2.9, noseH: 1.1 } : kind === 'patriot' ? { L: 9.6, cab: 'bonnet', r: 0.6, W: 2.55, axles: [3.4, 2.0, -2.6, -3.9], noseL: 1.7 } : { L: 9.0, cab: 'over', r: 0.6, W: 2.55, axles: [3.3, 1.9, -2.3, -3.6] });
  const g = tk.g;
  if (s400 && VK.det(1)) for (const s of [-1, 1]) { VK.cab(grp(g, s * 1.0, 0, 0), { W: 0.75, H: 1.3, L: 1.6, z: 4.95, y: tk.deckY + 0.05, mat: cam, slope: 0.25, win: { side: 1 }, mirrors: false }); }
  pbox(g, 2.4, 0.25, tk.zc - tk.zr - 0.3, cam, 0, tk.deckY + 0.1, (tk.zc + tk.zr) / 2, 0, 0, 0, 0.03);
  for (const s of [-1, 1]) pbox(g, 0.25, 0.9, 0.3, V.steel, s * 1.25, tk.deckY - 0.35, tk.zr + 0.5, 0, 0, 0, 0.02); // Abstützungen
  const t = grp(g, 0, tk.deckY + 0.25, tk.zr + 1.6);
  pbox(t, 2.0, 0.25, 1.6, V.steel, 0, 0.1, 0, 0, 0, 0, 0.03);
  const barrel = grp(t, 0, 0.3, -0.6);
  const muzzle = new THREE.Object3D();
  if (kind === 'patriot') {
    for (let i = 0; i < 4; i++) { const x = -0.56 + (i % 2) * 1.12, y = 0.5 + Math.floor(i / 2) * 1.0; pbox(barrel, 1.05, 0.95, 5.4, cam, x, y, 2.6, 0, 0, 0, 0.05); put(barrel, VK.gBox(0.85, 0.78, 0.02, 0), V.white, x, y, 5.31); if (VK.det(2)) for (const zz of [0.6, 4.6]) pbox(barrel, 1.08, 0.98, 0.08, V.steel, x, y, zz, 0, 0, 0, 0.01); }
    muzzle.position.set(0, 1.0, 5.4); barrel.rotation.x = -0.65;
  } else if (kind === 'irist') {
    for (let i = 0; i < 8; i++) { const x = -0.72 + (i % 4) * 0.48, y = 0.3 + Math.floor(i / 4) * 0.48; VK.tube(barrel, 0.22, 4.0, cam, x, y, 0, 10); put(barrel, VK.gCyl(0.19, 0.19, 0.03, 10), V.black, x, y, 4.0, Math.PI / 2, 0, 0); }
    pbox(barrel, 2.2, 0.12, 0.5, V.steel, 0, 0.8, 0.5, 0, 0, 0, 0.02); pbox(barrel, 2.2, 0.12, 0.5, V.steel, 0, 0.8, 3.2, 0, 0, 0, 0.02);
    muzzle.position.set(0, 0.5, 4.0); barrel.rotation.x = -1.2;
  } else {
    for (let i = 0; i < 4; i++) { const x = -0.95 + i * 0.63; VK.tube(barrel, 0.31, 7.0, cam, x, 0.5, 0, 12); put(barrel, VK.gCyl(0.27, 0.27, 0.04, 12), V.white, x, 0.5, 7.0, Math.PI / 2, 0, 0); if (VK.det(2)) for (const zz of [0.3, 6.6]) put(barrel, VK.gCyl(0.33, 0.33, 0.18, 12), V.steel, x, 0.5, zz, Math.PI / 2, 0, 0); }
    pbox(barrel, 2.8, 0.15, 0.5, V.steel, 0, 0.0, 0.8, 0, 0, 0, 0.02);
    muzzle.position.set(0, 0.5, 7); barrel.rotation.x = -1.45;
  }
  barrel.add(muzzle);
  if (side === 'UA') MODEL_KIT.iff(g, side, tk.deckY + 1.75, tk.zc + 0.8, 1.4); else mark(g, side, tk.deckY + 1.75, tk.zc + 0.8);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 3.5 });
}
export function radarTruck(side) {
  const V = VK.mats(), cam = camo(side);
  const tk = truck(cam, { L: 8.6, cab: side === 'RU' ? 'over' : 'bonnet', r: 0.58, axles: [3.0, -2.2, -3.4] });
  const g = tk.g;
  pbox(g, 2.4, 0.2, tk.zc - tk.zr - 0.2, cam, 0, tk.deckY + 0.1, (tk.zc + tk.zr) / 2, 0, 0, 0, 0.03);
  const t = grp(g, 0, tk.deckY + 0.2, -1.6);
  pbox(t, 2.4, 1.3, 2.6, cam, 0, 0.65, 0, 0, 0, 0, 0.06);
  if (VK.det(2)) { VK.grille(t, 0.7, 1.31, -0.8, 0.6, 0.5, 4); pbox(t, 0.05, 0.9, 0.7, cam, 1.22, 0.6, 0.4, 0, 0, 0, 0.01); }
  for (const s of [-1, 1]) pbox(t, 0.12, 2.1, 0.12, V.steel, s * 0.75, 1.9, 0.55, -0.35, 0, 0, 0.01);
  const panel = grp(t, 0, 2.7, 0.55); panel.rotation.x = -0.35;
  pbox(panel, 3.8, 3.4, 0.3, V.radar, 0, 0, 0, 0, 0, 0, 0.06);
  if (VK.det(1)) pbox(panel, 3.5, 3.1, 0.03, V.black, 0, 0, 0.16, 0, 0, 0, 0);
  VK.ant(g, -1.1, tk.deckY + 1.6, tk.zc - 0.2, 2.6, 0.05);
  if (side === 'UA') MODEL_KIT.iff(g, side, tk.deckY + 1.75, tk.zc + 0.8, 1.4); else mark(g, side, tk.deckY + 1.75, tk.zc + 0.8);
  return VK.finish({ root: g, turret: t, barrel: null, muzzle: panel, height: 5, radar: t });
}
export function pantsir(side = 'RU') {
  const V = VK.mats(), cam = camo(side);
  const tk = truck(cam, { L: 9.4, cab: 'over', r: 0.62, W: 2.6, axles: [3.4, 2.0, -2.1, -3.5], cabH: 1.8, cabL: 2.0 });
  const g = tk.g;
  pbox(g, 2.5, 0.9, 3.0, cam, 0, tk.deckY + 0.45, tk.zc - 1.6, 0, 0, 0, 0.05); // Aggregatraum
  const t = grp(g, 0, tk.deckY + 0.9, -2.0);
  turretPrism(t, cam, [[-1.0, -1.1], [1.0, -1.1], [1.1, 0.4], [0.8, 1.1], [-0.8, 1.1], [-1.1, 0.4]], 0, 1.3, { ct: 0.08, top: 0.88 });
  pcyl(t, 0.18, 0.2, 0.9, V.steel, 0, 1.75, -0.2, 0, 0, 0, 8);
  const radar = grp(t, 0, 2.25, -0.2);
  pbox(radar, 1.9, 0.95, 0.28, V.radar, 0, 0, 0, -0.15, 0, 0, 0.05);
  pbox(t, 0.9, 0.7, 0.4, V.radar, 0, 0.8, 1.15, 0, 0, 0, 0.05); put(t, VK.gCyl(0.3, 0.3, 0.05, 12), V.black, 0, 0.8, 1.37, Math.PI / 2, 0, 0);
  const barrel = grp(t, 0, 0.75, 0.1);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) { const x = s * (1.3 + (i % 2) * 0.3), y = Math.floor(i / 2) * 0.32 - 0.3; VK.tube(barrel, 0.13, 3.2, cam, x, y, -0.8, 8); if (VK.det(1)) put(barrel, VK.gCyl(0.1, 0.1, 0.03, 8), V.white, x, y, 2.4, Math.PI / 2, 0, 0); }
    pbox(barrel, 0.35, 0.35, 0.9, cam, s * 0.72, -0.4, 0.3, 0, 0, 0, 0.03);
    for (const dx of [-0.08, 0.08]) VK.tube(barrel, 0.035, 2.1, V.gun, s * 0.72 + dx, -0.4, 0.7, 6);
  }
  const muzzle = new THREE.Object3D(); muzzle.position.set(1.3, 0, 2.4); barrel.add(muzzle);
  mark(g, side, tk.deckY + 2.27, -2.0);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 4, radar });
}
// Bergepanzer: Kettenfahrgestell, Kran, Räumschild, Ladefläche
export function recovery(side, o = {}) { // V6-B: o.paint (Fremdepoche, z. B. Sowjetarmee in Afghanistan)
  const g = new THREE.Group(), V = VK.mats(), cam = o.paint || (side === 'UA' ? VK.paint('flecktarn') : camo(side));
  const L = 7.0, hl = L / 2;
  trackedBody(g, cam, { L, W: 3.3, x: 1.32, w: 0.6, n: 6, r: 0.36, drive: 'rear', rollers: 3, spoked: side !== 'UA', skirt: 'plate', skirtY0: 0.8, hullProf: [[-hl, 0.7, 1.6], [-hl + 0.25, 0.45, 1.68], [hl - 1.0, 0.45, 1.68], [hl - 0.3, 0.55, 1.4], [hl, 0.95, 1.2]] });
  upper(g, cam, [[hl - 2.8, 1.66, 2.65, 2.3, 2.0], [hl - 0.9, 1.66, 2.65, 2.3, 2.0], [hl - 0.4, 1.66, 2.1, 2.3, 2.0]]);
  for (const s of [-1, 1]) VK.periscope(g, s * 0.5, 2.65, hl - 0.75, 0, 1);
  VK.hatch(g, -0.5, 2.65, hl - 1.8, 0.3, cam);
  const blade = grp(g, 0, 0.9, hl + 0.35); pbox(blade, 3.3, 0.85, 0.2, cam, 0, 0.1, 0, -0.3, 0, 0, 0.04);
  for (const s of [-1, 1]) pbox(blade, 0.15, 0.15, 0.8, V.steel, s * 1.1, 0.3, -0.45, 0.4, 0, 0, 0.01);
  pbox(g, 2.8, 0.12, 2.8, V.steel, 0, 1.75, -1.9, 0, 0, 0, 0.02);
  VK.stow(g, 0.8, 1.81, -2.3, 0.9, 0.7, 0.9, cam); VK.stow(g, -0.8, 1.81, -2.5, 0.9, 0.55, 0.9, V.canvasG);
  if (VK.det(2)) pcyl(g, 0.3, 0.3, 0.35, V.steel, 0, 1.95, -1.0, 0, 0, Math.PI / 2, 10);
  const crane = grp(g, 1.0, 1.72, 0.0);
  pcyl(crane, 0.35, 0.4, 0.5, V.steel, 0, 0.25, 0, 0, 0, 0, 10);
  const boom = grp(crane, 0, 0.5, 0); boom.rotation.x = -0.45;
  pbox(boom, 0.32, 0.36, 3.6, cam, 0, 0, -1.6, 0, 0, 0, 0.04);
  pcyl(g, 0.02, 0.02, 1.4, V.black, 1.0, 2.55, -3.05, 0, 0, 0, 3);
  pbox(g, 0.3, 0.2, 0.3, V.steel, 1.0, 1.8, -3.05, 0, 0, 0, 0.02);
  pbox(g, 0.14, 0.14, 0.14, MODEL_KIT.M.redLight, -0.9, 2.72, hl - 1.6, 0, 0, 0, 0);
  VK.ant(g, -0.9, 2.65, hl - 2.4, 2.0, -0.08);
  VK.towHook(g, 0.95, -hl, 1.7);
  if (side === 'UA') MODEL_KIT.iff(g, side, 2.68, hl - 1.8, 1.4); else mark(g, side, 2.68, hl - 1.8);
  const muzzle = new THREE.Object3D(); g.add(muzzle);
  return VK.finish({ root: g, muzzle, height: 3.4 });
}
// Pickup (Hilux-Klasse) mit MG auf Sockel
export function pickup(side, o = {}) {
  const V = VK.mats(), cam = o.paint || camo(side), g = new THREE.Group();
  const L = 5.3, W = 1.86, hl = L / 2, r = 0.4;
  for (const z of [1.55, -1.5]) for (const s of [-1, 1]) VK.wheel(g, s * 0.8, r, z, r, 0.3, { style: 'car', rim: V.steel });
  // Karosserie: Unterbau mit Radläufen, Motorhaube, Kabine, Ladefläche
  put(g, gShell([{ z: -hl, p: SEC.box(W, 0.55, 1.15, 0.06, 0.04) }, { z: hl - 0.25, p: SEC.box(W, 0.55, 1.15, 0.08, 0.04) }, { z: hl, p: SEC.box(W - 0.15, 0.6, 1.0, 0.08, 0.06) }]), cam);
  put(g, gShell([{ z: 0.95, p: SEC.box(W - 0.04, 1.1, 1.28, 0.1, 0.01) }, { z: hl - 0.08, p: SEC.box(W - 0.08, 1.1, 1.2, 0.1, 0.01) }]), cam); // Haube
  const c = VK.cab(g, { W: W - 0.04, H: 0.82, L: 1.95, z: 0.95, y: 1.12, mat: cam, slope: 0.6, ct: 0.12, belt: 0.15, win: { side: 2, rear: true }, mirrors: true });
  for (const s of [-1, 1]) for (const z of [1.55, -1.5]) VK.fender(g, s, W / 2 - 0.12, z, r + 0.02, 0.3, cam, r);
  for (const s of [-1, 1]) VK.light(g, s * 0.68, 0.95, hl + 0.01, 0.09);
  pbox(g, W + 0.06, 0.18, 0.14, V.steel, 0, 0.62, hl + 0.06, 0, 0, 0, 0.03);
  if (VK.det(1)) pbox(g, 1.0, 0.18, 0.02, V.black, 0, 0.92, hl + 0.005, 0, 0, 0, 0);
  pbox(g, W - 0.2, 0.04, 1.6, V.black, 0, 1.16, -1.55, 0, 0, 0, 0.005); // Ladefläche
  VK.tailLights(g, W, 1.0, -hl - 0.01);
  if (o.cargo !== false) { VK.jerrycan(g, 0.6, 1.17, -2.2, 0.3); VK.stow(g, -0.5, 1.17, -2.1, 0.5, 0.3, 0.5, V.canvasS); }
  VK.ant(g, -0.8, 1.15, -0.85, 2.0, -0.05);
  const muzzle0 = new THREE.Object3D();
  if (o.noGun) { g.add(muzzle0); return VK.finish({ root: g, muzzle: muzzle0, height: 2.4 }); }
  const t = grp(g, 0, 1.17, -1.45);
  pcyl(t, 0.06, 0.08, 1.0, V.steel, 0, 0.5, 0, 0, 0, 0, 6);
  if (o.shield !== false) pbox(t, 0.85, 0.6, 0.05, cam, 0, 1.25, 0.4, 0, 0, 0, 0.01);
  const barrel = grp(t, 0, 1.0, 0);
  pbox(barrel, 0.2, 0.24, 0.85, V.gun, 0, 0, 0.15, 0, 0, 0, 0.02);
  VK.tube(barrel, 0.035, 1.25, V.gun, 0, 0.02, 0.55, 6); if (VK.det(2)) VK.tube(barrel, 0.06, 0.15, V.gun, 0, 0.02, 1.7, 6);
  if (VK.det(2)) pbox(barrel, 0.16, 0.2, 0.25, V.can, 0.2, -0.05, 0.1, 0, 0, 0, 0.01);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 1.9); barrel.add(muzzle);
  if (side === 'UA') MODEL_KIT.iff(g, side, 1.96, 0.0, 1.0); else if (side === 'RU') mark(g, side, 1.96, 0.0, 0.5);
  return VK.finish({ root: g, turret: t, barrel, muzzle, height: 2.5 });
}

// ================================================================= Ka-52 „Alligator“
export function ka52(side) {
  const V = VK.mats(), cam = VK.paint(side === 'UA' ? 'ua' : 'grey'), g = VK.airGroup();
  const E = (rx, ry, cy, n) => SEC.ell(rx, ry, cy, n);
  const n = VK.sg(14, 12, 10, 8);
  put(g, gShell([{ z: -2.4, p: E(0.45, 0.5, 0.1, n) }, { z: -1.2, p: E(0.85, 0.85, -0.05, n) }, { z: 0.6, p: E(0.95, 0.95, -0.1, n) }, { z: 2.0, p: E(0.85, 0.8, -0.3, n) }, { z: 3.0, p: E(0.55, 0.55, -0.45, n) }, { z: 3.6, p: E(0.2, 0.25, -0.5, n) }], { smooth: true }), cam);
  put(g, gShell([{ z: -7.3, p: E(0.13, 0.16, 0.45, 8) }, { z: -2.3, p: E(0.42, 0.45, 0.15, 8) }], { smooth: true }), cam); // Heckausleger
  pbox(g, 3.0, 0.08, 0.7, cam, 0, 0.45, -6.6, 0, 0, 0, 0.02);
  for (const s of [-1, 1]) pbox(g, 0.06, 1.1, 0.8, cam, s * 1.5, 0.75, -6.6, 0, 0, 0, 0.02);
  pbox(g, 0.08, 1.2, 0.9, cam, 0, 1.0, -7.1, -0.25, 0, 0, 0.02);
  // Kanzel (nebeneinander), Triebwerke, Stummelflügel mit Behältern
  put(g, gShell([{ z: 0.9, p: SEC.rrect(1.5, 0.9, 0.75, n, 3).filter((q) => q[1] >= 0.75).concat([[-0.75, 0.75]]) }, { z: 2.6, p: SEC.rrect(1.1, 0.5, 0.35, n, 3).filter((q) => q[1] >= 0.35).concat([[-0.55, 0.35]]) }].map((st) => ({ z: st.z, p: st.p.sort((a, b) => Math.atan2(a[1] - 0.3, a[0]) - Math.atan2(b[1] - 0.3, b[0])) }))), V.glass);
  for (const s of [-1, 1]) { put(g, gShell([{ z: -1.9, p: E(0.32, 0.32, 0, 10) }, { z: 0.5, p: E(0.36, 0.36, 0, 10) }], { smooth: true }), cam, s * 0.85, 0.95, 0); put(g, VK.gCyl(0.25, 0.25, 0.04, 10), V.black, s * 0.85, 0.95, 0.52, Math.PI / 2, 0, 0); }
  pbox(g, 4.6, 0.1, 0.85, cam, 0, -0.2, 0.2, 0, 0, 0, 0.03);
  for (const s of [-1, 1]) for (const dx of [1.3, 2.1]) { VK.tube(g, 0.2, 1.7, V.steel, s * dx, -0.55, -0.6, 8); put(g, VK.gCyl(0.2, 0.05, 0.25, 8), V.steel, s * dx, -0.55, 1.22, Math.PI / 2, 0, 0); }
  for (const s of [-1, 1]) { pcyl(g, 0.05, 0.05, 0.8, V.steel, s * 0.85, -1.15, 1.6, 0, 0, 0, 5); pcyl(g, 0.05, 0.05, 0.8, V.steel, s * 0.9, -1.15, -0.8, 0, 0, 0, 5); put(g, VK.gCyl(0.2, 0.2, 0.14, 10), V.tire, s * 0.9, -1.5, -0.8, 0, 0, Math.PI / 2); put(g, VK.gCyl(0.17, 0.17, 0.12, 10), V.tire, s * 0.85, -1.5, 1.6, 0, 0, Math.PI / 2); }
  put(g, gRev([[0.28, -0.1], [0.28, 0.1], [0, 0.32]], { axis: 'y', segs: 10 }), V.glass, 0, -0.75, 3.15); // Sensorkugel
  pcyl(g, 0.12, 0.14, 2.4, V.steel, 0, 1.6, 0.3, 0, 0, 0, 8);
  const r1 = VK.rotor(g, 0, 1.4, 0.3, 7, 3), r2 = VK.rotor(g, 0, 2.5, 0.3, 7, 3);
  if (side === 'UA') MODEL_KIT.iff(g, side, 0.98, -1.0, 0.8);
  const turret = grp(g, 0.6, -0.6, 1.8);
  const barrel = grp(turret, 0, 0, 0);
  pbox(barrel, 0.3, 0.3, 0.7, V.steel, 0, 0, 0.1, 0, 0, 0, 0.02); VK.tube(barrel, 0.05, 1.6, V.gun, 0, 0, 0.3, 6);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 1.95); barrel.add(muzzle);
  return VK.finish({ root: g, turret, barrel, muzzle, height: 2, rotors: [r1, r2] });
}

registerModel('leopard', (side) => leopard2(side));
registerModel('bradley', (side) => bradley(side));
registerModel('bmp', (side) => bmp(side, 'bmp2'));
registerModel('btr', (side) => btr(side, 'btr82'));
registerModel('tankdestroyer', (side) => tankDestroyer(side));
registerModel('gepard', (side) => gepard(side));
registerModel('spg', (side) => msta(side));
registerModel('truck', (side) => cargoTruck(side));
registerModel('himars', (side) => himars(side));
registerModel('patriot', (side) => launcherTruck(side, 'patriot'));
registerModel('irist', (side) => launcherTruck(side, 'irist'));
registerModel('s400', (side) => launcherTruck(side, 's400'));
registerModel('radartruck', (side) => radarTruck(side));
registerModel('pantsir', (side) => pantsir(side));
registerModel('recovery', (side) => recovery(side));
registerModel('pickup', (side) => pickup(side));
registerModel('heli', (side) => ka52(side));
registerModel('t72', (side) => t72(side, 't72'));
registerModel('t90', (side) => t72(side, 't90'));

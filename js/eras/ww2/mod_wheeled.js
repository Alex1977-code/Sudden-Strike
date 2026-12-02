// WK2: Rad-/Halbkettenfahrzeuge, Lkw, Panzerspähwagen – V4-VEH-B: realistische Formen.
// Schnittstelle unverändert: { root, turret?, barrel?, muzzle, height } (+ lod).
import { THREE, add, box, cyl, X, insignia, numerals } from './kit.js';
import {
  vm, VX, plate, cast, lathe, cbox, gun, runGear, roadWheel, fender, hatchRound, periscope, mg, jerrycan, cable, tools,
  roll, headlamp, exhaust, antennaW, lodFrom, ringMark, arc, tiltGeo, spareTrack, cupola, finishV,
} from './vkit.js';

const PI = Math.PI;
const mirror = (fn) => { for (const s of [-1, 1]) fn(s); };
function start(fac, ctx) { return { F: vm(fac, ctx.season, { quality: ctx.quality }), V: VX(), g: new THREE.Group() }; }
function grp(parent, x, y, z) { const t = new THREE.Group(); t.position.set(x, y, z); parent.add(t); return t; }
function done(r, F, ctx) { return finishV(r, F, ctx); }
function usMark(p, r, face, x, y, z, ring = true) { insignia('US', p, r, face, x, y, z); if (ring) ringMark(p, X().white, r * 1.12, face, x, y, z); }
// Lenkrad + Sitz (offene Fahrzeuge)
function seat(p, F, V, x, y, z) { cbox(p, 0.42, 0.1, 0.42, V.leather, x, y, z, 0, 0, 0, 0.03); cbox(p, 0.42, 0.42, 0.08, V.leather, x, y + 0.22, z - 0.2, -0.15, 0, 0, 0.03); }
function wheelPair(g, F, r, w, x, y, z, style = 'tire', dual = false) {
  mirror((s) => {
    roadWheel(g, F, r, w, s * x, y, z, s, style, 12);
    if (dual) roadWheel(g, F, r, w, s * (x - w - 0.02), y, z, s, style, 10);
  });
}
// Kühlergrill: Rahmen + senkrechte Stäbe
function grille(p, F, V, w, h, x, y, z, bars = 9, mat) {
  cbox(p, w, h, 0.06, mat || F.body, x, y, z, 0, 0, 0, 0.02);
  for (let i = 0; i < bars; i++) box(p, 0.03, h * 0.85, 0.04, V.iron, x - w * 0.42 + (i * w * 0.84) / (bars - 1), y, z + 0.035);
}
// Fenster mit Tiefe: dunkle Scheibe leicht zurückversetzt + Rahmen
function windowPane(p, F, V, w, h, x, y, z, ry = 0, rx = 0) {
  const gW = grp(p, x, y, z); gW.rotation.set(rx, ry, 0);
  box(gW, w, h, 0.02, V.glass, 0, 0, -0.01);
  box(gW, w + 0.06, 0.05, 0.05, F.body, 0, h / 2, 0); box(gW, w + 0.06, 0.05, 0.05, F.body, 0, -h / 2, 0);
  box(gW, 0.05, h, 0.05, F.body, -w / 2, 0, 0); box(gW, 0.05, h, 0.05, F.body, w / 2, 0, 0);
}

// =====================================================================================================
// Halbketten
// =====================================================================================================
function m3(side, type, ctx) {
  const { F, V, g } = start('US', ctx);
  // Laufwerk hinten: 4 Rollen (2 Drehgestelle), Treibrad vorn, Leitrad hinten
  mirror((s) => runGear(g, F, s, { x: 0.86, w: 0.3, t: 0.05, pitch: 0.12, wheels: [[-0.95, 0.22], [-1.45, 0.22], [-1.95, 0.22], [-2.45, 0.22]], style: 'disc', seg: 10, ww: 0.12, double: true, spr: [-0.35, 0.42, 0.24], idl: [-2.95, 0.42, 0.24], ret: [[-1.7, 0.72, 0.08]],
    bogies: (gg, sg) => cbox(gg, 0.2, 0.28, 1.7, F.mud, sg * 0.72, 0.46, -1.7, 0, 0, 0, 0.03) }));
  // Vorderräder + Kotflügel
  wheelPair(g, F, 0.44, 0.24, 0.92, 0.44, 2.05);
  mirror((s) => { arc(g, F.body, 0.5, 0.36, s * 0.92, 0.44, 2.05, 0.2, PI - 0.25, 7, 0.025); cbox(g, 0.38, 0.03, 1.1, F.body, s * 0.95, 0.9, 1.05, 0, 0, 0, 0.01); });
  // Fahrgestell + Motorhaube mit Panzerjalousie
  box(g, 1.2, 0.18, 5.6, V.iron, 0, 0.62, -0.1);
  plate(g, F.body, { top: [[2.85, 1.32], [2.75, 1.42], [1.35, 1.52]], bot: [[2.85, 0.75], [1.35, 0.75]], w: [[2.85, 0.5], [1.35, 0.62]], lean: 0.12, c: 0.08 });
  cbox(g, 1.0, 0.55, 0.06, F.body, 0, 1.08, 2.87, -0.08, 0, 0, 0.02);
  for (let i = 0; i < 6; i++) box(g, 0.92, 0.035, 0.06, V.iron, 0, 0.88 + i * 0.08, 2.9, 0.5, 0, 0);
  // Unditching-Rolle (Bug)
  cyl(g, 0.17, 0.17, 1.4, F.mud, 0, 0.72, 3.12, 0, 0, PI / 2, 12);
  mirror((s) => { box(g, 0.08, 0.12, 0.4, V.iron, s * 0.62, 0.72, 2.95); headlamp(g, s * 0.66, 1.18, 2.72, 0.08); });
  // Kampfraum: senkrechte Panzerwände, offen; Panzerklappe vor der Frontscheibe
  plate(g, F.body, { top: [[1.4, 1.32], [-2.95, 1.32]], bot: [[1.4, 0.75], [-2.95, 0.75]], w: 1.02, c: 0.03 });
  mirror((s) => cbox(g, 0.05, 0.62, 4.1, F.body, s * 1.04, 1.6, -0.88, 0, 0, 0, 0.012));
  cbox(g, 2.1, 0.62, 0.05, F.body, 0, 1.6, -2.94, 0, 0, 0, 0.012);
  cbox(g, 2.08, 0.5, 0.05, F.body, 0, 1.85, 1.22, -0.2, 0, 0, 0.012); // Panzer-Windschutzklappe (hochgeklappt)
  cbox(g, 1.95, 0.05, 4.1, F.dark, 0, 1.34, -0.85, 0, 0, 0, 0.01);
  for (const z of [0.7, -0.5, -1.7]) { seat(g, F, V, -0.55, 1.42, z); seat(g, F, V, 0.55, 1.42, z); }
  // Minenhalter an den Seiten, Rolle, Kanister
  mirror((s) => { cbox(g, 0.1, 0.3, 1.3, F.body, s * 1.1, 1.38, -1.4, 0, 0, 0, 0.02); for (let i = 0; i < 3; i++) cyl(g, 0.13, 0.13, 0.08, V.iron, s * 1.17, 1.4, -0.95 - i * 0.42, 0, 0, PI / 2, 10); });
  roll(g, F, 0, 1.98, -2.8, 1.8, 0.14); jerrycan(g, 0.85, 1.55, 1.05, 0);
  // MG auf Ringlafette (Skate-Rail) über dem Fahrerraum
  const t = grp(g, 0, 2.05, 0.85);
  lathe(t, V.iron, [[0.62, -0.03], [0.64, 0.03]], 18, 'y', 0, -0.1, -0.2);
  for (const sx of [-0.55, 0.55]) box(t, 0.05, 0.45, 0.05, V.iron, sx, -0.32, -0.2);
  const b = grp(t, 0, 0.12, 0.1);
  cbox(b, 0.12, 0.16, 0.5, V.iron, 0, 0, -0.1, 0, 0, 0, 0.02);
  const end = gun(b, V.iron, { len: 1.05, r: 0.024, rb: 0.04, brake: 'ring', seg: 6 }, 0.1);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => usMark(g, 0.3, s > 0 ? '+x' : '-x', s * 1.07, 1.55, 0.6));
  usMark(g, 0.36, 'top', 0, 1.54, 2.1);
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.3 }, F, ctx);
}
function sdkfz251(side, type, ctx) {
  const { F, V, g } = start('DE', ctx);
  // Schachtellaufwerk Halbkette (6 Stationen)
  const wheels = []; for (let i = 0; i < 6; i++) wheels.push([0.5 - i * 0.48, 0.3]);
  mirror((s) => runGear(g, F, s, { x: 0.78, w: 0.28, t: 0.05, pitch: 0.12, wheels, style: 'dish', seg: 12, ww: 0.13, interleave: true, spr: [1.05, 0.48, 0.26], idl: [-2.72, 0.42, 0.25] }));
  wheelPair(g, F, 0.42, 0.2, 0.86, 0.42, 2.25);
  mirror((s) => { arc(g, F.body, 0.48, 0.34, s * 0.86, 0.42, 2.25, 0.3, PI - 0.1, 7, 0.025); cbox(g, 0.32, 0.03, 0.9, F.body, s * 0.88, 0.9, 1.45, 0, 0, 0, 0.01); });
  // Panzerkörper aus Schrägplatten (unten/oben eingezogen), spitze Motorhaube
  plate(g, F.body, {
    top: [[2.95, 1.12], [1.7, 1.55], [1.05, 1.78], [-2.85, 1.78]], bot: [[2.95, 0.72], [-2.85, 0.68]],
    w: [[2.95, 0.42], [1.4, 0.68], [0.95, 0.8], [-2.85, 0.8]], mid: [0.45, 0.14], wt: [[2.95, 0.22], [1.4, 0.48], [0.95, 0.72], [-2.85, 0.72]], c: 0.02,
  });
  cbox(g, 1.42, 0.05, 3.7, F.dark, 0, 1.8, -1.0, 0, 0, 0, 0.01);
  // Kampfraum-Oberwände (geneigt) + Heck mit Doppeltür
  mirror((s) => cbox(g, 0.035, 0.36, 3.85, F.body, s * 0.84, 1.96, -0.95, 0, 0, s * -0.22, 0.01));
  cbox(g, 1.55, 0.42, 0.04, F.body, 0, 1.95, -2.86, 0.1, 0, 0, 0.01);
  cbox(g, 1.6, 0.36, 0.04, F.body, 0, 1.95, 0.98, -0.35, 0, 0, 0.01);
  // Staukästen zwischen Vorderrad und Kette
  mirror((s) => { plate(g, F.body, { top: [[0.55, 1.05], [-0.15, 1.15]], bot: [[0.55, 0.85], [-0.15, 0.85]], w: 0.16, lean: 0.25, c: 0.02 }, s * 0.98, 0, 0.2); cable(g, s * 1.0, 1.3, -1.0, 1.6); });
  mirror((s) => headlamp(g, s * 0.52, 1.35, 2.25, 0.08));
  for (const z of [0.4, -0.6, -1.6]) { seat(g, F, V, -0.45, 1.85, z); seat(g, F, V, 0.45, 1.85, z); }
  antennaW(g, 0.7, 1.78, 0.2, 1.8);
  // MG 42 mit Schild vorn
  const t = grp(g, 0, 2.12, 0.78);
  cbox(t, 0.62, 0.46, 0.03, F.body, 0, 0.12, 0.25, -0.12, 0, 0, 0.01);
  const b = grp(t, 0, 0.12, 0.25);
  cbox(b, 0.07, 0.1, 0.5, V.iron, 0, 0, -0.1, 0, 0, 0, 0.015);
  const end = gun(b, V.iron, { len: 0.75, r: 0.024, rb: 0.035, brake: 'ring', seg: 6 }, 0.1);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => insignia('DE', g, 0.26, s > 0 ? '+x' : '-x', s * 0.95, 1.45, -1.6));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.2 }, F, ctx);
}

// =====================================================================================================
// Universal Carrier
// =====================================================================================================
function carrier(side, type, ctx) {
  const { F, V, g } = start('UK', ctx);
  mirror((s) => runGear(g, F, s, { x: 0.82, w: 0.27, t: 0.05, pitch: 0.12, wheels: [[0.95, 0.3], [0.15, 0.3], [-0.6, 0.3]], style: 'dish', seg: 12, ww: 0.12, double: true, spr: [-1.55, 0.42, 0.26], idl: [1.62, 0.42, 0.27],
    bogies: (gg, sg) => { cbox(gg, 0.14, 0.18, 1.0, V.iron, sg * 0.66, 0.38, 0.55, 0, 0, 0, 0.02); cyl(gg, 0.08, 0.08, 0.4, V.iron, sg * 0.72, 0.5, 0.55, PI / 2, 0, 0, 6); } }));
  // flacher Rumpf mit schräger Front, offen
  plate(g, F.body, { top: [[1.85, 0.95], [1.55, 1.3], [-1.85, 1.3]], bot: [[1.85, 0.55], [1.6, 0.4], [-1.65, 0.4], [-1.85, 0.6]], w: 0.68, c: 0.02 });
  mirror((s) => { plate(g, F.body, { top: [[1.6, 1.02], [-1.75, 1.02]], bot: [[1.6, 0.82], [-1.75, 0.82]], w: 0.18, c: 0.01 }, s * 0.82, 0, 0); });
  // Frontpanzer mit Fahrer-/MG-Klappen, Kampfraum vorne, Motorgehäuse Mitte
  cbox(g, 1.95, 0.45, 0.04, F.body, 0, 1.52, 1.05, -0.32, 0, 0, 0.01);
  cbox(g, 1.3, 0.05, 1.0, F.dark, 0, 1.31, 0.45, 0, 0, 0, 0.01);
  cbox(g, 0.62, 0.32, 1.1, F.body, 0, 1.45, -0.35, 0, 0, 0, 0.04);
  mirror((s) => { cbox(g, 0.55, 0.05, 1.1, F.dark, s * 0.7, 1.31, -1.1, 0, 0, 0, 0.01); cbox(g, 0.05, 0.25, 1.2, F.body, s * 1.0, 1.42, -1.0, 0, 0, 0, 0.01); });
  seat(g, F, V, -0.45, 1.36, 0.35);
  mirror((s) => headlamp(g, s * 0.6, 1.3, 1.75, 0.07));
  roll(g, F, 0, 1.55, -1.75, 1.6, 0.12); jerrycan(g, -0.75, 1.55, -1.5);
  const t = grp(g, 0.42, 1.55, 0.9);
  const b = grp(t, 0, 0.08, 0.12);
  cbox(b, 0.07, 0.1, 0.45, V.iron, 0, 0, -0.1, 0, 0, 0, 0.015);
  cbox(b, 0.05, 0.22, 0.12, F.body, 0, 0.14, -0.02, 0.3, 0, 0, 0.01); // Bren-Magazin
  const end = gun(b, V.iron, { len: 0.75, r: 0.02, rb: 0.03, brake: 'ring', seg: 6 }, 0.1);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => insignia('UK', g, 0.24, s > 0 ? '+x' : '-x', s * 1.0, 1.12, -0.6));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 1.6 }, F, ctx);
}

// =====================================================================================================
// Jeep / Kübelwagen
// =====================================================================================================
function jeep(side, type, ctx) {
  const { F, V, g } = start('US', ctx);
  wheelPair(g, F, 0.37, 0.2, 0.68, 0.37, 1.05);
  wheelPair(g, F, 0.37, 0.2, 0.68, 0.37, -1.03);
  box(g, 0.8, 0.12, 3.1, V.iron, 0, 0.42, 0);
  // Wanne + Motorhaube (flach, leicht abfallend), flache Kotflügel
  plate(g, F.body, { top: [[1.62, 0.96], [0.62, 1.0], [0.55, 0.92], [-1.62, 0.92]], bot: [[1.62, 0.55], [-1.62, 0.5]], w: [[1.62, 0.5], [0.6, 0.56], [-1.62, 0.6]], c: 0.04 });
  mirror((s) => {
    cbox(g, 0.32, 0.03, 0.95, F.body, s * 0.7, 0.86, 1.15, 0, 0, 0, 0.01);
    cbox(g, 0.03, 0.25, 0.45, F.body, s * 0.84, 0.75, 1.62, 0, 0, 0, 0.01);
    cbox(g, 0.32, 0.03, 0.55, F.body, s * 0.7, 0.86, -1.05, 0, 0, 0, 0.01);
    headlamp(g, s * 0.38, 0.78, 1.66, 0.075);
  });
  grille(g, F, V, 0.62, 0.42, 0, 0.72, 1.63, 9);
  // Frontscheibe (Rahmen hochgeklappt), Sitze, Lenkrad
  windowPane(g, F, V, 1.1, 0.36, 0, 1.22, 0.55, 0, -0.12);
  cbox(g, 1.05, 0.05, 1.8, F.dark, 0, 0.94, -0.55, 0, 0, 0, 0.01);
  seat(g, F, V, -0.32, 0.98, 0.05); seat(g, F, V, 0.32, 0.98, 0.05); cbox(g, 0.95, 0.1, 0.45, V.leather, 0, 0.98, -0.95, 0, 0, 0, 0.03);
  lathe(g, V.black, [[0.17, -0.015], [0.17, 0.015]], 12, 'y', -0.32, 1.16, 0.38).rotation.x = 0.9;
  // Reserverad + Kanister am Heck
  roadWheel(g, F, 0.36, 0.18, 0, 0.8, -1.72, 1, 'tire', 10).rotation.y = PI / 2;
  jerrycan(g, -0.48, 0.82, -1.68, PI / 2);
  // MG auf Mittelsockel
  const t = grp(g, 0, 1.38, -0.4);
  cyl(t, 0.04, 0.05, 0.5, V.iron, 0, -0.25, 0, 0, 0, 0, 6);
  const b = grp(t, 0, 0.08, 0.05);
  cbox(b, 0.08, 0.12, 0.42, V.iron, 0, 0, -0.1, 0, 0, 0, 0.015);
  const end = gun(b, V.iron, { len: 0.62, r: 0.022, rb: 0.03, brake: 'ring', seg: 6 }, 0.1);
  const muzzle = grp(b, 0, 0, end + 0.05);
  usMark(g, 0.28, 'top', 0, 1.0, 1.12);
  mirror((s) => insignia('US', g, 0.18, s > 0 ? '+x' : '-x', s * 0.57, 0.75, -0.6));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 1.75 }, F, ctx);
}
function kubel(side, type, ctx) {
  const { F, V, g } = start('DE', ctx);
  wheelPair(g, F, 0.34, 0.17, 0.72, 0.34, 1.1);
  wheelPair(g, F, 0.34, 0.17, 0.72, 0.34, -1.3);
  // Kastenförmige „Wanne“ mit Sicken, schräge Fronthaube, abfallendes Heck (Heckmotor)
  plate(g, F.body, {
    top: [[1.85, 0.72], [1.2, 0.98], [0.65, 1.02], [0.6, 1.08], [-1.2, 1.08], [-1.85, 0.82]],
    bot: [[1.85, 0.5], [1.6, 0.36], [-1.6, 0.36], [-1.85, 0.55]], w: [[1.85, 0.62], [1.2, 0.74], [-1.85, 0.72]], mid: [0.5, 0.04], c: 0.05,
  });
  mirror((s) => {
    for (let i = 0; i < 5; i++) box(g, 0.02, 0.03, 0.55, F.body, s * 0.79, 0.62 + i * 0.08, 0.2 - (i % 2) * 0.0);
    arc(g, F.body, 0.42, 0.26, s * 0.72, 0.34, 1.1, 0.0, PI - 0.25, 6, 0.02);
    arc(g, F.body, 0.42, 0.26, s * 0.72, 0.34, -1.3, 0.25, PI, 6, 0.02);
    headlamp(g, s * 0.58, 0.95, 1.5, 0.08);
  });
  cbox(g, 1.3, 0.05, 1.7, F.dark, 0, 1.1, -0.25, 0, 0, 0, 0.01);
  windowPane(g, F, V, 1.25, 0.34, 0, 1.3, 0.62, 0, -0.05);
  seat(g, F, V, -0.32, 1.12, 0.2); seat(g, F, V, 0.32, 1.12, 0.2); cbox(g, 1.15, 0.1, 0.45, V.leather, 0, 1.12, -0.75, 0, 0, 0, 0.03);
  // zurückgeklapptes Verdeck, Reserverad auf der Haube
  roll(g, F, 0, 1.22, -1.15, 1.35, 0.13);
  roadWheel(g, F, 0.32, 0.15, 0, 1.08, 1.25, 1, 'tire', 10).rotation.set(0, 0, PI / 2 - 0.38);
  const t = grp(g, 0, 1.35, 0.3);
  const b = grp(t, 0, 0, 0);
  const muzzle = grp(b, 0, 0, 0.5);
  mirror((s) => insignia('DE', g, 0.2, s > 0 ? '+x' : '-x', s * 0.79, 0.78, -0.6));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 1.45 }, F, ctx);
}

// =====================================================================================================
// Lkw: Langhauber mit gewölbten Kotflügeln, Fahrerhaus mit Scheiben, Pritsche (Holz/Stahl) mit Spriegel-Plane
// o: L, front (Vorderachse z), rear [z…], dual, wr (Radius), hood [zFront, zCab, hoodH, hoodW], cab [len, h, steelRoof],
//    bed [len, sideH, mat], cover, fc (Frontlenker, Bedford), fac
// =====================================================================================================
function truckBody(fac, o, ctx) {
  const { F, V, g } = start(fac, ctx);
  const wr = o.wr || 0.5, W = o.W || 2.3;
  wheelPair(g, F, wr, 0.28, W / 2 - 0.22, wr, o.front, 'tire');
  for (const z of o.rear) wheelPair(g, F, wr, 0.26, W / 2 - 0.22, wr, z, 'tire', o.dual);
  // Rahmen, Achsen, Tank, Ersatzrad
  mirror((s) => box(g, 0.1, 0.22, o.L - 0.4, V.iron, s * 0.45, wr + 0.12, -0.1));
  for (const z of [o.front, ...o.rear]) cyl(g, 0.07, 0.07, W - 0.5, V.iron, 0, wr, z, 0, 0, PI / 2, 6);
  cyl(g, 0.22, 0.22, 0.8, V.iron, W / 2 - 0.45, wr + 0.18, o.cabZ - 0.6, PI / 2, 0, 0, 10);
  const hz0 = o.L / 2, cabF = o.cabZ + o.cab[0] / 2, cabB = o.cabZ - o.cab[0] / 2;
  const deck = wr * 2 + 0.12;
  if (!o.fc) {
    // Motorhaube (gerundete Kanten), Kühlergrill, Kotflügel als Bögen + Trittbretter
    plate(g, F.body, { top: [[hz0, o.hood[2]], [cabF, o.hood[2] + 0.06]], bot: [[hz0, deck - 0.1], [cabF, deck - 0.1]], w: [[hz0, o.hood[3] * 0.92], [cabF, o.hood[3]]], c: 0.1 });
    grille(g, F, V, o.hood[3] * 1.7, o.hood[2] - deck + 0.05, 0, (o.hood[2] + deck) / 2 - 0.05, hz0 + 0.02, 11, o.grilleMat);
    mirror((s) => {
      arc(g, F.body, wr + 0.08, 0.36, s * (W / 2 - 0.22), wr, o.front, 0.1, PI * 0.72, 8, 0.025);
      plate(g, F.body, { top: [[o.front - wr * 0.6, deck], [cabF, deck + 0.02]], bot: [[o.front - wr * 0.6, deck - 0.04], [cabF, deck - 0.02]], w: 0.18, c: 0.01 }, s * (W / 2 - 0.22), 0, 0);
      cbox(g, 0.36, 0.03, cabF - cabB + 0.3, F.body, s * (W / 2 - 0.2), deck - 0.2, o.cabZ, 0, 0, 0, 0.01);
      headlamp(g, s * (o.hood[3] + 0.18), deck + 0.25, o.front + wr * 0.5, 0.1);
    });
  } else {
    // Frontlenker (Bedford QL): flache Front mit hohem Grill
    grille(g, F, V, 1.2, 0.8, 0, deck + 0.5, cabF + 0.04, 11);
    mirror((s) => { arc(g, F.body, wr + 0.08, 0.36, s * (W / 2 - 0.22), wr, o.front, 0.0, PI * 0.75, 8, 0.025); headlamp(g, s * 0.78, deck + 0.3, cabF + 0.08, 0.1); });
  }
  // Fahrerhaus
  const ch = o.cab[1];
  if (o.cab[2] === 'open') {
    plate(g, F.body, { top: [[cabF, deck + 0.55], [cabB, deck + 0.55]], bot: [[cabF, deck - 0.1], [cabB, deck - 0.1]], w: W / 2 - 0.12, c: 0.03 });
    windowPane(g, F, V, W - 0.5, 0.45, 0, deck + 0.85, cabF - 0.05, 0, -0.1);
    roll(g, F, 0, deck + 0.65, cabB + 0.15, W - 0.4, 0.12);
  } else {
    plate(g, F.body, { top: [[cabF, deck + ch * 0.55], [cabF - 0.22, deck + ch], [cabB, deck + ch]], bot: [[cabF, deck - 0.1], [cabB, deck - 0.1]], w: W / 2 - 0.12, lean: 0.06, c: 0.06 });
    windowPane(g, F, V, W - 0.55, ch * 0.36, 0, deck + ch * 0.75, cabF - 0.1, 0, -0.55);
    mirror((s) => windowPane(g, F, V, o.cab[0] * 0.42, ch * 0.32, s * (W / 2 - 0.14), deck + ch * 0.72, o.cabZ + 0.08, s * PI / 2));
    if (o.cab[2] === 'wood') { for (let i = 0; i < 4; i++) box(g, W - 0.2, 0.02, 0.06, V.woodDark, 0, deck + 0.1 + i * 0.16, cabB - 0.01); }
  }
  // Pritsche
  const bL = o.bed[0], bz = cabB - 0.12 - bL / 2, sideH = o.bed[1], bm = o.bed[2] === 'wood' ? V.wood : F.body;
  cbox(g, W, 0.1, bL, bm, 0, deck, bz, 0, 0, 0, 0.01);
  mirror((s) => { cbox(g, 0.06, sideH, bL, bm, s * (W / 2 - 0.03), deck + sideH / 2, bz, 0, 0, 0, 0.01); for (let i = 0; i < 4; i++) box(g, 0.08, sideH, 0.06, V.woodDark, s * (W / 2), deck + sideH / 2, bz - bL / 2 + 0.15 + i * (bL - 0.3) / 3); });
  cbox(g, W, sideH, 0.06, bm, 0, deck + sideH / 2, bz - bL / 2 + 0.03, 0, 0, 0, 0.01);
  cbox(g, W, sideH, 0.06, bm, 0, deck + sideH / 2, bz + bL / 2 - 0.03, 0, 0, 0, 0.01);
  if (bm === V.wood) mirror((s) => { for (let i = 0; i < 3; i++) box(g, 0.065, 0.015, bL, V.woodDark, s * (W / 2 - 0.03), deck + 0.1 + i * sideH * 0.3, bz); });
  if (o.cover) {
    add(g, tiltGeo(W + 0.04, sideH + 0.85, sideH + 1.25, bL + 0.06), F.canvas, 0, deck, bz);
    for (let i = 0; i < 4; i++) box(g, W + 0.07, 0.05, 0.04, F.canvasDark, 0, deck + sideH + 0.5, bz - bL / 2 + 0.2 + i * (bL - 0.4) / 3);
  } else cbox(g, W - 0.2, 0.05, bL - 0.2, V.woodDark, 0, deck + 0.06, bz, 0, 0, 0, 0.01);
  mirror((s) => box(g, 0.1, 0.1, 0.05, V.redLamp, s * (W / 2 - 0.2), deck - 0.1, bz - bL / 2 - 0.03));
  o.extra && o.extra(g, F, V, { deck, bz, bL, W, wr, cabB });
  const muzzle = grp(g, 0, deck + 1, 0);
  if (o.marks) o.marks(g, { deck, bz, bL, W, cabZ: o.cabZ, ch });
  return { F, V, g, muzzle, deck, bz, bL, W };
}
const truck = (fac, o) => (side, type, ctx) => { const r = truckBody(fac, o, ctx); return done({ root: r.g, muzzle: r.muzzle, height: 3.0 }, r.F, ctx); };
const gmc = truck('US', {
  L: 6.9, front: 2.45, rear: [-1.1, -2.3], dual: true, wr: 0.47, W: 2.24, cabZ: 0.85, cab: [1.25, 1.05, 'open'], hood: [0, 0, 1.6, 0.48], bed: [3.7, 0.55, 'steel'], cover: true,
  marks: (g, m) => { usMark(g, 0.3, 'top', 0, m.deck + 1.83, m.bz); mirror((s) => insignia('US', g, 0.24, s > 0 ? '+x' : '-x', s * (m.W / 2 + 0.01), m.deck + 0.85, m.bz + 0.3)); },
});
const bedford = truck('UK', {
  L: 6.2, front: 1.95, rear: [-1.6], wr: 0.52, W: 2.3, cabZ: 1.95, cab: [1.4, 1.2, 'steel'], hood: [0, 0, 0, 0], fc: true, bed: [4.0, 0.6, 'steel'], cover: true,
  marks: (g, m) => mirror((s) => insignia('UK', g, 0.24, s > 0 ? '+x' : '-x', s * (m.W / 2 + 0.01), m.deck + 0.9, m.bz + 0.5)),
});
const zis = truck('SU', {
  L: 6.1, front: 2.2, rear: [-1.6], dual: true, wr: 0.46, W: 2.24, cabZ: 0.55, cab: [1.2, 1.15, 'wood'], hood: [0, 0, 1.58, 0.44], bed: [3.4, 0.55, 'wood'], cover: false,
  marks: (g, m) => mirror((s) => numerals(g, s > 0 ? '+x' : '-x', s * (m.W / 2 + 0.01), m.deck + 0.3, m.bz, 0.22, 3)),
});
const opel = truck('DE', {
  L: 6.0, front: 1.95, rear: [-1.55], wr: 0.5, W: 2.26, cabZ: 0.5, cab: [1.25, 1.2, 'steel'], hood: [0, 0, 1.62, 0.42], bed: [3.3, 0.55, 'wood'], cover: true,
  marks: (g, m) => mirror((s) => insignia('DE', g, 0.24, s > 0 ? '+x' : '-x', s * (m.W / 2 + 0.01), m.deck + 0.95, m.bz + 0.4)),
});

// Katjuscha BM-13 auf Studebaker-US6: Schienenrahmen schwenkt (turret) und neigt sich (barrel)
function bm13(side, type, ctx) {
  const r = truckBody('SU', {
    L: 6.6, front: 2.35, rear: [-0.95, -2.15], dual: true, wr: 0.46, W: 2.24, cabZ: 0.85, cab: [1.2, 1.15, 'steel'], hood: [0, 0, 1.62, 0.46], bed: [0.4, 0.3, 'steel'], cover: false,
    extra: (g, F, V, m) => {
      // Splitterschutz vor den Scheiben, Stützen hinten
      cbox(g, m.W - 0.4, 0.5, 0.04, F.body, 0, m.deck + 0.8, 1.48, -0.55, 0, 0, 0.01);
      mirror((s) => { box(g, 0.12, 0.7, 0.12, V.iron, s * 0.95, 0.75, -3.0); box(g, 0.3, 0.05, 0.3, V.iron, s * 0.95, 0.4, -3.0); });
      cbox(g, 1.8, 0.25, 3.0, V.iron, 0, m.deck + 0.1, -1.6, 0, 0, 0, 0.02);
    },
  }, ctx);
  const { F, V, g } = r;
  const t = grp(g, 0, r.deck + 0.3, -1.7);
  cbox(t, 1.5, 0.25, 0.8, V.iron, 0, 0.1, -1.0, 0, 0, 0, 0.03);
  mirror((s) => cbox(t, 0.1, 0.7, 0.5, V.iron, s * 0.7, 0.4, -1.1, 0, 0, 0, 0.02));
  const barrel = grp(t, 0, 0.6, -1.3);
  barrel.rotation.x = -0.42;
  // 8 Doppelschienen mit Raketen (oben/unten)
  for (let i = 0; i < 8; i++) {
    const x = -0.84 + i * 0.24;
    box(barrel, 0.06, 0.05, 4.6, V.iron, x, 0.0, 2.1);
    box(barrel, 0.04, 0.12, 4.6, F.body, x, -0.08, 2.1);
    cyl(barrel, 0.066, 0.066, 1.4, F.flat, x, 0.1, 3.4, PI / 2, 0, 0, 7);
    cyl(barrel, 0.066, 0.066, 1.4, F.flat, x, -0.24, 3.0, PI / 2, 0, 0, 7);
  }
  for (const z of [0.3, 2.2, 4.1]) cbox(barrel, 2.0, 0.08, 0.1, V.iron, 0, -0.14, z, 0, 0, 0, 0.01);
  mirror((s) => box(barrel, 0.06, 0.06, 4.6, V.iron, s * 1.0, -0.14, 2.1));
  const muzzle = grp(barrel, 0, 0, 4.4);
  mirror((s) => numerals(g, s > 0 ? '+x' : '-x', s * 1.13, r.deck + 0.55, 0.85, 0.22, 3));
  return done({ root: g, turret: t, barrel, muzzle, height: 3.2 }, F, ctx);
}

// =====================================================================================================
// Panzerspähwagen
// =====================================================================================================
function puma(side, type, ctx) {
  const { F, V, g } = start('DE', ctx);
  for (const z of [2.05, 0.75, -0.75, -2.05]) wheelPair(g, F, 0.5, 0.24, 0.96, 0.5, z, 'tire');
  // langer facettierter Panzerkörper (Spitzbug/-heck, eingezogene Seiten)
  plate(g, F.body, {
    top: [[3.0, 1.1], [2.2, 1.6], [-2.3, 1.6], [-3.0, 1.15]], bot: [[3.0, 0.98], [2.4, 0.62], [-2.4, 0.62], [-3.0, 1.0]],
    w: [[3.0, 0.55], [2.2, 0.78], [-2.2, 0.78], [-3.0, 0.55]], mid: [0.5, 0.26], wt: [[3.0, 0.4], [2.2, 0.8], [-2.2, 0.8], [-3.0, 0.45]], c: 0.02,
  });
  // Kotflügel mit Staukästen über den Radpaaren
  mirror((s) => {
    plate(g, F.body, { top: [[2.8, 1.12], [1.4, 1.2], [-1.4, 1.2], [-2.8, 1.12]], bot: [[2.8, 1.05], [-2.8, 1.05]], w: 0.2, c: 0.01 }, s * 1.02, 0, 0);
    plate(g, F.body, { top: [[1.3, 1.45], [-1.3, 1.45]], bot: [[1.35, 1.2], [-1.35, 1.2]], w: 0.18, lean: 0.3, c: 0.02 }, s * 1.0, 0, 0);
    headlamp(g, s * 0.55, 1.42, 2.55, 0.08);
    tools(g, s * 0.75, 1.63, -1.0, 1.2);
  });
  cbox(g, 1.2, 0.05, 1.1, V.iron, 0, 1.62, -1.9, 0, 0, 0, 0.01);
  exhaust(g, 0, 1.0, -3.02, 0.9, 0.11, 'x');
  antennaW(g, 0.7, 1.6, -2.2, 2.4);
  // Turm: geschlossen, facettiert, Saukopfblende, 5-cm-KwK 39/1 mit Mündungsbremse
  const t = grp(g, 0, 1.6, 0.0);
  plate(t, F.body, { top: [[0.95, 0.42], [0.7, 0.62], [-0.85, 0.62], [-1.0, 0.5]], bot: [[0.98, 0], [-1.0, 0]], w: [[0.98, 0.62], [0.3, 0.85], [-1.0, 0.72]], lean: 0.45, c: 0.03 });
  hatchRound(t, F, 0.22, -0.3, 0.62, -0.3); hatchRound(t, F, 0.22, 0.3, 0.62, -0.3);
  mirror((s) => { for (let i = 0; i < 3; i++) cyl(t, 0.04, 0.04, 0.2, V.iron, s * (0.55 + i * 0.08), 0.5, 0.55 - i * 0.05, -0.7, s * 0.3, 0, 6); });
  const b = grp(t, 0, 0.3, 0.92);
  cast(b, F.body, { w: 0.26, zf: 0.38, zr: 0.08, h: 0.48, n: 1.8, v: 2.0, seg: 14, rings: 4 }, 0, -0.24, 0.05);
  const end = gun(b, F.barrel, { len: 2.95, r: 0.04, rb: 0.06, brake: 'de2' }, 0.3);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => insignia('DE', g, 0.26, s > 0 ? '+x' : '-x', s * 1.03, 0.95, -0.6));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.38 }, F, ctx);
}
function ba64(side, type, ctx) {
  const { F, V, g } = start('SU', ctx);
  wheelPair(g, F, 0.42, 0.2, 0.74, 0.42, 1.05, 'tire');
  wheelPair(g, F, 0.42, 0.2, 0.74, 0.42, -1.0, 'tire');
  mirror((s) => { arc(g, F.body, 0.48, 0.3, s * 0.74, 0.42, 1.05, 0.15, PI * 0.75, 7, 0.02); arc(g, F.body, 0.48, 0.3, s * 0.74, 0.42, -1.0, PI * 0.25, PI - 0.1, 7, 0.02); });
  // kleiner, allseitig abgeschrägter Panzerkörper
  plate(g, F.body, {
    top: [[1.85, 0.98], [0.8, 1.48], [-1.05, 1.5], [-1.8, 1.15]], bot: [[1.85, 0.62], [-1.8, 0.62]],
    w: [[1.85, 0.42], [0.8, 0.62], [-1.8, 0.55]], mid: [0.35, 0.08], wt: [[1.85, 0.3], [0.8, 0.45], [-1.8, 0.4]], c: 0.02,
  });
  cbox(g, 0.42, 0.06, 0.12, V.glass, -0.22, 1.35, 0.86, -0.85, 0, 0, 0.01);
  mirror((s) => headlamp(g, s * 0.4, 1.0, 1.72, 0.07));
  // offener Sechskant-Turm mit DT-MG
  const t = grp(g, 0, 1.5, -0.25);
  plate(t, F.body, { top: [[0.48, 0.38], [-0.48, 0.38]], bot: [[0.5, 0], [-0.5, 0]], w: [[0.5, 0.28], [0.18, 0.42], [-0.2, 0.42], [-0.5, 0.28]], lean: 0.25, c: 0.015 });
  cbox(t, 0.55, 0.03, 0.62, F.dark, 0, 0.385, 0, 0, 0, 0, 0.005);
  const b = grp(t, 0, 0.22, 0.42);
  cbox(b, 0.18, 0.18, 0.18, F.body, 0, 0, 0, 0, 0, 0, 0.04);
  cyl(b, 0.12, 0.12, 0.05, V.iron, 0, 0.14, -0.15, 0, 0, 0, 10);
  const end = gun(b, V.iron, { len: 0.75, r: 0.022, rb: 0.035, brake: 'ring', seg: 6 }, 0.05);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => numerals(g, s > 0 ? '+x' : '-x', s * 0.66, 1.0, -0.8, 0.2, 3));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 1.95 }, F, ctx);
}

export const WHEELED_MODELS = {
  ww2_m3ht: m3, ww2_sdkfz251: sdkfz251, ww2_carrier: carrier, ww2_jeep: jeep, ww2_kubel: kubel,
  ww2_gmc: gmc, ww2_bedford: bedford, ww2_zis_truck: zis, ww2_opel: opel, ww2_bm13: bm13, ww2_puma: puma, ww2_ba64: ba64,
};

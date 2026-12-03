// WK2: Kettenfahrzeuge (Panzer, Jagdpanzer, Sturmgeschütze, Selbstfahrlafetten) – V4-VEH-B: realistische Formen.
// Schnittstelle unverändert: { root, turret, barrel, muzzle, height } (+ lod: Fernform-Funktion).
// Front = +z, Boden y = 0. Turm dreht um y (turret), Rohr ist Kind des Turms (barrel), Mündungspunkt muzzle.
import { THREE, add, box, cyl, X, insignia, numerals } from './kit.js';
import {
  vm, VX, plate, cast, lathe, cbox, gun, runGear, vvss, fender, hatchRound, cupola, periscope, mg, jerrycan, toolbox, cable, tools,
  spareTrack, roll, headlamp, exhaust, antennaW, lodFrom, ringMark, roadWheel, finishV, det, // V5-OBJ: det
} from './vkit.js';

const PI = Math.PI;

function start(fac, ctx, opt = {}) {
  return { F: vm(fac, ctx.season, { zim: opt.zim, quality: ctx.quality }), V: VX(), x: X(), g: new THREE.Group() };
}
function grp(parent, x, y, z) { const t = new THREE.Group(); t.position.set(x, y, z); parent.add(t); return t; }
function done(r, F, ctx) { return finishV(r, F, ctx); }
const mirror = (fn) => { for (const s of [-1, 1]) fn(s); };
// US-Stern im Ring (Seiten/Turm/Deck)
function usMark(p, r, face, x, y, z, ring = true) { insignia('US', p, r, face, x, y, z); if (ring) ringMark(p, X().white, r * 1.12, face, x, y, z); }

// Offener Kampfraum aus dünnen Panzerblechen: Seiten (nach innen geneigt), Bugblech (schräg), niedrige Heckwand, dunkler Boden
function openTop(g, F, V, o) {
  const { zF, zB, y0, y1, w, lean = 0.15, fl = 0.5, rear = 0.45 } = o;
  const h = y1 - y0, len = zF - zB, a = Math.atan(lean);
  mirror((s) => cbox(g, 0.04, h / Math.cos(a), len, F.body, s * (w - lean * h / 2), y0 + h / 2, (zF + zB) / 2, 0, 0, s * a, 0.01));
  const ft = h / Math.cos(fl);
  cbox(g, 2 * w - lean * h, ft, 0.04, F.body, 0, y0 + h / 2, zF - Math.tan(fl) * h / 2, -fl, 0, 0, 0.01);
  cbox(g, 2 * w - 0.05, h * rear, 0.04, F.body, 0, y0 + h * rear / 2, zB, 0, 0, 0, 0.01);
  cbox(g, 2 * w - 0.1, 0.03, len - 0.1, F.dark, 0, y0 + 0.02, (zF + zB) / 2, 0, 0, 0, 0.01);
  // Munitionskästen und Sitzbänke innen
  mirror((s) => cbox(g, 0.35, 0.35, len * 0.45, V.jerry, s * (w - 0.3), y0 + 0.2, zB + len * 0.3, 0, 0, 0, 0.03));
}

// =====================================================================================================
// Sherman-Familie (US/UK)
// =====================================================================================================
// Laufwerk VVSS (3 Drehgestelle à 2 Rollen, Treibrad vorn, Leitrad hinten)
function shermanVVSS(g, F, wide = false) {
  const bz = [1.62, 0.12, -1.38];
  const wheels = []; for (const z of bz) wheels.push([z + 0.23, 0.255], [z - 0.23, 0.255]);
  mirror((s) => runGear(g, F, s, {
    x: wide ? 1.12 : 1.08, w: wide ? 0.56 : 0.42, t: 0.07, pitch: 0.15, wheels, style: 'spoke', seg: 10, ww: 0.16, double: false,
    spr: [2.52, 0.66, 0.31], idl: [-2.47, 0.44, 0.27], ret: bz.map((z) => [z - 0.12, 0.86, 0.11]),
    bogies: (gg, sg) => { for (const z of bz) vvss(gg, F, sg, 0.86, z, 0.255, 0.07); },
  }));
}
// HVSS (M4A3E8): 3 Drehgestelle à 2 Doppelrollen, breite Kette, eigene Stützrollen
function shermanHVSS(g, F) {
  const bz = [1.6, 0.1, -1.4];
  const wheels = []; for (const z of bz) wheels.push([z + 0.26, 0.255], [z - 0.26, 0.255]);
  const V = VX();
  mirror((s) => runGear(g, F, s, {
    x: 1.13, w: 0.58, t: 0.07, pitch: 0.15, wheels, style: 'dish', seg: 10, ww: 0.13, double: 'pair',
    spr: [2.52, 0.66, 0.31], idl: [-2.47, 0.44, 0.27], ret: [[0.85, 0.9, 0.1], [-0.65, 0.9, 0.1]],
    bogies: (gg, sg) => {
      for (const z of bz) {
        cbox(gg, 0.3, 0.2, 0.75, F.mud, sg * 0.86, 0.46, z, 0, 0, 0, 0.04);
        box(gg, 0.08, 0.08, 0.55, V.iron, sg * 0.98, 0.62, z + 0.05, 0.55, 0, 0); // Stoßdämpfer
      }
      for (const z of [0.85, -0.65]) box(gg, 0.1, 0.24, 0.1, V.iron, sg * 0.95, 0.85, z);
    },
  }));
}
// Gemeinsame Sherman-Wanne (gegossen: M4A1; geschweißt: M4A3/M4A4). Deck y = 1.86.
function shermanHull(g, F, V, o = {}) {
  const L = o.long ? 0.2 : 0;
  // untere Wanne zwischen den Ketten
  plate(g, F.mud, { top: [[2.55, 0.98], [-2.62 - L, 1.02]], bot: [[2.55, 0.62], [2.3, 0.45], [-2.4 - L, 0.45], [-2.62 - L, 0.7]], w: 0.86, c: 0.02 });
  // Getriebegehäuse (dreiteiliger, verschraubter Bug)
  lathe(g, F.body, [[0.36, -0.95], [0.4, -0.9], [0.4, 0.9], [0.36, 0.95]], 14, 'x', 0, 0.74, 2.46);
  for (const dx of [-0.36, 0.36]) cyl(g, 0.42, 0.42, 0.05, F.body, dx, 0.74, 2.46, 0, 0, PI / 2, 14);
  if (o.cast) {
    // gegossene, abgerundete Oberwanne (M4A1)
    cast(g, F.body, { w: 1.24, zf: 2.15, zr: 2.62, h: 0.9, n: 7, v: 4.5, taper: 0.05, leanF: 1.15, leanR: -0.05, seg: 22, rings: 6, base: 0.02 }, 0, 0.98, -0.06);
  } else {
    // geschweißte Oberwanne mit 47°-Bugplatte, senkrechte Seiten, schräges Heck
    plate(g, F.body, { top: [[2.6, 1.0], [1.42, 1.86], [-2.35 - L, 1.86], [-2.62 - L, 1.62]], bot: [[2.6, 0.98], [-2.62 - L, 0.98]], w: 1.24, c: 0.05, cb: 0.0 });
    // Fahrerluken-Hutzen (Bugplatte)
    mirror((s) => cbox(g, 0.5, 0.18, 0.5, F.body, s * 0.48, 1.68, 1.55, -0.83, 0, 0, 0.05));
  }
  // Bug-MG (Kugelblende) rechts, Scheinwerfer mit Schutzbügel, Abschleppösen
  lathe(g, F.body, [[0.001, -0.1], [0.12, -0.05], [0.13, 0.04], [0.06, 0.1]], 10, 'z', 0.48, 1.38, 2.08, -0.9, 0, 0);
  cyl(g, 0.025, 0.025, 0.4, V.iron, 0.48, 1.38, 2.25, PI / 2 - 0.9, 0, 0, 6);
  mirror((s) => { headlamp(g, s * 0.98, 1.2, 2.32); box(g, 0.03, 0.22, 0.22, V.iron, s * 0.98, 1.22, 2.42); box(g, 0.12, 0.12, 0.16, V.iron, s * 0.55, 0.7, 2.86); });
  // Motordeck: Gitter, Tankdeckel, Werkzeug, Gepäck
  cbox(g, 1.5, 0.05, 1.05, F.body, 0, 1.88, -1.75 - L * 0.5, 0, 0, 0, 0.01);
  for (let i = 0; i < 6; i++) box(g, 1.45, 0.02, 0.05, V.worn, 0, 1.91, -1.32 - L * 0.5 - i * 0.17);
  mirror((s) => { cyl(g, 0.08, 0.08, 0.04, V.iron, s * 0.85, 1.88, -1.1, 0, 0, 0, 8); tools(g, s * 1.08, 1.9, -0.6, 1.1); });
  roll(g, F, 0, 2.02, -2.5 - L, 1.9, 0.16);
  jerrycan(g, 0.9, 2.1, -2.2 - L, 0.1); jerrycan(g, 0.72, 2.1, -2.2 - L, -0.1);
  // Heck: Auspuffabweiser, Rückleuchten
  cbox(g, 1.9, 0.18, 0.22, F.dark, 0, 1.05, -2.72 - L, 0.4, 0, 0, 0.02);
  mirror((s) => { box(g, 0.1, 0.1, 0.05, V.redLamp, s * 1.0, 1.45, -2.66 - L); cable(g, s * 1.25, 1.55, -0.6, 2.2); });
  antennaW(g, 1.0, 1.86, -2.3 - L, 2.4);
}
// Turm T23/M34 (gegossen, abgerundet mit Heckausbuchtung)
function shermanTurret(g, F, V, o = {}) {
  const t = grp(g, 0, 1.86, o.tz ?? 0.15);
  lathe(t, F.body, [[1.02, -0.05], [1.02, 0.06], [0.98, 0.08]], 20, 'y', 0, 0, 0); // Drehkranz
  if (o.t23) cast(t, F.body, { w: 0.98, zf: 0.9, zr: 1.35, h: 0.8, n: 2.8, v: 3.4, taper: 0.12, leanF: 0.25, seg: 20, rings: 5, flat: 0.25 }, 0, 0.06, 0);
  else cast(t, F.body, { w: 0.95, zf: 0.92, zr: 1.28, h: 0.78, n: 2.3, v: 2.4, taper: 0.1, leanF: 0.35, seg: 20, rings: 5, flat: 0.2 }, 0, 0.06, 0);
  // Pistolenluke, Ventilator, Hebeösen
  cbox(t, 0.06, 0.28, 0.26, F.body, -0.92, 0.42, -0.45, 0, 0, 0.15, 0.03);
  lathe(t, F.body, [[0.14, 0], [0.12, 0.08], [0.001, 0.1]], 8, 'y', 0.35, 0.82, -0.55);
  // Luken: Kommandant (Kuppel bei 76-mm-Türmen), Ladeschütze
  if (o.cupola) cupola(t, F, 0.32, 0.22, 0.45, 0.78, -0.4, 'us'); else hatchRound(t, F, 0.3, 0.45, 0.8, -0.4);
  hatchRound(t, F, 0.25, -0.42, 0.8, -0.35);
  periscope(t, -0.3, 0.83, 0.3); periscope(t, 0.62, 0.82, 0.05);
  mg(t, 0.45, 1.25, -0.25, 1.4, 'm2');
  box(t, 0.05, 0.36, 0.05, V.iron, 0.45, 1.0, -0.38);
  antennaW(t, -0.62, 0.7, -0.85, 2.3);
  // Mantelblende M34A1 + Rohr
  const b = grp(t, 0, 0.42, o.t23 ? 0.84 : 0.88);
  cbox(b, o.mantletW || 1.0, 0.52, 0.22, F.body, 0, 0, 0.05, 0, 0, 0, 0.07);
  cbox(b, 0.36, 0.34, 0.24, F.body, 0, 0, 0.25, 0, 0, 0, 0.06);
  if (o.coax !== false) cyl(b, 0.025, 0.025, 0.3, V.iron, 0.3, 0.02, 0.3, PI / 2, 0, 0, 6);
  const end = gun(b, F.barrel, { len: o.len || 2.6, r: o.r || 0.055, rb: 0.085, brake: o.brake || 'ring', steps: o.steps || [] }, 0.3);
  const muzzle = grp(b, 0, 0, end + 0.05);
  return { t, b, muzzle };
}
const shermanBase = (o) => (side, type, ctx) => {
  const { F, V, g } = start(o.fac || 'US', ctx);
  if (o.hvss) shermanHVSS(g, F); else shermanVVSS(g, F);
  shermanHull(g, F, V, { cast: o.cast, long: o.long });
  const { t, b, muzzle } = shermanTurret(g, F, V, o);
  if (o.turretExtra) o.turretExtra(t, F, V);
  if ((o.fac || 'US') === 'US') {
    mirror((s) => usMark(g, 0.36, s > 0 ? '+x' : '-x', s * 1.27, 1.45, 0.25));
    usMark(g, 0.5, 'top', 0, 1.93, -2.0 - (o.long ? 0.1 : 0));
    mirror((s) => insignia('US', t, 0.22, s > 0 ? '+x' : '-x', s * 0.93, 0.42, -0.05));
  } else {
    mirror((s) => insignia('UK', g, 0.3, s > 0 ? '+x' : '-x', s * 1.27, 1.45, 0.25));
    usMark(g, 0.48, 'top', 0, 1.93, -2.0);
  }
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.75 }, F, ctx);
};

// Firefly: langer Turm-Kasten am Heck (Funk), 17-pdr mit Mündungsbremse
const firefly = shermanBase({
  fac: 'UK', long: true, len: 4.2, r: 0.065, brake: 'uk17', steps: [[0.6, 0.075]], mantletW: 0.9, coax: false,
  turretExtra: (t, F, V) => { cbox(t, 1.2, 0.5, 0.7, F.body, 0, 0.42, -1.48, 0, 0, 0, 0.05); cbox(t, 0.9, 0.42, 0.35, F.body, 0, 0.4, -1.95, 0, 0, 0, 0.04); },
});

// M10 Wolverine: M4A2-Wanne mit Schrägplatten + offener Fünfeckturm mit Gegengewicht
function m10(side, type, ctx) {
  const { F, V, g } = start('US', ctx);
  shermanVVSS(g, F);
  plate(g, F.mud, { top: [[2.55, 0.98], [-2.62, 1.02]], bot: [[2.55, 0.62], [2.3, 0.45], [-2.4, 0.45], [-2.62, 0.7]], w: 0.86, c: 0.02 });
  lathe(g, F.body, [[0.36, -0.95], [0.4, -0.9], [0.4, 0.9], [0.36, 0.95]], 14, 'x', 0, 0.74, 2.46);
  // Oberwanne mit stark geneigten Seitenplatten
  plate(g, F.body, { top: [[2.6, 1.0], [1.45, 1.8], [-2.3, 1.8], [-2.62, 1.55]], bot: [[2.6, 0.98], [-2.62, 0.98]], w: 1.26, lean: 0.42, c: 0.04 });
  // Zusatzpanzer-Bolzen
  mirror((s) => { for (let i = 0; i < 5; i++) for (let k = 0; k < 2; k++) cyl(g, 0.035, 0.035, 0.04, V.iron, s * (1.1 - k * 0.12), 1.18 + k * 0.28, 1.0 - i * 0.55, 0, 0, PI / 2 + s * 0.4, 6); });
  mirror((s) => { headlamp(g, s * 0.95, 1.2, 2.32); tools(g, s * 0.98, 1.84, -0.9, 1.0); });
  cbox(g, 1.4, 0.05, 1.0, F.body, 0, 1.82, -1.75, 0, 0, 0, 0.01);
  roll(g, F, 0, 1.95, -2.4, 1.8, 0.15);
  const t = grp(g, 0, 1.8, 0.1);
  lathe(t, F.body, [[1.05, -0.04], [1.05, 0.06]], 20, 'y', 0, 0, 0);
  // offener Turm: Fünfeck aus Schrägplatten (Boden + Wände)
  const wall = (w, h, x, z, ry) => cbox(t, w, h, 0.05, F.body, x, 0.42, z, -0.18, ry, 0, 0.015);
  wall(1.1, 0.72, 0, 1.05, 0); wall(0.95, 0.72, 0.82, 0.62, -0.95); wall(0.95, 0.72, -0.82, 0.62, 0.95);
  wall(1.6, 0.72, 1.08, -0.35, PI / 2); wall(1.6, 0.72, -1.08, -0.35, -PI / 2);
  cbox(t, 2.1, 0.06, 2.3, F.dark, 0, 0.08, -0.1, 0, 0, 0, 0.01);
  // Gegengewichte („Entenschnabel“) am Heck
  cbox(t, 2.1, 0.55, 0.55, F.body, 0, 0.38, -1.38, 0, 0, 0, 0.08);
  mirror((s) => cbox(t, 0.6, 0.5, 0.4, F.body, s * 0.8, 0.35, -1.75, 0, s * 0.2, 0, 0.08));
  mg(t, 0.7, 0.95, -0.95, 1.4, 'm2', PI);
  const b = grp(t, 0, 0.45, 1.08);
  cbox(b, 0.55, 0.5, 0.35, F.body, 0, 0, 0.0, 0, 0, 0, 0.08);
  const end = gun(b, F.barrel, { len: 3.9, r: 0.06, rb: 0.09, brake: 'ring' }, 0.15);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => usMark(g, 0.34, s > 0 ? '+x' : '-x', s * 1.12, 1.4, -0.2));
  usMark(g, 0.42, 'top', 0, 1.84, -2.1);
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.5 }, F, ctx);
}

// M7 Priest: offener Kampfraum mit „Kanzel“ (Fla-MG-Ring) vorn rechts, kurze 105-mm-Haubitze
function priest(side, type, ctx) {
  const { F, V, g } = start('US', ctx);
  shermanVVSS(g, F);
  plate(g, F.mud, { top: [[2.55, 0.98], [-2.62, 1.02]], bot: [[2.55, 0.62], [2.3, 0.45], [-2.4, 0.45], [-2.62, 0.7]], w: 0.86, c: 0.02 });
  lathe(g, F.body, [[0.36, -0.95], [0.4, -0.9], [0.4, 0.9], [0.36, 0.95]], 14, 'x', 0, 0.74, 2.46);
  // Wanne bis Deck, darüber offene Aufbauwände
  plate(g, F.body, { top: [[2.6, 1.0], [1.5, 1.72], [-2.62, 1.72]], bot: [[2.6, 0.98], [-2.62, 0.98]], w: 1.24, c: 0.04 });
  openTop(g, F, V, { zF: 1.5, zB: -2.0, y0: 1.72, y1: 2.42, w: 1.24, lean: 0.0, fl: 0.6, rear: 1.0 });
  // Kanzel
  lathe(g, F.body, [[0.42, 0], [0.42, 0.55], [0.36, 0.6], [0.001, 0.6]], 14, 'y', 0.78, 2.0, 0.8);
  lathe(g, V.iron, [[0.4, 0], [0.42, 0.05]], 14, 'y', 0.78, 2.62, 0.8);
  mg(g, 0.78, 2.78, 0.95, 1.4, 'm2');
  roll(g, F, 0, 1.92, -2.2, 1.9, 0.15);
  mirror((s) => headlamp(g, s * 0.95, 1.2, 2.32));
  // Geschütz (Drehteil = turret, begrenzte Seitenrichtung)
  const t = grp(g, -0.25, 1.75, 0.6);
  cbox(t, 0.9, 0.5, 0.9, V.iron, 0, 0.25, -0.2, 0, 0, 0, 0.04);
  const b = grp(t, 0, 0.6, 0.2);
  b.rotation.x = -0.12;
  cbox(b, 0.7, 0.55, 0.5, F.body, 0, 0, 0.1, 0, 0, 0, 0.08);
  cyl(b, 0.09, 0.09, 1.1, V.iron, 0, -0.18, 0.6, PI / 2, 0, 0, 8); // Rohrbremse
  const end = gun(b, F.barrel, { len: 2.3, r: 0.085, rb: 0.12, brake: 'ring' }, 0.3);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => usMark(g, 0.34, s > 0 ? '+x' : '-x', s * 1.25, 1.4, -0.6));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.9 }, F, ctx);
}

// =====================================================================================================
// Briten
// =====================================================================================================
// Cromwell: kantig, senkrechte Platten mit Schraubköpfen, Christie-Laufwerk, Stauraumkästen auf Kettenabdeckungen
function cromwell(side, type, ctx) {
  const { F, V, g } = start('UK', ctx);
  const wheels = [[1.85, 0.4], [0.95, 0.4], [0.05, 0.4], [-0.85, 0.4], [-1.75, 0.4]];
  mirror((s) => runGear(g, F, s, { x: 1.22, w: 0.38, t: 0.06, pitch: 0.13, wheels, style: 'dish', seg: 14, ww: 0.24, double: true, spr: [-2.6, 0.72, 0.33], idl: [2.6, 0.55, 0.3], sag: 0.05 }));
  plate(g, F.mud, { top: [[2.75, 0.95], [-2.75, 0.95]], bot: [[2.75, 0.7], [2.45, 0.42], [-2.5, 0.42], [-2.75, 0.7]], w: 0.98, c: 0.02 });
  // Oberwanne: senkrechte Bugplatte, kurzes Glacis, flaches Deck
  plate(g, F.body, { top: [[2.72, 1.32], [2.55, 1.6], [-2.7, 1.6]], bot: [[2.72, 0.95], [-2.7, 0.95]], w: 1.04, c: 0.03 });
  // Kettenabdeckungen + Staukästen
  mirror((s) => {
    fender(g, F.body, s, 1.28, 1.06, 0.0, 5.7, 0.55, 0.35, 0.3);
    cbox(g, 0.48, 0.36, 1.3, F.body, s * 1.3, 1.28, 0.9, 0, 0, 0, 0.03);
    cbox(g, 0.48, 0.36, 1.0, F.body, s * 1.3, 1.28, -1.6, 0, 0, 0, 0.03);
    headlamp(g, s * 0.82, 1.45, 2.78);
  });
  // Fahrersichtklappe + Besa-MG in Bugplatte
  cbox(g, 0.32, 0.14, 0.08, V.iron, -0.45, 1.42, 2.74, 0, 0, 0, 0.02);
  lathe(g, F.body, [[0.001, -0.06], [0.11, -0.03], [0.11, 0.05]], 10, 'z', 0.35, 1.42, 2.74);
  cyl(g, 0.025, 0.025, 0.3, V.iron, 0.35, 1.42, 2.9, PI / 2, 0, 0, 6);
  // Motordeck: Lüftergitter, Auspuffabdeckung hinten
  cbox(g, 1.6, 0.05, 1.3, F.body, 0, 1.62, -1.6, 0, 0, 0, 0.01);
  for (let i = 0; i < 7; i++) box(g, 1.55, 0.02, 0.05, V.worn, 0, 1.65, -1.05 - i * 0.18);
  cbox(g, 1.5, 0.22, 0.3, F.dark, 0, 1.45, -2.82, 0, 0, 0, 0.04);
  roll(g, F, 0.0, 1.75, -2.35, 1.6, 0.14);
  // Turm: kastenförmig, senkrechte Seiten mit Schraubköpfen
  const t = grp(g, 0, 1.6, 0.35);
  plate(t, F.body, { top: [[0.92, 0.8], [-1.0, 0.8]], bot: [[0.92, 0], [-1.0, 0]], w: [[0.92, 0.88], [-1.0, 0.9]], c: 0.04 });
  mirror((s) => { for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) cyl(t, 0.03, 0.03, 0.03, V.iron, s * 0.9, 0.2 + k * 0.42, 0.65 - i * 0.48, 0, 0, PI / 2, 6); });
  cbox(t, 1.6, 0.36, 0.5, F.body, 0, 0.4, -1.2, 0, 0, 0, 0.04); // Heckkasten
  cupola(t, F, 0.3, 0.16, -0.38, 0.8, -0.35, 'uk'); hatchRound(t, F, 0.28, 0.42, 0.8, -0.3);
  periscope(t, 0.4, 0.82, 0.45); antennaW(t, 0.6, 0.8, -0.85, 2.4); antennaW(t, -0.62, 0.8, -0.85, 1.6);
  for (let i = 0; i < 2; i++) cyl(t, 0.05, 0.05, 0.22, V.iron, -0.75, 0.62, 0.55 - i * 0.12, -0.6, 0, 0, 6); // Nebelwerfer (2")
  const b = grp(t, 0, 0.38, 0.92);
  cbox(b, 0.85, 0.5, 0.14, F.body, 0, 0, 0.02, 0, 0, 0, 0.05);
  cbox(b, 0.3, 0.3, 0.2, F.body, 0, 0, 0.15, 0, 0, 0, 0.05);
  const end = gun(b, F.barrel, { len: 2.5, r: 0.055, rb: 0.08, brake: 'ring' }, 0.2);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => insignia('UK', t, 0.24, s > 0 ? '+x' : '-x', s * 0.91, 0.42, -0.2));
  usMark(g, 0.42, 'top', 0, 1.68, -1.0);
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.5 }, F, ctx);
}
// Churchill VII: Kette umläuft die Wanne (Seitenkästen), lang und hoch, Rundturm mit Kanten
function churchill(side, type, ctx) {
  const { F, V, g } = start('UK', ctx);
  const wheels = []; for (let i = 0; i < 11; i++) wheels.push([2.45 - i * 0.49, 0.13]);
  mirror((s) => runGear(g, F, s, {
    x: 1.33, w: 0.56, t: 0.07, pitch: 0.2, wheels: [], spr: [-3.42, 1.08, 0.38], idl: [3.45, 1.18, 0.38],
    ret: [[2.6, 1.52, 0.12], [0, 1.56, 0.12], [-2.6, 1.52, 0.12], ...wheels.map(([z, r]) => [z, 0.2, r])],
  }));
  // Seitenkästen (Panniers) zwischen Ober- und Untertrum mit runden Ausstiegsluken
  mirror((s) => {
    plate(g, F.body, { top: [[3.0, 1.35], [-3.05, 1.35]], bot: [[3.0, 0.5], [2.6, 0.3], [-2.6, 0.3], [-3.05, 0.5]], w: 0.06, c: 0.01 }, s * 1.36, 0, 0);
    cyl(g, 0.3, 0.3, 0.05, F.body, s * 1.42, 0.85, 0.15, 0, 0, PI / 2, 14);
    cyl(g, 0.24, 0.24, 0.07, F.body, s * 1.43, 0.85, 0.15, 0, 0, PI / 2, 14);
    // Kettenabdeckung oben + Lufteinlass-Kästen
    fender(g, F.body, s, 1.33, 1.7, 0, 6.6, 0.64, 0.5, 0.5);
    cbox(g, 0.5, 0.42, 0.9, F.body, s * 1.32, 1.95, -0.95, 0, 0, 0, 0.04);
    for (let i = 0; i < 5; i++) box(g, 0.52, 0.03, 0.04, V.iron, s * 1.32, 1.9 - i * 0.07, -0.53);
  });
  // Rumpf: hoher Kasten mit senkrechter Bugplatte
  plate(g, F.mud, { top: [[3.0, 1.0], [-3.1, 1.0]], bot: [[3.0, 0.6], [2.8, 0.4], [-2.9, 0.4], [-3.1, 0.6]], w: 1.06, c: 0.02 });
  plate(g, F.body, { top: [[3.08, 1.7], [-3.1, 1.7]], bot: [[3.08, 1.0], [-3.1, 1.0]], w: 1.08, c: 0.05 });
  cbox(g, 0.3, 0.14, 0.08, V.iron, 0.45, 1.5, 3.1, 0, 0, 0, 0.02); // Fahrerklappe
  lathe(g, F.body, [[0.001, -0.06], [0.13, -0.03], [0.13, 0.06]], 10, 'z', -0.45, 1.45, 3.1);
  cyl(g, 0.025, 0.025, 0.3, V.iron, -0.45, 1.45, 3.28, PI / 2, 0, 0, 6);
  mirror((s) => headlamp(g, s * 0.75, 1.82, 3.0));
  cbox(g, 1.8, 0.05, 1.6, F.body, 0, 1.72, -1.9, 0, 0, 0, 0.01);
  for (let i = 0; i < 8; i++) box(g, 1.7, 0.02, 0.05, V.worn, 0, 1.75, -1.25 - i * 0.18);
  cbox(g, 1.6, 0.3, 0.35, F.dark, 0, 1.35, -3.22, 0, 0, 0, 0.04);
  roll(g, F, 0, 1.86, -2.8, 1.8, 0.15);
  // Turm (Mk VII: gegossen/geschweißt, gerundete Ecken)
  const t = grp(g, 0, 1.72, 0.55);
  cast(t, F.body, { w: 1.0, zf: 0.95, zr: 1.05, h: 0.82, n: 5, v: 7, taper: 0.06, seg: 24, rings: 5, flat: 0.1 }, 0, 0.05, 0);
  cupola(t, F, 0.3, 0.2, -0.4, 0.85, -0.35, 'uk'); hatchRound(t, F, 0.26, 0.42, 0.86, -0.35);
  periscope(t, 0.45, 0.87, 0.4); antennaW(t, -0.7, 0.8, -0.8, 2.4);
  for (let i = 0; i < 2; i++) cyl(t, 0.05, 0.05, 0.22, V.iron, 0.75, 0.7, 0.45 - i * 0.12, -0.6, 0, 0, 6);
  const b = grp(t, 0, 0.42, 0.98);
  cbox(b, 0.75, 0.45, 0.16, F.body, 0, 0, 0.02, 0, 0, 0, 0.06);
  cbox(b, 0.3, 0.3, 0.2, F.body, 0, 0, 0.15, 0, 0, 0, 0.06);
  const end = gun(b, F.barrel, { len: 2.5, r: 0.055, rb: 0.08, brake: 'ring' }, 0.2);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => insignia('UK', t, 0.26, s > 0 ? '+x' : '-x', s * 1.0, 0.42, -0.2));
  usMark(g, 0.46, 'top', 0, 1.76, -1.2);
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.75 }, F, ctx);
}

// =====================================================================================================
// Rote Armee
// =====================================================================================================
// T-34-Wanne: Christie-Großrollen, 60°-Bugplatte, 40°-Seiten, Zusatztanks, Baumstamm, Heckauspuffe
function t34Chassis(g, F, V, o = {}) {
  const wheels = [[2.05, 0.415], [1.18, 0.415], [-0.05, 0.415], [-0.92, 0.415], [-1.8, 0.415]];
  mirror((s) => runGear(g, F, s, { x: 1.22, w: 0.5, t: 0.07, pitch: 0.17, wheels, style: o.steel ? 'steel' : 'dish', seg: 14, ww: 0.26, double: true, spr: [-2.55, 0.66, 0.34], idl: [2.62, 0.62, 0.3], sag: 0.06 }));
  // Unterwanne
  plate(g, F.mud, { top: [[2.95, 0.88], [-2.95, 0.98]], bot: [[2.95, 0.8], [2.55, 0.38], [-2.6, 0.38], [-2.95, 0.72]], w: 0.96, c: 0.02 });
  // Oberwanne mit Schrägseiten über den Ketten
  const top = o.top || [[2.97, 0.84], [1.78, 1.5], [-2.3, 1.5], [-2.97, 0.98]];
  plate(g, F.body, { top, bot: [[2.97, 0.8], [2.6, 0.96], [-2.97, 0.96]], w: 1.5, lean: 0.62, c: 0.03 });
  // Fahrerluke (Bugplatte, 60°) + Bug-MG + Scheinwerfer + Abschlepphaken
  if (!o.noDriver) {
    const ang = -1.05;
    cbox(g, 0.5, 0.1, 0.42, F.body, -0.42, 1.28, 2.18, ang, 0, 0, 0.04);
    for (const dx of [-0.55, -0.3]) box(g, 0.1, 0.05, 0.08, V.lens, dx, 1.35, 2.08, ang, 0, 0);
    lathe(g, F.body, [[0.001, -0.08], [0.13, -0.04], [0.14, 0.05]], 10, 'z', 0.45, 1.22, 2.28, -1.05, 0, 0);
    cyl(g, 0.022, 0.022, 0.32, V.iron, 0.45, 1.3, 2.42, PI / 2 - 1.05, 0, 0, 6);
  }
  headlamp(g, -0.95, 1.18, 2.55);
  mirror((s) => box(g, 0.1, 0.1, 0.18, V.iron, s * 0.62, 0.72, 2.98));
  // Ersatzkettenglieder auf der Bugplatte
  for (let i = 0; i < 3; i++) spareTrack(g, 0.15, 1.0 + i * 0.1, 2.68 - i * 0.06, 0.48, 0.16, -1.05, 0, 0);
  // Motordeck: Luftgitter, Lüfterkappe, Getriebeluke am Heck
  cbox(g, 1.35, 0.06, 0.55, F.body, 0, 1.52, -1.0, 0, 0, 0, 0.02);
  for (let i = 0; i < 4; i++) box(g, 1.25, 0.02, 0.05, V.iron, 0, 1.56, -0.8 - i * 0.13);
  cbox(g, 1.5, 0.08, 0.5, F.body, 0, 1.5, -1.9, 0, 0, 0, 0.03);
  mirror((s) => cbox(g, 0.36, 0.05, 1.0, F.body, s * 0.92, 1.43, -1.6, 0, 0, s * 0.62, 0.01));
  cyl(g, 0.35, 0.35, 0.05, F.body, 0, 1.08, -2.76, PI / 2 - 0.85, 0, 0, 14);
  mirror((s) => { exhaust(g, s * 0.6, 0.95, -2.95, 0.18, 0.08, 'z'); });
  // Zusatztanks (Zylinder) an den Seiten / am Heck
  if (o.tanks === 'side') mirror((s) => { for (const z of [-0.6, -1.5]) cyl(g, 0.19, 0.19, 0.75, V.iron, s * 1.3, 1.32, z, PI / 2, 0, 0, 10); });
  else mirror((s) => { cyl(g, 0.19, 0.19, 0.85, V.iron, s * 1.33, 1.28, -1.95, PI / 2, 0, 0, 10); cyl(g, 0.17, 0.17, 0.75, V.iron, s * 0.5, 0.78, -3.12, 0, 0, PI / 2, 10); });
  // Baumstamm (Entgrabungsbalken), Werkzeugkasten, Ketten-Schmutzfänger
  cyl(g, 0.13, 0.14, 2.6, V.woodDark, 1.3, 1.08, -1.1, PI / 2, 0, 0, 7);
  // V5-OBJ: Gebrauchsspuren – Planenrolle und verschnürtes Bündel auf dem Heckdeck
  roll(g, F, -0.2, 1.66, -2.2, 1.45, 0.14); if (det(2)) cbox(g, 0.62, 0.13, 0.42, F.canvasDark, 0.5, 1.61, -1.45, 0, 0.25, 0.06, 0.05);
  mirror((s) => { cbox(g, 0.26, 0.22, 0.6, F.body, s * 1.32, 1.12, 0.6, 0, 0, 0, 0.03); box(g, 0.48, 0.04, 0.3, F.body, s * 1.22, 1.0, 2.75, -0.5, 0, 0); });
}
// T-34/76 Modell 1943 („Formotschka“): sechseckiger Gussturm mit zwei Rundluken („Micky-Maus-Ohren“)
function t34_76(side, type, ctx) {
  const { F, V, g } = start('SU', ctx);
  t34Chassis(g, F, V, { tanks: 'side' });
  const t = grp(g, 0, 1.5, 0.75);
  plate(t, F.body, { top: [[1.0, 0.55], [0.78, 0.72], [-0.95, 0.72], [-1.05, 0.6]], bot: [[1.05, 0], [-1.08, 0]], w: [[1.05, 0.62], [0.35, 1.02], [-0.55, 1.0], [-1.08, 0.72]], lean: 0.32, c: 0.1 });
  cast(t, F.body, { w: 0.75, zf: 0.6, zr: 0.6, h: 0.08, n: 3, v: 6, seg: 16, rings: 2 }, 0, 0.66, -0.1);
  mirror((s) => {
    hatchRound(t, F, 0.27, s * 0.4, 0.71, -0.35);
    box(t, 0.04, 0.04, 1.2, V.iron, s * 0.88, 0.45, -0.15); // Haltestangen
    periscope(t, s * 0.55, 0.72, 0.15);
  });
  const b = grp(t, 0, 0.38, 1.0);
  cbox(b, 0.62, 0.44, 0.32, F.body, 0, 0, 0.02, 0, 0, 0, 0.12); // Gussblende
  cbox(b, 0.22, 0.24, 0.5, F.body, 0, 0.02, 0.3, 0, 0, 0, 0.06);
  cyl(b, 0.022, 0.022, 0.3, V.iron, 0.25, 0.0, 0.25, PI / 2, 0, 0, 6);
  const end = gun(b, F.barrel, { len: 3.05, r: 0.052, rb: 0.08, brake: 'ring' }, 0.35);
  const muzzle = grp(b, 0, 0, end + 0.05);
  antennaW(g, 1.05, 1.45, 1.75, 2.2);
  mirror((s) => { insignia('SU', t, 0.18, s > 0 ? '+x' : '-x', s * 0.94, 0.38, 0.35); numerals(t, s > 0 ? '+x' : '-x', s * 0.93, 0.36, -0.45, 0.24, 3); });
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.4 }, F, ctx);
}
// T-34/85: großer Gussturm mit Kuppel, lange 85-mm-Kanone
function t34_85(side, type, ctx) {
  const { F, V, g } = start('SU', ctx);
  t34Chassis(g, F, V, { tanks: 'side' });
  const t = grp(g, 0, 1.5, 0.55);
  lathe(t, F.body, [[1.02, -0.03], [1.02, 0.06]], 20, 'y', 0, 0, 0);
  cast(t, F.body, { w: 1.08, zf: 1.12, zr: 1.3, h: 0.78, n: 2.9, v: 3.4, taper: 0.22, leanF: 0.25, seg: 26, rings: 6, flat: 0.35 }, 0, 0.05, 0);
  // Wangen an der Blende
  mirror((s) => cast(t, F.body, { w: 0.25, zf: 0.35, zr: 0.35, h: 0.5, n: 2, v: 2.4, seg: 12, rings: 4 }, s * 0.42, 0.12, 0.85));
  cupola(t, F, 0.32, 0.22, -0.42, 0.76, -0.45, 'su');
  hatchRound(t, F, 0.26, 0.45, 0.78, -0.35);
  mirror((s) => { lathe(t, F.body, [[0.16, 0], [0.14, 0.12], [0.001, 0.16]], 8, 'y', s * 0.15, 0.8, -0.9); box(t, 0.04, 0.04, 1.4, V.iron, s * 1.0, 0.5, -0.2); });
  periscope(t, 0.5, 0.8, 0.25);
  const b = grp(t, 0, 0.4, 1.12);
  cbox(b, 0.72, 0.5, 0.32, F.body, 0, 0, 0.0, 0, 0, 0, 0.13);
  lathe(b, F.body, [[0.001, 0.1], [0.17, 0.1], [0.16, 0.55], [0.12, 0.6]], 12, 'z', 0, 0, 0);
  cyl(b, 0.022, 0.022, 0.3, V.iron, 0.27, 0.0, 0.25, PI / 2, 0, 0, 6);
  const end = gun(b, F.barrel, { len: 4.35, r: 0.058, rb: 0.085, brake: 'ring', steps: [[1.4, 0.07]] }, 0.55);
  const muzzle = grp(b, 0, 0, end + 0.05);
  antennaW(t, 0.75, 0.6, -0.95, 2.4);
  mirror((s) => { numerals(t, s > 0 ? '+x' : '-x', s * 1.06, 0.38, -0.25, 0.26, 3); insignia('SU', t, 0.17, s > 0 ? '+x' : '-x', s * 1.05, 0.4, 0.55); });
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.72 }, F, ctx);
}
// KV-1 (1941, geschweißter Turm): senkrechte Seiten, breite Kettenabdeckungen mit Werkzeugkästen, 6 kleine Laufrollen
function kv1(side, type, ctx) {
  const { F, V, g } = start('SU', ctx);
  const wheels = []; for (let i = 0; i < 6; i++) wheels.push([2.0 - i * 0.8, 0.3]);
  mirror((s) => runGear(g, F, s, { x: 1.3, w: 0.68, t: 0.07, pitch: 0.16, wheels, style: 'dish', seg: 12, ww: 0.24, double: true, spr: [-2.95, 0.78, 0.34], idl: [2.95, 0.62, 0.32], ret: [[1.4, 1.05, 0.12], [0.0, 1.06, 0.12], [-1.4, 1.05, 0.12]] }));
  plate(g, F.mud, { top: [[3.15, 1.05], [-3.2, 1.05]], bot: [[3.15, 0.75], [2.75, 0.4], [-2.85, 0.4], [-3.2, 0.7]], w: 0.95, c: 0.02 });
  plate(g, F.body, { top: [[3.18, 1.22], [2.4, 1.68], [-2.6, 1.68], [-3.2, 1.35]], bot: [[3.18, 1.05], [-3.2, 1.05]], w: 1.08, c: 0.04 });
  mirror((s) => {
    fender(g, F.body, s, 1.3, 1.24, -0.05, 6.3, 0.75, 0.35, 0.3);
    cbox(g, 0.5, 0.3, 0.9, F.body, s * 1.32, 1.42, -1.6, 0, 0, 0, 0.03);
    cbox(g, 0.4, 0.26, 0.5, F.body, s * 1.35, 1.4, 1.2, 0, 0, 0, 0.03);
    cable(g, s * 1.1, 1.73, 0.2, 2.6);
  });
  // Fahrersichtblock + Bug-MG
  cbox(g, 0.38, 0.18, 0.12, F.body, -0.4, 1.55, 2.53, -0.55, 0, 0, 0.03);
  lathe(g, F.body, [[0.001, -0.08], [0.12, -0.04], [0.13, 0.05]], 10, 'z', 0.45, 1.5, 2.5, -0.55, 0, 0);
  headlamp(g, -0.85, 1.45, 2.75);
  cbox(g, 1.6, 0.06, 1.3, F.body, 0, 1.7, -1.8, 0, 0, 0, 0.02);
  for (let i = 0; i < 6; i++) box(g, 1.5, 0.02, 0.05, V.iron, 0, 1.74, -1.3 - i * 0.2);
  // Turm: Seitenplatten leicht geneigt, Heck mit Kugel-MG
  const t = grp(g, 0, 1.68, 0.35);
  plate(t, F.body, { top: [[1.05, 0.72], [0.95, 0.82], [-1.35, 0.82], [-1.45, 0.7]], bot: [[1.05, 0], [-1.45, 0]], w: [[1.05, 0.95], [-1.45, 0.88]], lean: 0.16, c: 0.05 });
  lathe(t, F.body, [[0.001, -0.06], [0.1, -0.03], [0.1, 0.05]], 10, 'z', 0, 0.42, -1.48, PI, 0, 0);
  hatchRound(t, F, 0.38, 0, 0.82, -0.35);
  periscope(t, -0.5, 0.82, 0.3); periscope(t, 0.5, 0.82, 0.3);
  const b = grp(t, 0, 0.36, 1.07);
  cbox(b, 0.6, 0.5, 0.28, F.body, 0, 0, 0.0, 0, 0, 0, 0.1);
  cbox(b, 0.26, 0.26, 0.45, F.body, 0, 0, 0.3, 0, 0, 0, 0.06);
  const end = gun(b, F.barrel, { len: 3.05, r: 0.052, rb: 0.08, brake: 'ring' }, 0.4);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => { numerals(t, s > 0 ? '+x' : '-x', s * 0.83, 0.4, -0.3, 0.26, 3); insignia('SU', t, 0.18, s > 0 ? '+x' : '-x', s * 0.85, 0.42, 0.55); });
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.75 }, F, ctx);
}
// IS-2 (1944): gegossene Bugpartie, langer Gussturm, 122-mm-Kanone mit großer Zweikammer-Mündungsbremse
function is2(side, type, ctx) {
  const { F, V, g } = start('SU', ctx);
  const wheels = []; for (let i = 0; i < 6; i++) wheels.push([2.05 - i * 0.8, 0.28]);
  mirror((s) => runGear(g, F, s, { x: 1.25, w: 0.65, t: 0.07, pitch: 0.16, wheels, style: 'dish', seg: 12, ww: 0.22, double: true, spr: [-3.0, 0.78, 0.33], idl: [2.95, 0.62, 0.3], ret: [[1.45, 1.03, 0.12], [0.05, 1.04, 0.12], [-1.35, 1.03, 0.12]] }));
  plate(g, F.mud, { top: [[3.1, 0.98], [-3.2, 1.02]], bot: [[3.1, 0.8], [2.8, 0.4], [-2.85, 0.4], [-3.2, 0.7]], w: 0.95, c: 0.02 });
  // gegossene, gerundete Bugpartie + Oberwanne
  plate(g, F.body, { top: [[3.15, 1.0], [2.0, 1.62], [-2.75, 1.62], [-3.2, 1.3]], bot: [[3.15, 0.96], [-3.2, 1.0]], w: 1.53, lean: 0.25, c: 0.08 });
  cast(g, F.body, { w: 1.2, zf: 0.9, zr: 0.9, h: 0.5, n: 3.5, v: 2.6, taper: 0.1, leanF: 0.8, seg: 18, rings: 4 }, 0, 0.98, 2.35);
  headlamp(g, -0.9, 1.3, 2.9); periscope(g, 0, 1.58, 2.15);
  mirror((s) => { fender(g, F.body, s, 1.26, 1.06, 0, 6.3, 0.7, 0.3, 0.2); cbox(g, 0.45, 0.32, 0.8, F.body, s * 1.28, 1.25, -0.7, 0, 0, 0, 0.03); });
  cbox(g, 1.6, 0.06, 1.3, F.body, 0, 1.64, -1.8, 0, 0, 0, 0.02);
  mirror((s) => { cyl(g, 0.2, 0.2, 0.95, V.iron, s * 1.3, 1.36, -2.0, PI / 2, 0, 0, 10); exhaust(g, s * 0.55, 1.1, -3.15, 0.18, 0.08, 'z'); });
  // Turm: langgestreckter Guss mit breiter Front
  const t = grp(g, 0, 1.62, 0.25);
  lathe(t, F.body, [[1.0, -0.03], [1.0, 0.06]], 20, 'y', 0, 0, 0);
  cast(t, F.body, { w: 1.12, zf: 1.15, zr: 1.45, h: 0.82, n: 2.5, v: 3.0, taper: 0.2, leanF: 0.2, seg: 26, rings: 6, flat: 0.3 }, 0, 0.05, -0.05);
  cupola(t, F, 0.33, 0.24, -0.45, 0.8, -0.35, 'su');
  hatchRound(t, F, 0.28, 0.45, 0.8, -0.3);
  mg(t, 0.45, 1.15, -0.35, 1.5, 'm2'); box(t, 0.05, 0.3, 0.05, V.iron, 0.45, 0.95, -0.42); // DSchK
  lathe(t, F.body, [[0.001, -0.06], [0.1, -0.03], [0.1, 0.05]], 10, 'z', 0, 0.42, -1.52, PI, 0, 0);
  const b = grp(t, 0, 0.4, 1.12);
  cast(b, F.body, { w: 0.62, zf: 0.3, zr: 0.25, h: 0.55, n: 3, v: 2.5, seg: 16, rings: 4 }, 0, -0.28, 0.1);
  lathe(b, F.body, [[0.001, 0.3], [0.2, 0.3], [0.19, 0.75], [0.14, 0.8]], 12, 'z', 0, 0, 0);
  const end = gun(b, F.barrel, { len: 4.9, r: 0.072, rb: 0.1, brake: 'de2', steps: [[1.2, 0.085]] }, 0.75);
  const muzzle = grp(b, 0, 0, end + 0.05);
  antennaW(t, 0.7, 0.6, -1.1, 2.4);
  mirror((s) => { numerals(t, s > 0 ? '+x' : '-x', s * 1.1, 0.38, -0.3, 0.26, 3); insignia('SU', t, 0.17, s > 0 ? '+x' : '-x', s * 1.1, 0.42, 0.5); });
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.75 }, F, ctx);
}
// SU-76M: leichtes Fahrgestell, offener Kampfraum hinten mit Schrägwänden
function su76(side, type, ctx) {
  const { F, V, g } = start('SU', ctx);
  const wheels = []; for (let i = 0; i < 6; i++) wheels.push([1.65 - i * 0.66, 0.27]);
  mirror((s) => runGear(g, F, s, { x: 1.08, w: 0.3, t: 0.06, pitch: 0.12, wheels, style: 'dish', seg: 12, ww: 0.2, double: true, spr: [2.25, 0.62, 0.27], idl: [-2.3, 0.52, 0.26], ret: [[1.2, 0.86, 0.1], [0, 0.88, 0.1], [-1.2, 0.86, 0.1]] }));
  plate(g, F.mud, { top: [[2.45, 0.9], [-2.45, 0.9]], bot: [[2.45, 0.6], [2.15, 0.36], [-2.2, 0.36], [-2.45, 0.6]], w: 0.92, c: 0.02 });
  plate(g, F.body, { top: [[2.45, 0.92], [1.5, 1.3], [0.2, 1.3]], bot: [[2.45, 0.88], [0.2, 0.88]], w: 1.22, lean: 0.2, c: 0.03 });
  // Kampfraum: Schrägwände, offen nach oben/hinten
  openTop(g, F, V, { zF: 0.55, zB: -2.35, y0: 0.9, y1: 1.85, w: 1.22, lean: 0.18, fl: 0.55, rear: 0.5 });
  mirror((s) => { fender(g, F.body, s, 1.08, 0.94, 0, 4.7, 0.36, 0.25, 0.2); cbox(g, 0.3, 0.2, 0.6, F.body, s * 1.1, 1.06, 1.0, 0, 0, 0, 0.03); });
  headlamp(g, -0.75, 1.15, 2.3); hatchRound(g, F, 0.22, 0.4, 1.3, 1.3);
  const t = grp(g, 0, 1.45, 0.2);
  const b = grp(t, 0, 0.0, 0.1);
  cbox(b, 0.65, 0.55, 0.22, F.body, 0, 0, 0, 0, 0, 0, 0.06);
  cyl(b, 0.07, 0.07, 1.0, V.iron, 0, -0.14, 0.45, PI / 2, 0, 0, 8);
  const end = gun(b, F.barrel, { len: 3.1, r: 0.05, rb: 0.075, brake: 'su' }, 0.15);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => numerals(g, s > 0 ? '+x' : '-x', s * 1.2, 1.5, -1.3, 0.24, 3));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.2 }, F, ctx);
}
// SU-100: T-34-Wanne mit hochgezogener Kasematte, Kommandantenkuppel rechts vorn
function su100(side, type, ctx) {
  const { F, V, g } = start('SU', ctx);
  t34Chassis(g, F, V, { tanks: 'side', noDriver: true, top: [[2.97, 0.84], [1.55, 1.5], [-2.3, 1.5], [-2.97, 0.98]] });
  // Kasematte: Fortsetzung der Bugplatte nach oben
  plate(g, F.body, { top: [[2.6, 1.15], [1.1, 2.22], [-0.85, 2.22], [-1.0, 2.05]], bot: [[2.6, 0.96], [-1.0, 0.96]], w: 1.36, lean: 0.5, c: 0.04 });
  cupola(g, F, 0.32, 0.2, 0.55, 2.22, -0.1, 'su');
  hatchRound(g, F, 0.26, -0.45, 2.22, -0.35);
  periscope(g, -0.5, 1.95, 1.4);
  antennaW(g, -0.75, 2.2, -0.75, 2.2);
  const t = grp(g, -0.15, 1.6, 1.55);
  const b = grp(t, 0, 0, 0.1);
  cast(b, F.body, { w: 0.42, zf: 0.35, zr: 0.2, h: 0.55, n: 2, v: 2.2, seg: 16, rings: 4 }, 0, -0.27, 0.05);
  lathe(b, F.body, [[0.001, 0.2], [0.18, 0.2], [0.17, 0.62], [0.13, 0.66]], 12, 'z', 0, 0, 0);
  const end = gun(b, F.barrel, { len: 5.0, r: 0.065, rb: 0.09, brake: 'ring', steps: [[1.3, 0.075]] }, 0.6);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => numerals(g, s > 0 ? '+x' : '-x', s * 1.12, 1.75, -0.2, 0.26, 3));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.45 }, F, ctx);
}

// =====================================================================================================
// Wehrmacht
// =====================================================================================================
// Panzer-IV-Laufwerk: 8 kleine Rollen in 4 Blattfeder-Drehgestellen, 4 Stützrollen, Treibrad vorn
function pz4Gear(g, F, nRet = 4) {
  const V = VX(), bz = [1.62, 0.58, -0.46, -1.5];
  const wheels = []; for (const z of bz) wheels.push([z + 0.27, 0.235], [z - 0.27, 0.235]);
  const ret = []; for (let i = 0; i < nRet; i++) ret.push([1.9 - i * (3.8 / (nRet - 1)), 0.94, 0.1]);
  mirror((s) => runGear(g, F, s, {
    x: 1.22, w: 0.4, t: 0.06, pitch: 0.12, wheels, style: 'dish', seg: 10, ww: 0.13, double: true,
    spr: [2.6, 0.74, 0.33], idl: [-2.72, 0.62, 0.3], ret,
    bogies: (gg, sg) => { for (const z of bz) { cbox(gg, 0.12, 0.18, 0.62, V.iron, sg * 1.0, 0.36, z, 0, 0, 0, 0.02); cbox(gg, 0.08, 0.06, 0.6, V.iron, sg * 1.02, 0.52, z, 0, 0, 0, 0.01); } },
  }));
}
// Schürzen (Seitenplatten an Haltern), einzelne Platten leicht versetzt
function skirts(g, F, s, x, y0, y1, z0, z1, n, bent = []) {
  const V = VX(), len = (z0 - z1) / n;
  for (let i = 0; i < n; i++) {
    if (bent.includes(i) && bent.includes(-1)) continue; // fehlende Platte
    const z = z0 - len * (i + 0.5), tilt = bent.includes(i) ? 0.12 : 0;
    cbox(g, 0.025, y1 - y0, len - 0.04, F.body, s * (x + tilt * 0.2), (y0 + y1) / 2, z, 0, 0, s * tilt, 0.008);
  }
  box(g, 0.04, 0.05, z0 - z1, V.iron, s * (x - 0.05), y1 - 0.03, (z0 + z1) / 2);
}
function pz4(side, type, ctx) {
  const { F, V, g } = start('DE', ctx, { zim: true });
  pz4Gear(g, F);
  // Unterwanne: Bugplatte senkrecht, Bugschräge
  plate(g, F.mud, { top: [[2.9, 1.0], [2.5, 1.12], [-2.92, 1.12]], bot: [[2.9, 0.65], [2.62, 0.42], [-2.72, 0.42], [-2.92, 0.62]], w: 0.98, c: 0.02 });
  // Aufbau: senkrechte Front- und Seitenplatten, flaches Deck
  plate(g, F.body, { top: [[2.42, 1.68], [-1.0, 1.68], [-1.05, 1.62], [-2.92, 1.6]], bot: [[2.42, 1.1], [-2.92, 1.1]], w: 1.12, c: 0.03 });
  // Kettenabdeckungen über ganze Länge mit Schmutzfänger
  mirror((s) => fender(g, F.body, s, 1.24, 1.1, -0.02, 5.85, 0.52, 0.45, 0.2));
  // Fahrersehklappe, Bug-MG (Kugelblende), Bosch-Scheinwerfer, Ersatzketten an der Bugplatte, Ersatzrollen
  cbox(g, 0.36, 0.15, 0.08, V.iron, -0.48, 1.45, 2.45, 0, 0, 0, 0.03);
  lathe(g, F.body, [[0.001, -0.06], [0.14, -0.03], [0.14, 0.06]], 10, 'z', 0.48, 1.42, 2.44);
  cyl(g, 0.022, 0.022, 0.28, V.iron, 0.48, 1.42, 2.6, PI / 2, 0, 0, 6);
  headlamp(g, -0.75, 1.25, 2.6, 0.1);
  for (let i = 0; i < 5; i++) spareTrack(g, -0.5 + i * 0.25, 0.85, 2.92, 0.38, 0.12, PI / 2, PI / 2, 0);
  mirror((s) => { lathe(g, F.mud, [[0.23, -0.07], [0.23, 0.07], [0.15, 0.08], [0.001, 0.08]], 10, 'z', s * 0.6, 1.25, 2.86); });
  // Deck: Werkzeug, Abschleppseil, Lüftergitter, Heck: großer Schalldämpfer
  cbox(g, 1.6, 0.05, 1.3, F.body, 0, 1.63, -2.0, 0, 0, 0, 0.01);
  mirror((s) => { tools(g, s * 0.98, 1.72, 0.9, 1.1); cable(g, s * 1.08, 1.17, -0.5, 2.4); });
  exhaust(g, 0.0, 1.0, -3.02, 0.9, 0.15, 'x'); exhaust(g, 0.55, 1.25, -3.02, 0.25, 0.05, 'z');
  jerrycan(g, 0.75, 1.78, -2.6, 0, VX().jerry); jerrycan(g, -0.75, 1.78, -2.6, 0, VX().jerry);
  antennaW(g, 0.92, 1.6, -2.55, 2.0);
  // Schürzen (Hülle) – eine Platte fehlt, eine verbogen
  mirror((s) => skirts(g, F, s, 1.52, 0.62, 1.42, 2.15, -2.45, 6, s > 0 ? [2] : [4, -1]));
  // Turm: geneigte Seitenplatten, Kuppel hinten mittig, Staukasten, Turmschürzen
  const t = grp(g, 0, 1.68, -0.05);
  plate(t, F.body, { top: [[0.98, 0.62], [0.88, 0.74], [-1.05, 0.74], [-1.12, 0.66]], bot: [[0.98, 0], [-1.12, 0]], w: [[0.98, 0.68], [0.55, 0.98], [-1.12, 0.92]], lean: 0.28, c: 0.04 });
  cupola(t, F, 0.34, 0.24, 0, 0.72, -0.75, 'de');
  mirror((s) => { hatchRound(t, F, 0.2, s * 0.62, 0.66, -0.15); periscope(t, s * 0.4, 0.72, 0.6); });
  cbox(t, 1.3, 0.48, 0.48, F.body, 0, 0.4, -1.38, 0, 0, 0, 0.05); // Gepäckkasten
  // Turmschürzen (Hufeisen aus drei Platten mit Lukentüren)
  mirror((s) => cbox(t, 0.025, 0.62, 1.7, F.body, s * 1.22, 0.38, -0.2, 0, s * 0.05, 0, 0.008));
  cbox(t, 2.45, 0.62, 0.025, F.body, 0, 0.38, -1.7, 0, 0, 0, 0.008);
  mirror((s) => { box(t, 0.2, 0.04, 0.04, V.iron, s * 1.1, 0.55, 0.3); box(t, 0.2, 0.04, 0.04, V.iron, s * 1.1, 0.55, -0.9); });
  const b = grp(t, 0, 0.34, 0.98);
  cbox(b, 0.62, 0.48, 0.24, F.body, 0, 0, 0.0, 0, 0, 0, 0.06);
  cbox(b, 0.24, 0.28, 0.3, F.body, 0, 0, 0.2, 0, 0, 0, 0.05);
  cyl(b, 0.022, 0.022, 0.25, V.iron, 0.22, 0.0, 0.2, PI / 2, 0, 0, 6);
  const end = gun(b, F.barrel, { len: 3.75, r: 0.05, rb: 0.075, brake: 'de2' }, 0.3);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => { numerals(t, s > 0 ? '+x' : '-x', s * 1.24, 0.38, -0.35, 0.26, 3); insignia('DE', g, 0.26, s > 0 ? '+x' : '-x', s * 1.54, 1.05, -1.0); });
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.68 }, F, ctx);
}
// Schachtellaufwerk (Tiger/Panther): große Scheibenrollen versetzt innen/außen
function interleaved(g, F, o) {
  const wheels = []; for (let i = 0; i < 8; i++) wheels.push([o.z0 - i * o.dz, o.r]);
  mirror((s) => runGear(g, F, s, { x: o.x, w: o.w, t: 0.08, pitch: 0.15, wheels, style: o.steel ? 'steel' : 'dish', seg: 14, ww: o.w * 0.34, interleave: true, spr: o.spr, idl: o.idl, ret: o.ret || [], sag: 0.04 }));
}
function panther(side, type, ctx) {
  const { F, V, g } = start('DE', ctx);
  interleaved(g, F, { z0: 2.25, dz: 0.66, r: 0.43, x: 1.32, w: 0.66, spr: [3.0, 0.8, 0.42], idl: [-3.05, 0.78, 0.37], ret: [[-2.55, 1.18, 0.1]] });
  // Unterwanne
  plate(g, F.mud, { top: [[3.38, 1.02], [-3.3, 1.2]], bot: [[3.38, 0.95], [2.85, 0.5], [-2.9, 0.5], [-3.3, 0.75]], w: 0.98, c: 0.02 });
  // Oberwanne: 55°-Bugplatte, 30°-Seiten, schräges Heck
  plate(g, F.body, { top: [[3.4, 1.0], [2.0, 1.86], [-2.85, 1.86], [-3.32, 1.25]], bot: [[3.4, 0.96], [2.9, 1.18], [-3.32, 1.18]], w: 1.64, lean: 0.55, c: 0.03 });
  periscope(g, -0.55, 1.83, 2.0); lathe(g, F.body, [[0.001, -0.08], [0.13, -0.04], [0.14, 0.05]], 10, 'z', 0.55, 1.62, 2.38, -1.0, 0, 0);
  cyl(g, 0.022, 0.022, 0.25, V.iron, 0.55, 1.68, 2.52, PI / 2 - 1.0, 0, 0, 6);
  headlamp(g, -1.0, 1.55, 2.4, 0.1);
  mirror((s) => {
    hatchRound(g, F, 0.24, s * 0.6, 1.86, 1.55);
    cable(g, s * 1.42, 1.42, -0.6, 2.6);
    tools(g, s * 1.3, 1.7, 0.4, 1.3);
    // Auspuffrohre senkrecht am Heck, Staukästen
    exhaust(g, s * 0.45, 1.6, -3.32, 0.75, 0.08, 'y');
    cbox(g, 0.55, 0.42, 0.3, F.body, s * 1.05, 1.42, -3.32, 0.3, 0, 0, 0.03);
  });
  // Motordeck: Lüftergitter
  for (const dx of [-0.55, 0.55]) { cyl(g, 0.3, 0.3, 0.05, V.iron, dx, 1.88, -1.9, 0, 0, 0, 12); cbox(g, 0.55, 0.05, 0.55, F.body, dx, 1.88, -2.5, 0, 0, 0, 0.01); }
  cbox(g, 0.5, 0.06, 0.8, F.body, 0, 1.88, -1.9, 0, 0, 0, 0.02);
  // Schürzen Ausf. G
  mirror((s) => skirts(g, F, s, 1.76, 0.85, 1.3, 2.6, -2.75, 5, s > 0 ? [] : [1]));
  // Turm: schmale geneigte Front, Seiten 25°, „Kinn“-Blende, Kuppel links hinten
  const t = grp(g, 0, 1.86, 0.3);
  plate(t, F.body, { top: [[1.0, 0.6], [0.72, 0.8], [-1.35, 0.8]], bot: [[1.02, 0], [-1.35, 0]], w: [[1.02, 0.72], [0.25, 1.05], [-1.35, 1.02]], lean: 0.42, c: 0.04 });
  cupola(t, F, 0.34, 0.26, -0.4, 0.78, -0.55, 'de');
  hatchRound(t, F, 0.26, 0.42, 0.8, -0.55);
  lathe(t, F.body, [[0.001, -0.04], [0.22, -0.02], [0.22, 0.03]], 12, 'z', 0, 0.42, -1.37, PI, 0, 0); // Ausstiegsluke
  mirror((s) => { for (let i = 0; i < 3; i++) spareTrack(t, s * 0.82, 0.42, 0.3 - i * 0.24, 0.2, 0.62, 0, 0, s * (PI / 2 - 0.42)); });
  antennaW(t, 0.6, 0.78, -1.15, 2.2);
  const b = grp(t, 0, 0.38, 1.02);
  lathe(b, F.body, [[0.36, -0.62], [0.38, -0.55], [0.38, 0.55], [0.36, 0.62]], 16, 'x', 0, 0, 0.02); // gewölbte Blende
  cbox(b, 1.15, 0.18, 0.3, F.body, 0, -0.32, 0.1, 0, 0, 0, 0.04); // „Kinn“
  lathe(b, F.body, [[0.001, 0.25], [0.16, 0.25], [0.15, 0.62], [0.1, 0.66]], 12, 'z', 0, 0, 0);
  cyl(b, 0.022, 0.022, 0.3, V.iron, 0.3, 0.05, 0.4, PI / 2, 0, 0, 6);
  const end = gun(b, F.barrel, { len: 5.3, r: 0.052, rb: 0.08, brake: 'de2', steps: [[2.2, 0.06]] }, 0.6);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => { numerals(t, s > 0 ? '+x' : '-x', s * 0.9, 0.42, -0.65, 0.28, 3); insignia('DE', g, 0.28, s > 0 ? '+x' : '-x', s * 1.78, 1.08, -1.6); });
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.99 }, F, ctx);
}
function tiger(side, type, ctx) {
  const { F, V, g } = start('DE', ctx);
  interleaved(g, F, { z0: 2.2, dz: 0.63, r: 0.4, x: 1.42, w: 0.72, spr: [2.78, 0.8, 0.42], idl: [-2.88, 0.74, 0.36] });
  // Unterwanne mit Bugplatte + fast waagerechtem Glacis
  plate(g, F.mud, { top: [[3.12, 1.14], [2.45, 1.22], [-3.05, 1.22]], bot: [[3.12, 0.7], [2.72, 0.48], [-2.75, 0.48], [-3.05, 0.72]], w: 1.05, c: 0.02 });
  // Aufbau: kastenförmig, senkrecht, über die Ketten verbreitert
  plate(g, F.body, { top: [[2.48, 1.92], [-2.95, 1.92], [-3.05, 1.86]], bot: [[2.48, 1.2], [-3.05, 1.2]], w: 1.8, c: 0.03 });
  // Bug-Kettenabdeckungen (vorne), Fahrersehklappe, Kugel-MG, 2 Scheinwerfer
  mirror((s) => { fender(g, F.body, s, 1.42, 1.22, 2.78, 0.65, 0.74, 0.25, 0.0); headlamp(g, s * 0.7, 1.36, 2.85, 0.1); });
  cbox(g, 0.42, 0.18, 0.1, V.iron, -0.62, 1.66, 2.5, 0, 0, 0, 0.03);
  lathe(g, F.body, [[0.001, -0.06], [0.16, -0.03], [0.16, 0.06]], 10, 'z', 0.65, 1.62, 2.5);
  cyl(g, 0.022, 0.022, 0.28, V.iron, 0.65, 1.62, 2.66, PI / 2, 0, 0, 6);
  // Deck: Lüfter, Werkzeug, Seil; Heck: Feifel-Luftfilter + hohe Auspufftöpfe mit Schutzblech
  cbox(g, 1.8, 0.05, 1.6, F.body, 0, 1.93, -2.15, 0, 0, 0, 0.01);
  for (const dx of [-0.6, 0.6]) cyl(g, 0.28, 0.28, 0.05, V.iron, dx, 1.95, -1.7, 0, 0, 0, 12);
  roll(g, F, 0.1, 2.07, -2.62, 1.5, 0.14); if (det(2)) cbox(g, 0.55, 0.14, 0.4, F.canvasDark, -0.55, 2.02, -2.25, 0, -0.2, -0.05, 0.05); // V5-OBJ: Plane/Gepäck am Heck
  mirror((s) => {
    tools(g, s * 1.55, 1.96, -0.2, 1.4);
    cable(g, s * 1.82, 1.6, -0.3, 2.9);
    exhaust(g, s * 0.5, 1.75, -3.12, 0.85, 0.1, 'y');
    cbox(g, 0.32, 0.14, 0.3, F.body, s * 0.5, 2.22, -3.12, 0, 0, 0, 0.02);
    cyl(g, 0.2, 0.2, 0.75, V.iron, s * 1.05, 1.5, -3.15, 0, 0, 0, 10);
  });
  // Turm: Hufeisen-Form mit senkrechten Seiten, flaches Dach, flache Front
  const t = grp(g, 0, 1.92, 0.1);
  cast(t, F.body, { w: 1.26, zf: 0.9, zr: 1.32, h: 0.84, n: 3.6, v: 9, taper: 0.03, seg: 28, rings: 5, flat: 0.08 }, 0, 0.04, -0.15);
  cbox(t, 2.0, 0.84, 0.22, F.body, 0, 0.44, 0.78, 0, 0, 0, 0.05); // Turmfront
  cupola(t, F, 0.36, 0.3, -0.55, 0.86, -0.4, 'de');
  hatchRound(t, F, 0.25, 0.55, 0.88, -0.25);
  mirror((s) => { for (let i = 0; i < 3; i++) cyl(t, 0.045, 0.045, 0.22, V.iron, s * (0.82 + i * 0.1), 0.95, 0.65 - i * 0.04, -0.7, s * 0.3, 0, 6); }); // Nebelwurfbecher
  mirror((s) => { for (let i = 0; i < 3; i++) spareTrack(t, s * 1.28, 0.45, -0.1 - i * 0.24, 0.2, 0.68, 0, 0, s * PI / 2); });
  cbox(t, 1.55, 0.5, 0.5, F.body, 0, 0.5, -1.6, 0, 0, 0, 0.05); // „Rommelkiste“
  antennaW(t, 0.0, 0.88, -1.2, 2.0);
  const b = grp(t, 0, 0.42, 0.98);
  cbox(b, 1.42, 0.76, 0.25, F.body, 0, 0, 0.05, 0, 0, 0, 0.1); // Walzblende
  lathe(b, F.body, [[0.001, 0.15], [0.19, 0.15], [0.18, 0.5], [0.12, 0.56]], 12, 'z', 0, 0, 0);
  cyl(b, 0.022, 0.022, 0.25, V.iron, 0.4, 0.05, 0.3, PI / 2, 0, 0, 6);
  const end = gun(b, F.barrel, { len: 5.15, r: 0.062, rb: 0.09, brake: 'de2', steps: [[1.6, 0.072]] }, 0.5);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => { numerals(t, s > 0 ? '+x' : '-x', s * 1.27, 0.48, -0.75, 0.3, 3); insignia('DE', g, 0.32, s > 0 ? '+x' : '-x', s * 1.81, 1.55, -1.8); });
  insignia('DE', g, 0.24, '-z', 0.0, 1.6, -3.06);
  return done({ root: g, turret: t, barrel: b, muzzle, height: 3.0 }, F, ctx);
}
// Panzer-III-Laufwerk (StuG): 6 Rollen, 3 Stützrollen
function pz3Gear(g, F) {
  const wheels = []; for (let i = 0; i < 6; i++) wheels.push([1.72 - i * 0.7, 0.26]);
  mirror((s) => runGear(g, F, s, { x: 1.22, w: 0.4, t: 0.06, pitch: 0.12, wheels, style: 'dish', seg: 12, ww: 0.13, double: true, spr: [2.45, 0.74, 0.32], idl: [-2.6, 0.62, 0.3], ret: [[1.4, 0.95, 0.1], [0.05, 0.96, 0.1], [-1.3, 0.95, 0.1]] }));
}
function stug(side, type, ctx) {
  const { F, V, g } = start('DE', ctx, { zim: true });
  pz3Gear(g, F);
  plate(g, F.mud, { top: [[2.75, 0.98], [2.4, 1.18], [-2.75, 1.18]], bot: [[2.75, 0.62], [2.5, 0.4], [-2.6, 0.4], [-2.75, 0.6]], w: 0.98, c: 0.02 });
  // Wannenoberteil + Motordeck
  plate(g, F.body, { top: [[2.4, 1.2], [-1.0, 1.3], [-2.75, 1.32]], bot: [[2.4, 1.1], [-2.75, 1.1]], w: 1.1, c: 0.02 });
  // Kasematte mit Seitenkästen
  plate(g, F.body, { top: [[2.05, 1.42], [1.55, 2.12], [-0.7, 2.12], [-0.9, 1.98]], bot: [[2.1, 1.15], [-0.9, 1.15]], w: 1.4, lean: 0.25, c: 0.03 });
  mirror((s) => fender(g, F.body, s, 1.24, 1.12, -0.05, 5.4, 0.5, 0.45, 0.2));
  cupola(g, F, 0.3, 0.2, -0.55, 2.12, -0.25, 'de');
  // Ladeschützen-MG mit Schild
  cbox(g, 0.55, 0.36, 0.03, F.body, 0.5, 2.32, 0.2, -0.2, 0, 0, 0.01);
  mg(g, 0.5, 2.38, 0.3, 1.1, 'mg');
  periscope(g, -0.25, 2.12, 0.75);
  mirror((s) => { tools(g, s * 1.05, 1.36, -1.7, 1.1); });
  cbox(g, 1.6, 0.05, 1.2, F.body, 0, 1.34, -1.9, 0, 0, 0, 0.01);
  exhaust(g, 0, 0.95, -2.85, 0.8, 0.13, 'x');
  for (let i = 0; i < 4; i++) spareTrack(g, -0.6 + i * 0.4, 1.02, 2.62, 0.38, 0.12, -0.6, PI / 2, 0);
  mirror((s) => skirts(g, F, s, 1.55, 0.62, 1.4, 2.0, -2.3, 5, s > 0 ? [3] : []));
  // Geschützblende: „Saukopf“ (gegossen, kegelig)
  const t = grp(g, 0.1, 1.68, 1.85);
  const b = grp(t, 0, 0, 0);
  cast(b, F.body, { w: 0.34, zf: 0.42, zr: 0.1, h: 0.62, n: 1.8, v: 2.0, seg: 16, rings: 5 }, 0, -0.3, 0.1);
  const end = gun(b, F.barrel, { len: 3.65, r: 0.05, rb: 0.075, brake: 'de2' }, 0.35);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => insignia('DE', g, 0.26, s > 0 ? '+x' : '-x', s * 1.57, 1.0, -0.4));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.2 }, F, ctx);
}
function hetzer(side, type, ctx) {
  const { F, V, g } = start('DE', ctx);
  const wheels = [[1.4, 0.39], [0.6, 0.39], [-0.2, 0.39], [-1.0, 0.39]];
  mirror((s) => runGear(g, F, s, { x: 1.08, w: 0.34, t: 0.06, pitch: 0.11, wheels, style: 'dish', seg: 14, ww: 0.12, double: true, spr: [2.12, 0.66, 0.3], idl: [-2.08, 0.55, 0.27], ret: [[0.2, 0.98, 0.09]] }));
  // Ganzer Panzerkörper aus Schrägplatten (oben und unten eingezogene Seiten)
  plate(g, F.body, { top: [[2.42, 0.75], [0.6, 1.88], [-1.65, 1.88], [-2.35, 1.48]], bot: [[2.42, 0.68], [2.1, 0.38], [-2.1, 0.38], [-2.35, 0.6]], w: 0.86, mid: [0.42, 0.5], wt: [[2.4, 1.0], [0.6, 0.78], [-2.35, 0.82]], c: 0.03 });
  mirror((s) => { fender(g, F.body, s, 1.12, 0.98, 0.05, 4.4, 0.3, 0.35, 0.2); skirts(g, F, s, 1.36, 0.55, 1.05, 1.9, -2.0, 4, []); });
  periscope(g, -0.45, 1.6, 1.25);
  cupola(g, F, 0.22, 0.08, -0.5, 1.88, -0.1, 'su');
  hatchRound(g, F, 0.24, 0.45, 1.88, -0.4);
  mg(g, 0.0, 2.05, 0.1, 1.0, 'mg'); cbox(g, 0.3, 0.2, 0.25, V.iron, 0.0, 1.95, -0.05, 0, 0, 0, 0.03);
  exhaust(g, 0, 1.25, -2.4, 0.7, 0.11, 'x');
  mirror((s) => tools(g, s * 0.82, 1.88, -0.9, 1.0));
  const t = grp(g, 0.32, 1.28, 1.45);
  const b = grp(t, 0, 0, 0);
  cast(b, F.body, { w: 0.3, zf: 0.4, zr: 0.1, h: 0.55, n: 1.8, v: 2.0, seg: 16, rings: 5 }, 0, -0.27, 0.1);
  const end = gun(b, F.barrel, { len: 3.4, r: 0.048, rb: 0.07, brake: 'ring' }, 0.35);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => insignia('DE', g, 0.24, s > 0 ? '+x' : '-x', s * 1.38, 0.82, -0.9));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.1 }, F, ctx);
}
function jagdpz4(side, type, ctx) {
  const { F, V, g } = start('DE', ctx);
  pz4Gear(g, F, 3);
  plate(g, F.mud, { top: [[2.92, 0.95], [-2.92, 1.12]], bot: [[2.92, 0.9], [2.6, 0.42], [-2.72, 0.42], [-2.92, 0.62]], w: 0.98, c: 0.02 });
  // Spitzbug + niedrige Kasematte mit schrägen Platten
  plate(g, F.body, { top: [[2.95, 0.92], [1.05, 1.95], [-1.1, 1.95], [-1.3, 1.6], [-2.92, 1.55]], bot: [[2.95, 0.88], [-2.92, 1.08]], w: 1.4, lean: 0.4, c: 0.03 });
  mirror((s) => fender(g, F.body, s, 1.22, 1.06, -0.02, 5.85, 0.5, 0.45, 0.2));
  cupola(g, F, 0.22, 0.08, -0.5, 1.95, -0.4, 'su'); hatchRound(g, F, 0.24, 0.5, 1.95, -0.45);
  mg(g, 0.55, 1.75, 1.25, 0.9, 'mg');
  periscope(g, -0.55, 1.8, 0.95); periscope(g, 0.2, 1.95, 0.35);
  exhaust(g, 0, 1.0, -3.02, 0.9, 0.14, 'x');
  cbox(g, 1.6, 0.05, 1.2, F.body, 0, 1.58, -2.1, 0, 0, 0, 0.01);
  mirror((s) => { skirts(g, F, s, 1.55, 0.65, 1.38, 2.2, -2.4, 5, s > 0 ? [0] : []); tools(g, s * 1.0, 1.62, -1.6, 1.0); });
  const t = grp(g, -0.12, 1.42, 1.62);
  const b = grp(t, 0, 0, 0);
  cast(b, F.body, { w: 0.34, zf: 0.45, zr: 0.1, h: 0.62, n: 1.8, v: 2.0, seg: 16, rings: 5 }, 0, -0.3, 0.12);
  const end = gun(b, F.barrel, { len: 5.2, r: 0.05, rb: 0.075, brake: 'ring', steps: [[2.0, 0.058]] }, 0.4);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => insignia('DE', g, 0.26, s > 0 ? '+x' : '-x', s * 1.57, 1.0, -1.3));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.0 }, F, ctx);
}
function wespe(side, type, ctx) {
  const { F, V, g } = start('DE', ctx);
  const wheels = []; for (let i = 0; i < 5; i++) wheels.push([1.45 - i * 0.74, 0.3]);
  mirror((s) => runGear(g, F, s, { x: 1.02, w: 0.3, t: 0.06, pitch: 0.11, wheels, style: 'dish', seg: 12, ww: 0.13, double: true, spr: [2.05, 0.62, 0.28], idl: [-2.22, 0.55, 0.26], ret: [[1.3, 0.92, 0.09], [0.2, 0.93, 0.09], [-0.9, 0.92, 0.09], [-1.8, 0.88, 0.09]] }));
  plate(g, F.mud, { top: [[2.3, 0.9], [-2.35, 0.95]], bot: [[2.3, 0.6], [2.05, 0.38], [-2.1, 0.38], [-2.35, 0.6]], w: 0.85, c: 0.02 });
  plate(g, F.body, { top: [[2.32, 0.95], [1.4, 1.3], [0.4, 1.32]], bot: [[2.32, 0.9], [0.4, 0.9]], w: 1.0, c: 0.03 });
  // offener Kampfraum hinten (dünne Schrägwände)
  openTop(g, F, V, { zF: 0.55, zB: -2.3, y0: 0.92, y1: 2.0, w: 1.12, lean: 0.12, fl: 0.45, rear: 0.7 });
  mirror((s) => fender(g, F.body, s, 1.02, 0.96, 0, 4.6, 0.36, 0.3, 0.2));
  headlamp(g, -0.6, 1.2, 2.1); cbox(g, 0.42, 0.22, 0.4, F.body, -0.35, 1.38, 1.25, 0, 0, 0, 0.04);
  roll(g, F, 0, 2.12, -2.2, 1.6, 0.13);
  const t = grp(g, 0, 1.6, -0.5);
  cbox(t, 0.8, 0.35, 1.0, V.iron, 0, 0.1, -0.2, 0, 0, 0, 0.04);
  cbox(t, 1.6, 0.55, 0.04, F.body, 0, 0.55, 0.75, -0.15, 0, 0, 0.01); // Schutzschild
  const b = grp(t, 0, 0.45, 0.2);
  b.rotation.x = -0.12;
  cbox(b, 0.42, 0.42, 1.0, V.iron, 0, 0, -0.05, 0, 0, 0, 0.05);
  cyl(b, 0.08, 0.08, 0.9, V.iron, 0, 0.2, 0.4, PI / 2, 0, 0, 8);
  const end = gun(b, F.barrel, { len: 2.95, r: 0.072, rb: 0.1, brake: 'de2' }, 0.4);
  const muzzle = grp(b, 0, 0, end + 0.05);
  mirror((s) => insignia('DE', g, 0.26, s > 0 ? '+x' : '-x', s * 1.12, 1.45, -1.4));
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.3 }, F, ctx);
}

// =====================================================================================================
// V6-B: Bergepanzer aus den Kampfwagen-Wannen – Turm (bzw. beim M32 nur die Kanone) entfernt, offener Aufbau mit Bohlen,
// A-Bock-Kran über dem Bug mit Haken, Seilwinde, Abschleppseile und (Bergepanther) Erdsporn am Heck.
// =====================================================================================================
function beam(g, mat, a, b, r) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz);
  const m = cyl(g, r, r, L, mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 0, 0, 0, 6);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / L, dy / L, dz / L));
  return m;
}
const arv = (base, fac, o) => (side, type, ctx) => {
  const r = base(side, type, ctx);
  const g = r.root, x = X(), lod = ctx && ctx.quality === 'lod';
  const F = vm(fac, ctx?.season, { quality: ctx?.quality });
  const V = VX();
  if (o.keepTurret) { if (r.barrel?.parent) r.barrel.parent.remove(r.barrel); }
  else if (r.turret?.parent) r.turret.parent.remove(r.turret);
  const { y, zf, zr, w } = o;
  if (!o.keepTurret) {
    // offener Aufbau: Seiten-, Front- und Heckwand, Bohlenboden, Werkzeugkisten
    const zc = o.zc ?? 0.1, L = o.boxL ?? 2.2;
    for (const sx of [-1, 1]) box(g, 0.06, 0.7, L, F.body, sx * w * 0.62, y + 0.35, zc);
    box(g, w * 1.24, 0.7, 0.06, F.body, 0, y + 0.35, zc + L / 2); box(g, w * 1.24, 0.45, 0.06, F.body, 0, y + 0.22, zc - L / 2);
    if (!lod) { box(g, w * 1.2, 0.04, L - 0.1, x.wood, 0, y + 0.04, zc); for (const sx of [-1, 1]) box(g, 0.5, 0.35, 0.8, x.wood, sx * w * 0.35, y + 0.2, zc - 0.4); }
  }
  // A-Bock-Kran über dem Bug (zwei Holme, Kopf über der Bugkante), Haken am Seil
  const ky = o.keepTurret ? y + 0.9 : y, apex = [0, y + (o.keepTurret ? 3.0 : 2.5), zf + 0.5];
  for (const sx of [-1, 1]) beam(g, V.iron || x.steel, [sx * w * 0.7, ky, zf - (o.keepTurret ? 1.6 : 0.9)], apex, 0.07);
  if (!lod) {
    beam(g, x.black, apex, [0, apex[1] - 1.4, apex[2]], 0.018);
    box(g, 0.16, 0.22, 0.08, x.steel, 0, apex[1] - 1.5, apex[2]);
    beam(g, x.black, apex, [0, y + 0.3, zr * 0.2], 0.02); // Zugseil zur Winde
    cyl(g, 0.22, 0.22, w * 0.9, x.steel, 0, y + 0.28, zr * 0.2, 0, 0, Math.PI / 2, 10); // Seilwinde
    for (const sx of [-1, 1]) cyl(g, 0.28, 0.28, 0.1, x.black, sx * (w + 0.06), y - 0.35, zr * 0.4, 0, 0, Math.PI / 2, 10); // Seilrollen an den Seiten
  }
  if (o.spade) { box(g, w * 1.7, 0.9, 0.12, F.body, 0, 0.75, zr - 0.35, -0.55, 0, 0); for (const sx of [-1, 1]) beam(g, x.steel, [sx * w * 0.6, y - 0.2, zr + 0.2], [sx * w * 0.7, 0.9, zr - 0.3], 0.06); }
  const muzzle = new THREE.Object3D(); g.add(muzzle);
  return { root: g, turret: null, barrel: null, muzzle, height: o.keepTurret ? r.height : r.height - 0.4 };
};

export const TANK_MODELS = {
  ww2_sherman: shermanBase({ cast: true, len: 2.6, r: 0.055, brake: 'ring' }),
  ww2_sherman76: shermanBase({ hvss: true, t23: true, cupola: true, len: 3.95, r: 0.055, brake: 'us', steps: [[0.9, 0.065]], mantletW: 0.86 }),
  ww2_m10: m10,
  ww2_m7: priest,
  ww2_firefly: firefly,
  ww2_cromwell: cromwell,
  ww2_churchill: churchill,
  ww2_t34_76: t34_76,
  ww2_t34_85: t34_85,
  ww2_kv1: kv1,
  ww2_is2: is2,
  ww2_su76: su76,
  ww2_su100: su100,
  ww2_pz4: pz4,
  ww2_panther: panther,
  ww2_tiger: tiger,
  ww2_stug3: stug,
  ww2_hetzer: hetzer,
  ww2_jagdpz4: jagdpz4,
  ww2_wespe: wespe,
  // V6-B: Bergepanzer je Fraktion
  ww2_bergepanther: arv(panther, 'DE', { y: 1.86, zf: 2.0, zr: -3.2, w: 1.64, zc: 0.0, boxL: 2.6, spade: true }),
  ww2_m32: arv(shermanBase({ cast: false, len: 2.6, r: 0.055, brake: 'ring' }), 'US', { y: 1.86, zf: 1.5, zr: -2.5, w: 1.24, keepTurret: true }),
  ww2_churchill_arv: arv(churchill, 'UK', { y: 1.72, zf: 2.6, zr: -3.2, w: 1.36, zc: 0.4, boxL: 2.4 }),
  ww2_t34t: arv(t34_76, 'SU', { y: 1.5, zf: 1.75, zr: -2.8, w: 1.5, zc: 0.6, boxL: 2.0 }),
};

// WK2: gezogene Geschütze (Pak, Flak, Haubitzen, Nebelwerfer) – V4-VEH-B: realistische Formen.
// Drehteil = turret (Oberlafette mit Schild), Rohr = barrel (Höhenrichtung), Mündungspunkt = muzzle.
import { THREE, add, box, cyl, insignia } from './kit.js';
import { vm, VX, plate, cast, lathe, cbox, gun, roadWheel, lodFrom, finishV } from './vkit.js';

const PI = Math.PI;
const mirror = (fn) => { for (const s of [-1, 1]) fn(s); };
function start(fac, ctx) { return { F: vm(fac, ctx.season, { quality: ctx.quality }), V: VX(), g: new THREE.Group() }; }
function grp(parent, x, y, z) { const t = new THREE.Group(); t.position.set(x, y, z); parent.add(t); return t; }
function done(r, F, ctx) { return finishV(r, F, ctx); }

// Spreizlafette: zwei Holme (Kastenträger, nach hinten verjüngt) mit Sporn; Räder (Stahlscheibe + Gummi oder Speichen)
function carriage(g, F, V, o) {
  const { wr, wx, trail, spread } = o;
  mirror((s) => {
    roadWheel(g, F, wr, o.ww || 0.16, s * wx, wr, 0, s, o.wheel || 'dish', 14);
    cyl(g, 0.07, 0.07, 0.25, V.iron, s * (wx - 0.18), wr, 0, 0, 0, PI / 2, 6);
    // Holm
    const a = Math.atan2(spread * 0.5, trail), L = Math.hypot(trail, spread * 0.5);
    const h = grp(g, s * 0.18, wr - 0.05, -0.15); h.rotation.y = PI - s * a;
    plate(h, F.body, { top: [[0, 0.1], [L, -0.02 - (wr - 0.25) * 0.85]], bot: [[0, -0.12], [L, -0.12 - (wr - 0.25) * 0.85]], w: [[0, 0.1], [L, 0.06]], c: 0.02 });
    // Sporn + Handgriff
    cbox(h, 0.36, 0.22, 0.06, F.mud, 0, -0.1 - (wr - 0.25) * 0.85 - 0.08, L - 0.05, 0.4, 0, 0, 0.01);
    box(h, 0.03, 0.03, 0.3, V.iron, 0.12, 0.02 - (wr - 0.25) * 0.85, L - 0.35);
  });
  cbox(g, wx * 2 - 0.3, 0.14, 0.18, F.body, 0, wr, 0, 0, 0, 0, 0.03); // Achse
  cbox(g, 0.5, 0.2, 0.55, F.body, 0, wr + 0.05, -0.1, 0, 0, 0, 0.04); // Unterlafette
}
// Schild: Hauptplatte (optional geknickt/mit Wellen-Oberkante) + Unterschild
function shield(t, F, V, o) {
  const { sw, sh, sy, sz } = o;
  if (o.vee) { // Pak 40: zwei Platten, leicht gepfeilt, mit Stufen-Oberkante
    mirror((s) => {
      const p = grp(t, s * sw / 4, sy, sz); p.rotation.y = s * -0.22;
      plate(p, F.body, { top: [[0.02, sh * 0.5], [-0.02, sh * 0.5]], bot: [[0.02, -sh * 0.5], [-0.02, -sh * 0.5]], w: sw / 4, c: 0.004 });
      cbox(p, sw / 4, 0.12, 0.04, F.body, s * sw / 8, sh * 0.5 + 0.04, 0, 0, 0, 0, 0.01);
    });
  } else {
    cbox(t, sw, sh, 0.04, F.body, 0, sy, sz, -0.08, 0, 0, 0.01);
    if (o.slant) mirror((s) => cbox(t, sw * 0.22, 0.22, 0.04, F.body, s * sw * 0.39, sy + sh / 2 + 0.06, sz - 0.02, -0.08, 0, s * 0.5, 0.01));
    if (o.wings) mirror((s) => cbox(t, 0.04, sh * 0.8, 0.45, F.body, s * sw / 2, sy - 0.05, sz - 0.2, 0, s * 0.35, 0, 0.01));
  }
  if (o.lower) cbox(t, o.lower[0], o.lower[1], 0.04, F.body, 0, o.lower[2], sz + 0.06, 0.1, 0, 0, 0.01);
}
function atGun(fac, o) {
  return (side, type, ctx) => {
    const { F, V, g } = start(fac, ctx);
    carriage(g, F, V, o);
    const t = grp(g, 0, o.wr + 0.15, 0);
    cyl(t, 0.18, 0.22, 0.16, V.iron, 0, 0.02, 0, 0, 0, 0, 10);
    shield(t, F, V, o);
    // Oberlafette, Richtaufsatz, Richträder
    mirror((s) => cbox(t, 0.05, 0.42, 0.75, F.body, s * 0.2, 0.25, -0.05, 0, 0, 0, 0.015));
    cyl(t, 0.08, 0.08, 0.08, V.iron, -0.32, 0.25, -0.35, 0, 0, PI / 2, 10);
    cbox(t, 0.06, 0.14, 0.24, V.iron, -0.24, 0.6, 0.0, 0, 0, 0, 0.01);
    const b = grp(t, 0, o.by || 0.36, 0.1);
    if (o.pitch) b.rotation.x = o.pitch;
    // Wiege + Rohrrücklauf + Verschluss
    cbox(b, 0.26, 0.26, o.cradle || 1.1, F.body, 0, 0, 0.1, 0, 0, 0, 0.03);
    cyl(b, o.recR || 0.07, o.recR || 0.07, (o.cradle || 1.1) * 0.9, F.body, 0, o.recY ?? -0.18, 0.15, PI / 2, 0, 0, 8);
    if (o.recY2) cyl(b, 0.06, 0.06, (o.cradle || 1.1) * 0.85, F.body, 0, o.recY2, 0.15, PI / 2, 0, 0, 8);
    cbox(b, 0.22, 0.24, 0.35, V.iron, 0, 0, -0.55, 0, 0, 0, 0.03);
    const end = gun(b, F.barrel, { len: o.len, r: o.r, rb: o.r * 1.5, brake: o.brake, steps: o.steps || [] }, 0.35);
    const muzzle = grp(b, 0, 0, end + 0.05);
    if (o.extra) o.extra(g, t, b, F, V);
    if (o.mark) insignia(fac, g, o.mark, 'top', 0, o.wr + 0.16, -0.5);
    return done({ root: g, turret: t, barrel: b, muzzle, height: o.height || 1.5 }, F, ctx);
  };
}
const pak40 = atGun('DE', { wr: 0.4, wx: 0.86, trail: 2.4, spread: 1.6, sw: 1.9, sh: 0.72, sy: 0.4, sz: 0.38, vee: true, lower: [1.3, 0.35, -0.2], r: 0.05, len: 3.3, brake: 'de2', height: 1.25, by: 0.32 });
const pdr6 = atGun('UK', { wr: 0.4, wx: 0.82, trail: 2.3, spread: 1.4, sw: 1.55, sh: 0.95, sy: 0.55, sz: 0.4, wings: true, lower: [1.2, 0.35, -0.15], r: 0.042, len: 2.85, brake: 'ring', height: 1.3, wheel: 'disc' });
const m1_57 = atGun('US', { wr: 0.42, wx: 0.82, trail: 2.4, spread: 1.4, sw: 1.55, sh: 0.95, sy: 0.55, sz: 0.4, wings: true, lower: [1.2, 0.35, -0.15], r: 0.042, len: 3.0, brake: 'ring', height: 1.3, wheel: 'disc' });
const zis3 = atGun('SU', { wr: 0.42, wx: 0.88, trail: 2.6, spread: 1.7, sw: 1.55, sh: 0.85, sy: 0.5, sz: 0.42, slant: true, lower: [1.1, 0.4, -0.18], r: 0.048, len: 3.0, brake: 'su', height: 1.37 });
// Haubitzen: große Räder, Rohrbremse unter dem Rohr, Vorholer darüber, kurzes Schild
const m101 = atGun('US', { wr: 0.5, wx: 1.0, trail: 3.1, spread: 2.0, sw: 1.7, sh: 0.72, sy: 0.6, sz: 0.45, wings: false, r: 0.07, len: 2.3, brake: 'ring', cradle: 1.5, recR: 0.09, recY: -0.2, recY2: 0.18, pitch: -0.12, height: 1.75, by: 0.45, wheel: 'tire', ww: 0.24 });
const lefh18 = atGun('DE', { wr: 0.62, wx: 0.98, trail: 3.2, spread: 2.0, sw: 1.8, sh: 0.82, sy: 0.6, sz: 0.4, slant: true, r: 0.072, len: 2.6, brake: 'ring', cradle: 1.4, recR: 0.08, recY: -0.2, recY2: 0.18, pitch: -0.12, height: 1.85, by: 0.45, wheel: 'dish', ww: 0.16 });

// Flak auf Kreuzlafette (8,8-cm-Flak 36): Plattform mit vier Auslegern, Sockel, Wiege mit Vorholer über dem Rohr
function flak88(side, type, ctx) {
  const { F, V, g } = start('DE', ctx);
  for (let i = 0; i < 4; i++) {
    const long = i % 2 === 0, a = i * PI / 2, L = long ? 2.6 : 2.1, h = grp(g, 0, 0.3, 0); h.rotation.y = a;
    plate(h, F.body, { top: [[0.4, 0.18], [L, 0.05]], bot: [[0.4, -0.14], [L, -0.12]], w: [[0.4, 0.18], [L, 0.1]], c: 0.02 });
    lathe(h, V.iron, [[0.13, -0.3], [0.13, -0.26], [0.05, -0.2], [0.05, 0.12], [0.07, 0.16], [0.001, 0.17]], 8, 'y', 0, 0, L - 0.1); // Stellspindel
    cbox(h, 0.36, 0.04, 0.36, V.iron, 0, -0.28, L - 0.1, 0, 0, 0, 0.01);
  }
  cbox(g, 1.3, 0.22, 1.3, F.body, 0, 0.38, 0, 0, PI / 4, 0, 0.05);
  lathe(g, F.body, [[0.48, 0.45], [0.42, 0.62], [0.36, 0.95], [0.4, 1.0], [0.001, 1.02]], 14, 'y', 0, 0, 0);
  const t = grp(g, 0, 1.0, 0);
  cyl(t, 0.42, 0.42, 0.1, V.iron, 0, 0.05, 0, 0, 0, 0, 14);
  mirror((s) => {
    cbox(t, 0.08, 0.95, 0.9, F.body, s * 0.32, 0.48, -0.05, 0, 0, 0, 0.02); // Oberlafettenwangen
    cyl(t, 0.11, 0.11, 0.9, F.body, s * 0.42, 0.55, -0.35, 0.5, 0, 0, 8); // Ausgleicher
    box(t, 0.36, 0.06, 0.3, V.iron, s * 0.55, 0.62, 0.1); // Richtsitze
  });
  // Schild (Kastenform mit Seitenwangen)
  cbox(t, 2.1, 1.1, 0.04, F.body, 0, 0.85, 0.75, -0.05, 0, 0, 0.012);
  mirror((s) => cbox(t, 0.04, 0.9, 0.6, F.body, s * 1.05, 0.8, 0.5, 0, s * 0.45, 0, 0.012));
  const b = grp(t, 0, 0.95, 0.15);
  b.rotation.x = -0.12;
  cbox(b, 0.32, 0.36, 2.3, F.body, 0, 0, -0.15, 0, 0, 0, 0.04);
  cyl(b, 0.1, 0.1, 1.9, F.body, 0, 0.26, 0.05, PI / 2, 0, 0, 10); // Vorholer
  cbox(b, 0.34, 0.34, 0.5, V.iron, 0, -0.02, -1.3, 0, 0, 0, 0.03); // Verschluss
  const end = gun(b, F.barrel, { len: 4.5, r: 0.058, rb: 0.09, brake: 'ring', steps: [[1.4, 0.07], [3.0, 0.064]] }, 0.9);
  const muzzle = grp(b, 0, 0, end + 0.05);
  insignia('DE', g, 0.26, 'top', 0.0, 0.5, -0.9);
  return done({ root: g, turret: t, barrel: b, muzzle, height: 2.4 }, F, ctx);
}
// Leichte Flak: Dreibein/Vierbein-Plattform, Wiege mit Ladestreifen oben, kegeliger Feuerdämpfer
function lightFlak(fac, o) {
  return (side, type, ctx) => {
    const { F, V, g } = start(fac, ctx);
    const n = o.legs || 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + (n === 3 ? 0 : PI / 4), h = grp(g, 0, 0.32, 0); h.rotation.y = a;
      plate(h, F.body, { top: [[0.3, 0.1], [o.arm, 0.0]], bot: [[0.3, -0.1], [o.arm, -0.1]], w: [[0.3, 0.12], [o.arm, 0.07]], c: 0.015 });
      lathe(h, V.iron, [[0.12, -0.32], [0.12, -0.28], [0.04, -0.22], [0.04, 0.05], [0.001, 0.06]], 8, 'y', 0, 0, o.arm - 0.08);
    }
    if (o.wheels) mirror((s) => roadWheel(g, F, 0.38, 0.18, s * 0.95, 0.38, -0.2, s, 'tire', 12));
    lathe(g, F.body, [[0.42, 0.3], [0.32, 0.45], [0.28, 0.7], [0.001, 0.72]], 12, 'y', 0, 0, 0);
    const t = grp(g, 0, 0.72, 0);
    cyl(t, 0.32, 0.32, 0.08, V.iron, 0, 0.04, 0, 0, 0, 0, 12);
    mirror((s) => { cbox(t, 0.06, 0.6, 0.6, F.body, s * 0.2, 0.32, 0, 0, 0, 0, 0.015); box(t, 0.3, 0.05, 0.3, V.leather, s * 0.55, 0.35, -0.3); cyl(t, 0.03, 0.03, 0.4, V.iron, s * 0.55, 0.15, -0.3, 0, 0, 0, 5); });
    if (o.shield) { cbox(t, 1.3, 0.7, 0.03, F.body, 0, 0.55, 0.55, -0.1, 0, 0, 0.01); mirror((s) => cbox(t, 0.03, 0.6, 0.4, F.body, s * 0.65, 0.5, 0.4, 0, s * 0.4, 0, 0.01)); }
    const b = grp(t, 0, 0.55, 0.0);
    b.rotation.x = o.pitch;
    cbox(b, 0.2, 0.28, 1.0, F.body, 0, 0, -0.1, 0, 0, 0, 0.03);
    cbox(b, 0.12, 0.3, 0.32, V.brass, 0, 0.28, -0.25, 0, 0, 0, 0.01); // Ladestreifen
    for (const sx of [0.25, -0.25]) { lathe(b, V.iron, [[0.1, 0], [0.12, 0], [0.12, 0.02], [0.1, 0.02], [0.1, 0]], 10, 'z', sx, 0.25, 0.1); box(b, 0.02, 0.02, 0.2, V.iron, sx, 0.13, 0.1); } // Ringvisier
    const end = gun(b, F.barrel, { len: o.len, r: o.r, rb: o.r * 1.6, brake: o.flash ? 'us' : 'ring', steps: [[0.3, o.r * 1.3]] }, 0.35);
    const muzzle = grp(b, 0, 0, end + 0.05);
    insignia(fac, g, 0.22, 'top', 0, 0.44, -0.75);
    return done({ root: g, turret: t, barrel: b, muzzle, height: 1.9 }, F, ctx);
  };
}
const flak37 = lightFlak('DE', { legs: 3, arm: 1.7, shield: true, r: 0.034, len: 2.0, pitch: -0.5 });
const bofors = (fac) => lightFlak(fac, { legs: 4, arm: 1.75, wheels: true, r: 0.038, len: 2.35, pitch: -0.5, flash: true });
const k61 = lightFlak('SU', { legs: 4, arm: 1.7, wheels: true, r: 0.036, len: 2.3, pitch: -0.5, flash: true });

// Nebelwerfer 41: sechs 15-cm-Rohre im Sechseck, Pak-36-Lafette
function nebelwerfer(side, type, ctx) {
  const { F, V, g } = start('DE', ctx);
  carriage(g, F, V, { wr: 0.4, wx: 0.78, trail: 2.0, spread: 1.1, wheel: 'dish' });
  const t = grp(g, 0, 0.62, 0);
  cyl(t, 0.16, 0.2, 0.14, V.iron, 0, 0.0, 0, 0, 0, 0, 10);
  mirror((s) => cbox(t, 0.05, 0.5, 0.4, F.body, s * 0.12, 0.25, 0, 0, 0, 0, 0.01));
  const b = grp(t, 0, 0.5, 0);
  b.rotation.x = -0.5;
  for (let i = 0; i < 6; i++) {
    const a = i * PI / 3 + PI / 6, x = Math.cos(a) * 0.3, y = Math.sin(a) * 0.3;
    lathe(b, F.body, [[0.08, -0.65], [0.09, -0.6], [0.09, 0.62], [0.08, 0.68], [0.065, 0.68], [0.065, 0.5]], 9, 'z', x, y, 0.1);
  }
  for (const z of [-0.45, 0.1, 0.62]) lathe(b, F.body, [[0.36, -0.03], [0.4, 0.0], [0.4, 0.04], [0.36, 0.06]], 6, 'z', 0, 0, z);
  cbox(b, 0.08, 0.08, 0.6, V.iron, 0, 0, -0.75, 0, 0, 0, 0.01);
  const muzzle = grp(b, 0, 0, 0.85);
  insignia('DE', g, 0.24, 'top', 0, 0.48, -0.8);
  return done({ root: g, turret: t, barrel: b, muzzle, height: 1.6 }, F, ctx);
}

export const GUN_MODELS = {
  ww2_pak40: pak40, ww2_6pdr: pdr6, ww2_us_57mm: m1_57, ww2_zis3: zis3, ww2_m101: m101, ww2_lefh18: lefh18,
  ww2_flak88: flak88, ww2_flak37: flak37, ww2_bofors_us: bofors('US'), ww2_bofors_uk: bofors('UK'), ww2_61k: k61,
  ww2_nebelwerfer: nebelwerfer,
};

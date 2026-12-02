// WK2: Flugzeuge, Landungsboot, Panzerzug, Feldbefestigungen
import { K, THREE, add, box, cyl, cylG, sphG, wheel, fm, X, profGeo, dome, insignia, numerals, tube, mkBarrel, mkMuzzle, once } from './kit.js';
import { vm, VX, plate, cast, lathe, cbox, gun, roadWheel, hatchRound, cupola, headlamp, antennaW, lodFrom, tiltGeo, finishV } from './vkit.js';
import { fortModel } from '../../game/fortworks.js'; // V5-EMAEL
import * as HM from '../../game/models/handmade.js'; // V5-OBJ: handgemachte Feldbefestigungen
const PI = Math.PI;

// ---------------- Flugzeuge ----------------
function plane(fac, o) {
  return (side, type, ctx) => {
    const M = ctx.M, F = fm(fac, ctx.season), x = X(), g = new THREE.Group();
    const top = o.top || F.body, belly = o.belly || x.rlmBelly;
    const rotors = [];
    const R = o.r, L = o.len;
    // Rumpf (Spitze +z)
    cyl(g, R, R * 0.25, L, top, 0, 0, 0, PI / 2, 0, 0, 10);
    cyl(g, R * 0.95, R * 0.4, L * 0.5, belly, 0, -R * 0.15, -L * 0.1, PI / 2, 0, 0, 10).scale.set(1, 1, 0.8);
    // Bug
    if (o.nose === 'radial') { cyl(g, R * 1.1, R * 1.1, 0.9, M.darkMetal, 0, 0, L / 2 + 0.2, PI / 2, 0, 0, 12); add(g, sphG(R * 0.35, 8, 6), top, 0, 0, L / 2 + 0.8); }
    else if (o.nose === 'inline') { add(g, sphG(R, 10, 8), top, 0, 0, L / 2).scale.set(0.9, 0.9, 1.5); if (o.chin) box(g, R * 1.5, R * 0.9, 1.4, M.darkMetal, 0, -R * 0.8, L / 2 - 0.3); }
    else if (o.nose === 'cub') { box(g, R * 1.6, R * 1.5, 1.4, top, 0, 0, L / 2); }
    // Flügel
    const wy = o.wingY, wz = o.wingZ || 0.3, S = o.span, C = o.chord;
    if (o.gull) {
      for (const s of [-1, 1]) {
        box(g, S * 0.28, 0.12, C, top, s * S * 0.17, wy - 0.15, wz, 0, 0, s * -0.22);
        box(g, S * 0.24, 0.1, C * 0.8, top, s * S * 0.38, wy - 0.1, wz, 0, 0, s * 0.2);
      }
    } else box(g, S, 0.12, C, top, 0, wy, wz);
    if (o.biplane) { box(g, S * 0.95, 0.1, C, top, 0, wy + 1.4, wz); for (const s of [-1, 1]) for (const dx of [0.35, 0.85]) box(g, 0.05, 1.4, 0.05, M.darkMetal, s * S * 0.5 * dx, wy + 0.7, wz, 0, 0, s * -0.05); }
    if (o.strut) for (const s of [-1, 1]) box(g, 0.06, 1.5, 0.06, M.darkMetal, s * S * 0.2, wy - 0.7, wz, 0, 0, s * 0.5);
    // Leitwerk
    box(g, S * 0.36, 0.08, C * 0.55, top, 0, R * 0.1, -L / 2 + 0.6);
    box(g, 0.08, R * 2.2, C * 0.7, top, 0, R * 1.0, -L / 2 + 0.5, -0.25, 0, 0);
    // Kabine
    if (o.canopy) { const c = add(g, sphG(R * 0.75, 10, 8), M.glass, 0, R * 0.85, o.canopy); c.scale.set(0.9, 0.8, 1.9); }
    if (o.cabin) box(g, R * 1.7, R * 1.0, 2.0, M.glass, 0, R * 0.2, o.cabin);
    // Fahrwerk
    if (o.gear) {
      const gx = o.gearX || S * 0.18;
      for (const s of [-1, 1]) {
        box(g, 0.1, R * 1.4, 0.1, M.darkMetal, s * gx, -R * 1.2, wz + 0.2);
        if (o.spats) box(g, 0.3, R * 1.5, 1.2, top, s * gx, -R * 1.6, wz + 0.2); else cyl(g, R * 0.5, R * 0.5, 0.18, M.rubber, s * gx, -R * 2.0, wz + 0.2, 0, 0, PI / 2, 10);
      }
      cyl(g, 0.15, 0.15, 0.1, M.rubber, 0, -R * 0.9, -L / 2 + 0.5, 0, 0, PI / 2, 8);
    }
    // Triebwerke / Propeller
    const engines = o.engines || [{ x: 0, z: L / 2 + 0.9 }];
    for (const e of engines) {
      if (e.x) { cyl(g, R * 0.55, R * 0.45, 2.2, M.darkMetal, e.x, wy - 0.1, e.z - 0.6, PI / 2, 0, 0, 10); }
      const p = add(g, cylG(o.propR, o.propR, 0.03, 16), M.rotor, e.x, e.x ? wy - 0.1 : 0, e.z, PI / 2, 0, 0, false);
      p.userData.noWreck = true; rotors.push(p);
      add(g, sphG(0.2, 8, 6), M.darkMetal, e.x, e.x ? wy - 0.1 : 0, e.z + 0.1);
    }
    if (o.bomb) cyl(g, 0.22, 0.22, 1.6, M.darkMetal, 0, -R * 1.3, 0.3, PI / 2, 0, 0, 8);
    if (o.rockets) for (const s of [-1, 1]) for (const dx of [0.3, 0.55]) cyl(g, 0.07, 0.07, 1.1, M.darkMetal, s * S * dx, wy - 0.25, wz + 0.5, PI / 2, 0, 0, 6);
    if (o.guns) for (const s of [-1, 1]) cyl(g, 0.04, 0.04, 1.2, M.gunMetal, s * S * 0.3, wy, wz + 0.9, PI / 2, 0, 0, 5);
    // Hoheitszeichen
    for (const s of [-1, 1]) insignia(fac, g, o.mark || R * 0.9, s > 0 ? '+x' : '-x', s * (R * 0.92), 0.1, -L * 0.28);
    insignia(fac, g, (o.mark || R * 0.9) * 1.2, 'top', S * 0.32, wy + 0.07, wz);
    insignia(fac, g, (o.mark || R * 0.9) * 1.2, 'top', -S * 0.32, wy + 0.07, wz);
    if (fac === 'SU') for (const s of [-1, 1]) numerals(g, s > 0 ? '+x' : '-x', s * (R * 0.5), 0.2, -L * 0.42, 0.3, 2);
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, L / 2); g.add(muzzle);
    g.scale.setScalar(o.scale || 0.8);
    return { root: g, muzzle, height: 2, rotors };
  };
}
const AIR_MODELS = {
  ww2_l4: plane('US', { len: 6.4, r: 0.45, span: 10.5, chord: 1.5, wingY: 0.9, strut: true, nose: 'cub', cabin: 0.3, gear: true, propR: 0.9, top: X().cub, belly: X().cub, engines: [{ x: 0, z: 3.7 }], gearX: 0.6 }),
  ww2_auster: plane('UK', { len: 6.8, r: 0.45, span: 11, chord: 1.5, wingY: 0.9, strut: true, nose: 'cub', cabin: 0.3, gear: true, propR: 0.9, engines: [{ x: 0, z: 3.9 }], gearX: 0.6 }),
  ww2_po2: plane('SU', { len: 6.5, r: 0.4, span: 8.2, chord: 1.4, wingY: 0.1, biplane: true, nose: 'radial', gear: true, propR: 0.95, engines: [{ x: 0, z: 3.7 }], gearX: 0.7, canopy: 0.1 }),
  ww2_storch: plane('DE', { len: 6.6, r: 0.5, span: 10.8, chord: 1.6, wingY: 0.95, strut: true, nose: 'inline', cabin: 0.4, gear: true, propR: 0.95, engines: [{ x: 0, z: 4.0 }], gearX: 0.7 }),
  ww2_p47: plane('US', { len: 11, r: 0.85, span: 12.4, chord: 2.6, wingY: -0.2, nose: 'radial', canopy: 0.6, gear: true, propR: 1.9, engines: [{ x: 0, z: 6.4 }], bomb: true, guns: true, belly: X().sky }),
  ww2_typhoon: plane('UK', { len: 9.7, r: 0.7, span: 12.6, chord: 2.3, wingY: -0.2, nose: 'inline', chin: true, canopy: 0.5, gear: true, propR: 1.7, engines: [{ x: 0, z: 5.7 }], rockets: true, belly: X().sky }),
  ww2_il2: plane('SU', { len: 11.6, r: 0.8, span: 14.6, chord: 3.0, wingY: -0.25, nose: 'inline', chin: true, canopy: 0.1, gear: true, propR: 1.75, engines: [{ x: 0, z: 6.5 }], rockets: true, guns: true, belly: X().sky }),
  ww2_ju87: plane('DE', { len: 11, r: 0.75, span: 13.8, chord: 2.6, wingY: -0.1, nose: 'inline', gull: true, canopy: 0.5, gear: true, spats: true, propR: 1.6, engines: [{ x: 0, z: 6.1 }], bomb: true, belly: X().sky }),
  ww2_c47: plane('US', { len: 14.5, r: 1.2, span: 20, chord: 3.4, wingY: -0.3, nose: 'inline', canopy: 0.5, gear: true, propR: 1.7, engines: [{ x: 4.5, z: 3.5 }, { x: -4.5, z: 3.5 }], belly: X().sky, scale: 0.85 }),
  ww2_dakota: plane('UK', { len: 14.5, r: 1.2, span: 20, chord: 3.4, wingY: -0.3, nose: 'inline', canopy: 0.5, gear: true, propR: 1.7, engines: [{ x: 4.5, z: 3.5 }, { x: -4.5, z: 3.5 }], belly: X().sky, scale: 0.85 }),
  ww2_ju52: plane('DE', { len: 13.5, r: 1.2, span: 20.5, chord: 3.4, wingY: -0.4, nose: 'radial', canopy: 0.6, gear: true, spats: true, propR: 1.6, engines: [{ x: 0, z: 7.6 }, { x: 4.8, z: 3.0 }, { x: -4.8, z: 3.0 }], belly: X().rlm, scale: 0.85 }),
};

// ---------------- LCVP (Higgins-Boot) – V4-VEH-B ----------------
const navy = () => once('v4navy', () => ({
  hull: new THREE.MeshStandardMaterial({ color: 0x5b6670, roughness: 0.7, metalness: 0.25 }),
  hullDark: new THREE.MeshStandardMaterial({ color: 0x3f474e, roughness: 0.8, metalness: 0.2 }),
  ply: new THREE.MeshStandardMaterial({ color: 0x6d7378, roughness: 0.85 }),
  boot: new THREE.MeshStandardMaterial({ color: 0x2b2f2c, roughness: 0.9 }),
}));
function lcvp(side, type, ctx) {
  const N = navy(), V = VX(), g = new THREE.Group();
  // Rumpf: flacher Boden, senkrechte Seiten, abgeschrägter Bug unter der Rampe
  plate(g, N.hull, { top: [[3.6, 1.45], [-4.0, 1.45]], bot: [[3.6, 0.55], [3.1, 0.05], [-3.6, 0.0], [-4.0, 0.35]], w: [[3.6, 1.42], [-3.4, 1.5], [-4.0, 1.25]], c: 0.05 });
  add(g, K.boxG(2.9, 0.03, 7.8), N.boot, 0, 0.42, -0.2);
  // Laderaum (offen): dunkler Boden + Innenwände, Poller
  cbox(g, 2.5, 0.04, 6.0, N.hullDark, 0, 1.47, 0.2, 0, 0, 0, 0.01);
  for (const sx of [-1, 1]) { cbox(g, 0.08, 0.5, 6.4, N.ply, sx * 1.42, 1.72, -0.1, 0, 0, 0, 0.01); for (let i = 0; i < 4; i++) box(g, 0.1, 0.06, 0.1, V.iron, sx * 1.42, 2.0, 2.4 - i * 1.5); }
  // Bugrampe (Stahl mit Querrippen), hochgeklappt
  const ramp = new THREE.Group(); ramp.position.set(0, 0.95, 3.6); ramp.rotation.x = -0.18; g.add(ramp);
  cbox(ramp, 2.6, 1.35, 0.08, N.hull, 0, 0.67, 0, 0, 0, 0, 0.02);
  for (let i = 0; i < 4; i++) box(ramp, 2.5, 0.06, 0.06, N.hullDark, 0, 0.2 + i * 0.33, 0.06);
  for (const sx of [-1, 1]) cbox(ramp, 0.1, 1.35, 0.3, N.hull, sx * 1.3, 0.67, -0.12, 0, 0, 0, 0.02);
  // Steuerstand mit Panzerplatten hinten, zwei MG-Ringe
  cbox(g, 2.9, 0.55, 1.0, N.hull, 0, 1.75, -3.45, 0, 0, 0, 0.04);
  for (const sx of [-0.85, 0.85]) cbox(g, 0.7, 0.45, 0.05, N.hullDark, sx, 2.25, -3.0, -0.1, 0, 0, 0.01);
  lathe(g, V.iron, [[0.45, 0], [0.47, 0.3]], 14, 'y', -0.9, 2.02, -3.5);
  const t = new THREE.Group(); t.position.set(0.9, 2.35, -3.4); g.add(t);
  lathe(t, V.iron, [[0.45, -0.33], [0.47, 0.0]], 14, 'y', 0, 0, 0);
  const barrel = new THREE.Group(); barrel.position.set(0, 0.2, 0.15); t.add(barrel);
  cbox(barrel, 0.08, 0.12, 0.45, V.iron, 0, 0, -0.1, 0, 0, 0, 0.015);
  const end = gun(barrel, V.iron, { len: 0.75, r: 0.022, rb: 0.032, brake: 'ring', seg: 6 }, 0.1);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, end + 0.05); barrel.add(muzzle);
  numerals(g, '+x', 1.52, 1.1, -1.0, 0.3, 2); numerals(g, '-x', -1.52, 1.1, -1.0, 0.3, 2);
  const r = { root: g, turret: t, barrel, muzzle, height: 2.6 };
  return finishV(r, { body: N.hull, barrel: V.iron }, ctx);
}

// ---------------- Panzerzug – V4-VEH-B ----------------
function trainMats(fac) {
  return once('v4train' + fac, () => ({
    paint: new THREE.MeshStandardMaterial({ color: fac === 'DE' ? 0x3d4042 : 0x3e4a33, roughness: 0.75, metalness: 0.3 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.6, metalness: 0.5 }),
    red: new THREE.MeshStandardMaterial({ color: 0x6e1d16, roughness: 0.7, metalness: 0.3 }),
    coal: new THREE.MeshStandardMaterial({ color: 0x151412, roughness: 1 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x4a4a47, roughness: 0.9 }),
    planks: new THREE.MeshStandardMaterial({ color: fac === 'DE' ? 0x6a3f2c : 0x5a4a33, roughness: 0.9 }),
  }));
}
// Untergestell mit Pufferbohle, Puffern und zwei Achsen
function railBase(g, T, V, L) {
  cbox(g, 2.6, 0.32, L, T.black, 0, 1.0, 0, 0, 0, 0, 0.02);
  for (const sz of [-1, 1]) {
    cbox(g, 2.8, 0.3, 0.12, T.red, 0, 1.0, sz * (L / 2 + 0.05), 0, 0, 0, 0.02);
    for (const sx of [-0.85, 0.85]) lathe(g, V.iron, [[0.12, 0], [0.12, 0.25], [0.2, 0.27], [0.2, 0.32]], 8, 'z', sx, 1.0, sz * (L / 2 + 0.1), sz > 0 ? 0 : PI, 0, 0);
  }
  for (const z of [-L * 0.3, L * 0.3]) for (const sx of [-1, 1]) { roadWheel(g, { body: T.black, mud: T.black }, 0.45, 0.14, sx * 0.75, 0.45, z, sx, 'steel', 12); cbox(g, 0.12, 0.3, 0.7, T.black, sx * 0.92, 0.62, z, 0, 0, 0, 0.02); }
}
function trainCar(fac, kind) {
  return (side, type, ctx) => {
    const F = vm(fac, ctx.season, { quality: ctx.quality }), V = VX(), T = trainMats(fac), x = X(), g = new THREE.Group();
    let turret = null, barrel = null, muzzle = new THREE.Object3D(), h = 3.6;
    if (kind === 'loco') {
      const L = 10.4;
      cbox(g, 2.4, 0.35, L, T.black, 0, 1.05, 0, 0, 0, 0, 0.02);
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 4; i++) roadWheel(g, { body: T.red, mud: T.red }, 0.7, 0.14, sx * 0.78, 0.7, 2.6 - i * 1.45, sx, 'spoke', 14);
        roadWheel(g, { body: T.red, mud: T.red }, 0.45, 0.12, sx * 0.78, 0.45, 4.3, sx, 'steel', 10);
        box(g, 0.05, 0.12, 4.6, V.worn, sx * 0.92, 0.65, 0.4);
        cyl(g, 0.3, 0.3, 0.9, T.black, sx * 0.95, 1.1, 3.7, PI / 2, 0, 0, 10);
        cbox(g, 0.45, 0.06, 8.8, T.black, sx * 1.2, 1.32, 0.2, 0, 0, 0, 0.01);
        if (fac === 'DE') cbox(g, 0.04, 1.2, 1.2, T.paint, sx * 1.22, 2.4, 4.3, 0, 0, 0, 0.01); // Windleitbleche
      }
      // Kessel, Rauchkammer, Schornstein, Dampf- und Sanddom
      lathe(g, x.boiler, [[0.001, -0.6], [0.88, -0.6], [0.9, -0.5], [0.9, 4.75], [0.85, 4.85], [0.001, 4.85]], 18, 'z', 0, 2.1, 0);
      lathe(g, x.boiler, [[0.34, 0], [0.3, 0.6], [0.36, 0.7], [0.001, 0.72]], 10, 'y', 0, 2.85, 4.0);
      lathe(g, T.black, [[0.42, 0], [0.38, 0.3], [0.2, 0.45], [0.001, 0.48]], 12, 'y', 0, 2.88, 2.2);
      lathe(g, T.black, [[0.36, 0], [0.32, 0.25], [0.15, 0.38], [0.001, 0.4]], 12, 'y', 0, 2.88, 1.0);
      // Führerhaus + Tender mit Kohle
      plate(g, T.paint, { top: [[0.45, 3.4], [-1.6, 3.4]], bot: [[0.45, 1.25], [-1.6, 1.25]], w: 1.35, c: 0.06 });
      cbox(g, 2.9, 0.12, 2.3, T.paint, 0, 3.48, -0.55, 0, 0, 0, 0.04);
      for (const sx of [-1, 1]) box(g, 0.04, 0.6, 0.7, V.glass, sx * 1.36, 2.8, -0.3);
      plate(g, T.paint, { top: [[-1.75, 2.75], [-5.1, 2.75]], bot: [[-1.75, 1.25], [-5.1, 1.25]], w: 1.3, c: 0.05 });
      cbox(g, 2.3, 0.35, 3.0, T.coal, 0, 2.85, -3.0, 0, 0, 0, 0.12);
      for (const sx of [-1, 1]) for (const z of [-2.5, -4.3]) roadWheel(g, { body: T.black, mud: T.black }, 0.45, 0.12, sx * 0.78, 0.45, z, sx, 'steel', 10);
      headlamp(g, 0, 2.95, 4.95, 0.12); headlamp(g, 0.8, 1.45, 5.15, 0.1); headlamp(g, -0.8, 1.45, 5.15, 0.1);
      insignia(fac, g, 0.4, '+x', 1.32, 2.0, -3.4); insignia(fac, g, 0.4, '-x', -1.32, 2.0, -3.4);
    } else if (kind === 'wagon') {
      railBase(g, T, V, 8.8);
      add(g, tiltGeo(2.7, 2.1, 2.14, 8.4), T.planks, 0, 1.15, 0);
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 9; i++) box(g, 0.05, 2.1, 0.08, T.black, sx * 1.36, 2.2, -4.1 + i * 1.025);
        box(g, 0.05, 0.08, 8.4, T.black, sx * 1.37, 1.6, 0); box(g, 0.05, 0.08, 8.4, T.black, sx * 1.37, 2.8, 0);
        cbox(g, 0.06, 1.95, 1.8, T.planks, sx * 1.39, 2.2, 0, 0, 0, 0, 0.01);
      }
      add(g, tiltGeo(2.85, 0.04, 0.36, 8.6), T.roof, 0, 3.27, 0);
      insignia(fac, g, 0.42, '+x', 1.43, 2.4, 2.5); insignia(fac, g, 0.42, '-x', -1.43, 2.4, 2.5);
    } else if (kind === 'flak') {
      railBase(g, T, V, 9);
      plate(g, F.body, { top: [[4.5, 1.95], [-4.5, 1.95]], bot: [[4.5, 1.15], [-4.5, 1.15]], w: 1.35, lean: -0.12, c: 0.02 });
      cbox(g, 2.6, 0.04, 8.6, F.dark, 0, 1.96, 0, 0, 0, 0, 0.01);
      for (let i = 0; i < 6; i++) cbox(g, 0.5, 0.3, 0.7, V.wood, (i % 2 ? 0.85 : -0.85), 2.13, -3.2 + i * 1.3, 0, 0, 0, 0.03);
      turret = new THREE.Group(); turret.position.set(0, 1.98, 0.5); g.add(turret);
      lathe(turret, F.body, [[0.6, 0], [0.55, 0.25], [0.001, 0.27]], 14, 'y', 0, 0, 0);
      for (const sx of [-1, 1]) { cbox(turret, 0.06, 0.6, 0.6, F.body, sx * 0.2, 0.5, 0, 0, 0, 0, 0.015); box(turret, 0.3, 0.05, 0.3, V.leather, sx * 0.55, 0.5, -0.3); }
      cbox(turret, 1.3, 0.65, 0.03, F.body, 0, 0.75, 0.6, -0.1, 0, 0, 0.01);
      barrel = new THREE.Group(); barrel.position.set(0, 0.75, 0.1); barrel.rotation.x = -0.4; turret.add(barrel);
      cbox(barrel, 0.2, 0.26, 0.95, F.body, 0, 0, -0.05, 0, 0, 0, 0.03);
      cbox(barrel, 0.12, 0.3, 0.3, V.brass, 0, 0.27, -0.2, 0, 0, 0, 0.01);
      const end = gun(barrel, F.barrel, { len: 2.1, r: 0.036, rb: 0.055, brake: 'us' }, 0.35);
      muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, end + 0.05); barrel.add(muzzle);
      insignia(fac, g, 0.4, '+x', 1.47, 1.55, -2.2); insignia(fac, g, 0.4, '-x', -1.47, 1.55, -2.2);
      h = 3;
    } else { // Panzerwagen mit Panzerturm
      railBase(g, T, V, 9);
      plate(g, F.body, { top: [[4.5, 2.4], [3.8, 3.2], [-3.8, 3.2], [-4.5, 2.4]], bot: [[4.5, 1.15], [-4.5, 1.15]], w: 1.2, mid: [0.35, 0.18], wt: 1.05, c: 0.03 });
      for (const sx of [-1, 1]) for (const z of [-2.6, 2.6]) { cbox(g, 0.1, 0.32, 0.6, F.dark, sx * 1.33, 2.45, z, 0, 0, 0, 0.02); lathe(g, V.iron, [[0.001, -0.05], [0.08, -0.02], [0.08, 0.05]], 8, 'x', sx * 1.4, 2.45, z); }
      for (const sx of [-1, 1]) cbox(g, 0.04, 0.5, 8.0, F.mud, sx * 1.4, 1.2, 0, 0, 0, 0, 0.01);
      hatchRound(g, F, 0.3, 0, 3.2, -2.6);
      antennaW(g, 0.8, 3.2, -3.4, 2.2);
      turret = new THREE.Group(); turret.position.set(0, 3.2, 1.4); g.add(turret);
      if (fac === 'SU') {
        cast(turret, F.body, { w: 1.0, zf: 1.0, zr: 1.15, h: 0.7, n: 2.8, v: 3.2, taper: 0.2, leanF: 0.2, seg: 22, rings: 5, flat: 0.3 }, 0, 0.04, 0);
        cupola(turret, F, 0.28, 0.2, -0.4, 0.7, -0.4, 'su');
      } else {
        plate(turret, F.body, { top: [[0.95, 0.6], [0.85, 0.72], [-1.0, 0.72]], bot: [[0.95, 0], [-1.0, 0]], w: [[0.95, 0.66], [0.5, 0.92], [-1.0, 0.88]], lean: 0.26, c: 0.04 });
        cupola(turret, F, 0.3, 0.22, 0, 0.7, -0.7, 'de');
      }
      barrel = new THREE.Group(); barrel.position.set(0, 0.35, fac === 'SU' ? 1.0 : 0.95); turret.add(barrel);
      cbox(barrel, 0.6, 0.45, 0.25, F.body, 0, 0, 0, 0, 0, 0, 0.08);
      const end = gun(barrel, F.barrel, { len: 3.0, r: 0.052, rb: 0.08, brake: fac === 'DE' ? 'de2' : 'ring' }, 0.2);
      muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, end + 0.05); barrel.add(muzzle);
      insignia(fac, g, 0.5, '+x', 1.32, 1.7, -0.6); insignia(fac, g, 0.5, '-x', -1.32, 1.7, -0.6);
      h = 4.1;
    }
    if (!muzzle.parent) g.add(muzzle);
    const r = { root: g, turret, barrel, muzzle, height: h };
    return finishV(r, F, ctx);
  };
}
const TRAIN_MODELS = {};
for (const [fac, tag] of [['DE', 'de'], ['SU', 'su']]) for (const k of ['loco', 'wagon', 'flak', 'armor']) TRAIN_MODELS[`ww2_${tag}_train_${k}`] = trainCar(fac, k === 'armor' ? 'armor' : k);

// ---------------- Feldbefestigungen ----------------
const stdM = (c, r = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
function fort() {
  const x = X();
  return x.fort || (x.fort = {
    sand: stdM(0x8a7d5c), wire: stdM(0x3a3a3a, 0.5), post: x.wood, earth: stdM(0x5a4a34), pit: stdM(0x1c1710), conc: stdM(0x8d8b84, 0.95), concD: stdM(0x5f5d58, 0.95),
    steel: stdM(0x484b4d, 0.5), mine: stdM(0x3b3f2c, 0.7), sign: stdM(0xc0b030, 0.8),
  });
}
const STRUCT_MODELS = {
  // V5-OBJ: Stacheldraht – schiefe Holzpfähle, durchhängende Drähte, zwei Drahtrollen als Schraubenlinie (statt Rohre)
  ww2_barbedwire(side, type, ctx) {
    const f = fort(), g = new THREE.Group(), lo = ctx.quality === 'low';
    const lean = [-0.16, 0.1, -0.05, 0.19, -0.12], hh = [1.2, 1.1, 1.24, 1.05, 1.16];
    for (let i = 0; i < 5; i++) box(g, 0.08, hh[i], 0.08, f.post, -2.0 + i * 1.0 + lean[i] * 0.3, hh[i] / 2 - 0.04, (i % 2 ? 0.05 : -0.04), (i % 3 - 1) * 0.06, i * 0.4, lean[i]);
    for (const [y, sag] of [[0.35, 0.04], [0.7, 0.07], [1.02, 0.1]]) for (let i = 0; i < 4; i++) { // Drähte von Pfahl zu Pfahl, je Feld mit Durchhang
      const x0 = -2.0 + i + lean[i] * (y + 0.3), x1 = -1.0 + i + lean[i + 1] * (y + 0.3);
      for (const h of [0, 1]) { const xa = h ? (x0 + x1) / 2 : x0, xb = h ? x1 : (x0 + x1) / 2, ya = h ? y - sag : y, yb = h ? y : y - sag; box(g, Math.hypot(xb - xa, yb - ya) + 0.02, 0.018, 0.018, f.wire, (xa + xb) / 2, (ya + yb) / 2, 0, 0, 0, Math.atan2(yb - ya, xb - xa)); }
    }
    for (const z of [-0.45, 0.45]) add(g, HM.helixG(4.2, 0.36, 11, 0.014, lo), f.wire, z * 0.2, 0.36, z, 0.05 * Math.sign(z), z * 0.04, 0);
    return { root: g, height: 1.3 };
  },
  // V5-OBJ: Panzergraben mit Erdwällen aus Brocken statt Kanten
  ww2_antitank_ditch(side, type, ctx) {
    const f = fort(), g = new THREE.Group();
    box(g, 7.6, 0.06, 3.2, f.pit, 0, 0.03, 0);
    for (const s of [-1, 1]) { HM.earthBank(g, f.earth, 0, s * 2.0, 7.9, 0.55, 1.2, 0, s > 0 ? 3 : 7); HM.earthBank(g, f.earth, 0, s * 1.35, 7.6, 0.28, 0.7, 0, s > 0 ? 4 : 6); }
    return { root: g, height: 0.6 };
  },
  // V5-OBJ: Schützenloch – Erdring aus Brocken, darauf unregelmäßige Sandsäcke
  ww2_foxhole(side, type, ctx) {
    const f = fort(), g = new THREE.Group(), lo = ctx.quality === 'low';
    cyl(g, 0.8, 0.8, 0.22, f.pit, 0, 0.12, 0, 0, 0, 0, 12);
    for (let i = 0; i < 7; i++) { const a = i * PI * 2 / 7 + (i % 2) * 0.2; add(g, HM.lumpG(i + 1, 1, 0.6, 0.35), f.earth, Math.sin(a) * 1.15, 0.08, Math.cos(a) * 1.15, 0, a, 0).scale.set(1.2, 0.5, 0.75); }
    HM.sandbagWall(g, f.sand, 0, -1.05, 1.9, 0, 1, 2, lo, 1.15); HM.sandbagWall(g, f.sand, 0, 1.05, 1.6, PI, 1, 4, lo, 1.15);
    return { root: g, height: 0.6 };
  },
  // V5-OBJ: MG-Nest – Halbkreis aus prallen Säcken in zwei Lagen
  ww2_mgnest(side, type, ctx) {
    const M = ctx.M, f = fort(), g = new THREE.Group(), lo = ctx.quality === 'low';
    HM.sandbagWall(g, f.sand, 0, -1.6, 5.0, 0, 3, 5, lo, 1.6);
    box(g, 0.5, 0.06, 0.5, M.gunMetal, 0, 0.7, 0.9); cyl(g, 0.03, 0.03, 0.9, M.gunMetal, 0, 0.72, 1.4, PI / 2, 0, 0, 5);
    box(g, 0.04, 0.4, 0.04, M.darkMetal, 0, 0.5, 0.9);
    return { root: g, height: 1.2 };
  },
  // V5-EMAEL: Betonbauwerke eingegraben, mit Fasen/Scharten-Laibung/Erdanschüttung (js/game/fortworks.js)
  ww2_bunker(side, type, ctx) { return fortModel('bunker', ctx.quality); },
  ww2_casemate(side, type, ctx) { return fortModel('casemate', ctx.quality); },
  ww2_cupola(side, type, ctx) { return fortModel('cupola', ctx.quality); },
  ww2_cupola120(side, type, ctx) { return fortModel('cupola120', ctx.quality); },
  // V5-OBJ: Tschechenigel aus Winkelträgern, schief, teils rostig, leicht eingesunken
  ww2_tetrahedron(side, type, ctx) {
    const f = fort(), g = new THREE.Group();
    add(g, HM.hedgehogG(4), f.steel, -1.1, -0.05, 0, 0, 0.2, 0); add(g, HM.hedgehogG(7), f.steel, 1.1, -0.08, 0.4, 0, -0.3, 0);
    return { root: g, height: 1.9 };
  },
  ww2_mines_at(side, type, ctx) { return mines(ctx, true); },
  ww2_mines_ap(side, type, ctx) { return mines(ctx, false); },
};
function mines(ctx, at) {
  const f = fort(), g = new THREE.Group();
  for (let i = 0; i < 6; i++) { const mx = (i % 3 - 1) * 2.2, mz = (Math.floor(i / 3) - 0.5) * 2.4; cyl(g, at ? 0.4 : 0.15, at ? 0.4 : 0.15, 0.08, f.mine, mx, 0.05, mz, 0, 0, 0, 10); }
  for (const [sx, sz] of [[-3.4, -3.4], [3.4, -3.4], [3.4, 3.4], [-3.4, 3.4]]) { box(g, 0.06, 0.8, 0.06, f.post, sx, 0.4, sz); box(g, 0.4, 0.25, 0.03, f.sign, sx, 0.8, sz); }
  return { root: g, height: 0.9 };
}

export const MISC_MODELS = { ...AIR_MODELS, ww2_lcvp: lcvp, ...TRAIN_MODELS, ...STRUCT_MODELS };

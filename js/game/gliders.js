// V5-EMAEL: Lastensegler-Landung (DFS 230 / Airspeed Horsa) statt „Explosion, danach stehen Einheiten da“.
// Der Segler schwebt lautlos im Gleitflug ein, setzt auf, rutscht mit Staubfahne aus und bleibt liegen; erst dann steigt
// der Trupp an der Seitentür aus (kurz bewegungsunfähig, „Aussteigen“). Die Segler bleiben als Kulisse liegen.
// Nur Optik + zeitlich feste Abfolge über g.later/g.animations (Sim-Zeit, deterministisch, kein Sim-Zufall).
// Modell: ein zusammengeführtes Mesh mit Vertexfarben (1 Draw Call je Segler), gedeckte Tarnfarben.
import * as THREE from 'three';
import { mkRand } from './fortworks.js';

const PI = Math.PI;
const _cache = new Map();

// V5-OBJ: glatte Normalen für geloftete Teile (Rumpf, Flügelprofil) – geo.userData.smoothN; sonst Flächennormalen
function mergeParts(parts) {
  let n = 0;
  const geos = parts.map(([geo, m, col]) => {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
    if (m.determinant() < 0) { // gespiegelt (linke Flügelhälfte): Wicklung umdrehen
      for (const nm of ['position', 'normal']) { const A = g.attributes[nm].array; for (let i = 0; i < A.length; i += 9) for (let k = 0; k < 3; k++) { const t = A[i + 3 + k]; A[i + 3 + k] = A[i + 6 + k]; A[i + 6 + k] = t; } }
    }
    if (!geo.userData.smoothN) g.computeVertexNormals();
    n += g.attributes.position.count; return [g, col];
  });
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
  let o = 0;
  for (const [g, col] of geos) {
    const p = g.attributes.position.array, nr = g.attributes.normal.array, cnt = g.attributes.position.count;
    P.set(p, o * 3); N.set(nr, o * 3);
    for (let i = 0; i < cnt; i++) {
      const c = typeof col === 'function' ? col(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], nr[i * 3 + 1], nr[i * 3]) : col;
      C[(o + i) * 3] = c[0]; C[(o + i) * 3 + 1] = c[1]; C[(o + i) * 3 + 2] = c[2];
    }
    o += cnt; g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.computeBoundingSphere();
  return g;
}
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }; // sRGB → linear (Vertexfarben)
const T = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const I4 = new THREE.Matrix4();

// Rumpf als Loft über Spanten: secs [{ z, w, h, y, e }] (Halbbreite, Halbhöhe, Mittelhöhe, Superellipsen-Exponent: 2 rund … 5 kastig)
function loftBody(secs, M = 16) {
  const P = [], idx = [];
  for (const s of secs) for (let k = 0; k < M; k++) {
    const a = (k / M) * PI * 2, c = Math.cos(a), sn = Math.sin(a), e = 2 / (s.e || 2);
    P.push(s.w * Math.sign(c) * Math.pow(Math.abs(c), e), s.y + s.h * Math.sign(sn) * Math.pow(Math.abs(sn), e), s.z);
  }
  for (let i = 0; i + 1 < secs.length; i++) for (let k = 0; k < M; k++) {
    const a = i * M + k, b = i * M + (k + 1) % M, c = (i + 1) * M + k, d = (i + 1) * M + (k + 1) % M;
    if (secs[i].z > secs[i + 1].z) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  // Enden schließen (Fächer um die Spantmitte)
  for (const [si, flip] of [[0, true], [secs.length - 1, false]]) {
    const ci = P.length / 3; P.push(0, secs[si].y, secs[si].z);
    for (let k = 0; k < M; k++) { const a = si * M + k, b = si * M + (k + 1) % M; if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(idx);
  g.computeVertexNormals(); g.userData.smoothN = true;
  return g;
}
// Tragfläche mit Profil (gewölbt, Dicke t·Sehne), entlang +x von x0 bis x1, Sehne c0→c1, Vorderkante bei z0→z1, Höhe y0→y1
function wingLoft(x0, x1, c0, c1, z0, z1, y0, y1, t0 = 0.14, t1 = 0.1, K = 9, S = 5) {
  const P = [], idx = [], R = 2 * K;
  for (let j = 0; j <= S; j++) {
    const f = j / S, x = x0 + (x1 - x0) * f, c = c0 + (c1 - c0) * f, zl = z0 + (z1 - z0) * f, y = y0 + (y1 - y0) * f, t = t0 + (t1 - t0) * f;
    for (let k = 0; k < R; k++) { // Profil: Oberseite von Hinterkante zur Nase, Unterseite zurück
      const up = k < K, u = up ? 1 - k / (K - 1) : (k - K) / (K - 1);
      const sx = Math.pow(u, 0.6) === 0 ? 0 : u; // Sehnenlage 0 = Nase, 1 = Hinterkante
      const th = 5 * t * (0.2969 * Math.sqrt(sx) - 0.126 * sx - 0.3516 * sx * sx + 0.2843 * sx ** 3 - 0.1036 * sx ** 4); // NACA 00xx
      const cam = 0.035 * Math.sin(PI * sx);
      P.push(x, y + c * (cam + (up ? th : -th * 0.7)), zl - sx * c);
    }
  }
  for (let j = 0; j < S; j++) for (let k = 0; k < R; k++) { const a = j * R + k, b = j * R + (k + 1) % R, cc = (j + 1) * R + k, d = (j + 1) * R + (k + 1) % R; idx.push(a, cc, b, b, cc, d); }
  for (const [j, fl] of [[0, false], [S, true]]) { for (let k = 1; k < K - 1; k++) { const a = j * R + k, b = j * R + k + 1, ca = j * R + R - k, cb = j * R + R - k - 1; if (fl) idx.push(a, ca, b, b, ca, cb); else idx.push(a, b, ca, b, cb, ca); } }
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } // Außenseite nach außen
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(idx);
  g.computeVertexNormals(); g.userData.smoothN = true;
  return g;
}
// Stoffbespannung über Spanten/Rippen: leichte Hell-Dunkel-Streifen (durchhängender Stoff), Tarnflecken, Schmutz, Flicken,
// nach der Landung (dmg) Risse/Löcher als dunkle Flecken – alles seedbasiert aus der Position (kein Zufallsstrom)
function hsh(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vnz(x, z) { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz); const a = hsh(i, 0, j), b = hsh(i + 1, 0, j), c = hsh(i, 0, j + 1), d = hsh(i + 1, 0, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fabric(top, top2, belly, seed, o = {}) {
  const ph = [hsh(seed, 1, 2) * 9, hsh(seed, 3, 4) * 9], mud = lin(0x4a3b2a);
  return (x, y, z, ny) => {
    const s = Math.sin(x * 0.55 + ph[0]) + Math.sin(z * 0.43 + x * 0.2 + ph[1]) + (vnz(x * 0.8, z * 0.8) - 0.5) * 1.4;
    let c = ny < -0.35 ? belly : s > 0.3 ? top2 : top;
    const rib = o.ribX ? 0.93 + 0.07 * Math.abs(Math.sin(x * PI / o.ribX)) : o.ribZ ? 0.94 + 0.06 * Math.abs(Math.sin(z * PI / o.ribZ)) : 1;
    let d = rib * (0.86 + 0.2 * vnz(x * 1.7 + seed, z * 1.7)) * (0.95 + 0.05 * Math.sin(x * 2.1 + z * 1.7));
    c = [c[0] * d, c[1] * d, c[2] * d];
    if (o.band && o.band(x, y, z)) c = o.band(x, y, z);
    const dirt = Math.max(0, 1 - (y - 0.15) / 1.1) * 0.6 + (ny < -0.3 ? 0.25 : 0); // Schmutz/Grasflecken unten, Bauch
    if (dirt > 0) { const k = Math.min(0.8, dirt * (0.5 + 0.5 * vnz(x * 2.3, z * 2.3))); c = c.map((q, i) => q + (mud[i] - q) * k); }
    if (o.dmg && vnz(x * 1.9 + 31, z * 1.9 - 7) > 0.8 && hsh(Math.floor(x * 3), 0, Math.floor(z * 3)) > 0.45) c = c.map((q) => q * 0.22); // Risse/Löcher
    return c;
  };
}
function dfs230(dmg = false) {
  const parts = [], top = lin(0x5d6449), top2 = lin(0x4a5240), belly = lin(0x8a928c);
  const dark = lin(0x2a2a26), glass = lin(0x2f3a3d), skidC = lin(0x3a3026);
  const body = fabric(top, top2, belly, 230, { ribZ: 0.55, dmg });
  // Rumpf: Stahlrohrgerüst mit Stoff, kastiger Querschnitt (Superellipse), Kanzel vorn, schlankes Heck
  const B = [
    { z: 4.05, w: 0.08, h: 0.12, y: 1.12, e: 2 }, { z: 3.85, w: 0.34, h: 0.42, y: 1.12, e: 2.6 }, { z: 3.4, w: 0.48, h: 0.62, y: 1.14, e: 3.2 },
    { z: 2.4, w: 0.52, h: 0.72, y: 1.12, e: 3.8 }, { z: 0.4, w: 0.52, h: 0.74, y: 1.12, e: 4 }, { z: -1.4, w: 0.46, h: 0.62, y: 1.2, e: 3.6 },
    { z: -3.6, w: 0.3, h: 0.42, y: 1.34, e: 3 }, { z: -5.8, w: 0.15, h: 0.26, y: 1.48, e: 2.6 }, { z: -7.1, w: 0.06, h: 0.16, y: 1.55, e: 2 },
  ];
  parts.push([loftBody(B, 16), I4, (x, y, z, ny, nx) => (z > 2.5 && z < 3.75 && y > 1.38 ? (Math.abs(Math.sin(z * 9)) < 0.18 ? dark : glass) : body(x, y, z, ny))]);
  // Hochdecker-Flügel (Spannweite ~22 m) mit Profil, Rippen sichtbar; außen getrennt (nach der Landung abgeknickt)
  const wcol = fabric(top, top2, belly, 231, { ribX: 0.6, dmg });
  for (const s of [-1, 1]) {
    const inner = wingLoft(0.3, 7.2, 1.95, 1.55, 2.0, 1.85, 1.9, 2.02, 0.15, 0.12, 9, 6);
    const outer = wingLoft(7.2, 11.0, 1.55, 0.9, 1.85, 1.6, 2.02, 2.1, 0.12, 0.09, 9, 4);
    const mir = s < 0 ? new THREE.Matrix4().makeScale(-1, 1, 1) : I4;
    parts.push([inner, mir, wcol]);
    const brk = dmg && s > 0 ? new THREE.Matrix4().multiplyMatrices(T(7.2, 2.02, 1.0, 0.04, 0.05, -0.32), T(-7.2, -2.02, -1.0)) : I4;
    parts.push([outer, new THREE.Matrix4().multiplyMatrices(mir, brk), wcol]);
    parts.push([new THREE.CylinderGeometry(0.035, 0.035, 3.3, 5), T(s * 1.75, 1.42, 1.2, 0, 0, s * 1.03), dark]); // Strebe
    parts.push([new THREE.CylinderGeometry(0.03, 0.03, 3.1, 5), T(s * 1.7, 1.42, 0.2, 0, 0, s * 1.05), dark]);
  }
  // Leitwerk mit Profil: Höhenflosse, Seitenflosse
  const tcol = fabric(top, top2, belly, 232, { ribX: 0.4, dmg });
  for (const s of [-1, 1]) parts.push([wingLoft(0.05, 1.9, 1.05, 0.6, -6.3, -6.5, 1.5, 1.55, 0.1, 0.08, 7, 2), s < 0 ? new THREE.Matrix4().makeScale(-1, 1, 1) : I4, tcol]);
  parts.push([wingLoft(0, 1.5, 1.4, 0.75, 0, -0.35, 0, 0, 0.1, 0.08, 7, 2), new THREE.Matrix4().multiplyMatrices(T(0, 1.6, -5.9), T(0, 0, 0, 0, 0, PI / 2)), tcol]);
  // Landekufe (Holz, verschmutzt), Spornrad, Tür
  parts.push([new THREE.BoxGeometry(0.2, 0.16, 4.6), T(0, 0.3, 1.4, 0.03), skidC]);
  parts.push([new THREE.BoxGeometry(0.18, 0.14, 0.9), T(0, 0.38, 3.9, -0.45), skidC]);
  for (const z of [-0.5, 1.4, 3.0]) parts.push([new THREE.CylinderGeometry(0.05, 0.06, 0.55, 5), T(0, 0.6, z), dark]);
  parts.push([new THREE.BoxGeometry(0.04, 0.9, 0.7), T(-0.53, 1.1, 0.5), dark]);
  return mergeParts(parts);
}
function horsa(dmg = false) {
  const parts = [], top = lin(0x5a5a40), top2 = lin(0x6a5e42), belly = lin(0x2a2a27);
  const white = lin(0xc4c0b0), black = lin(0x1e1e1c), glass = lin(0x2f3a3d), dark = lin(0x26251f), frame = lin(0x3c3a30);
  const body = fabric(top, top2, belly, 39, { ribZ: 0.7, dmg });
  // Rumpf: Holz-Halbschale, fast runder Querschnitt, verglaste Bugkanzel
  const B = [
    { z: 10.1, w: 0.2, h: 0.2, y: 1.55, e: 2 }, { z: 9.8, w: 0.72, h: 0.78, y: 1.6, e: 2 }, { z: 9.0, w: 1.0, h: 1.05, y: 1.65, e: 2.1 },
    { z: 7.6, w: 1.1, h: 1.15, y: 1.7, e: 2.3 }, { z: 0, w: 1.12, h: 1.18, y: 1.72, e: 2.4 }, { z: -4.0, w: 1.0, h: 1.08, y: 1.82, e: 2.3 },
    { z: -7.5, w: 0.62, h: 0.72, y: 2.1, e: 2.1 }, { z: -10.0, w: 0.25, h: 0.35, y: 2.35, e: 2 }, { z: -10.6, w: 0.08, h: 0.12, y: 2.4, e: 2 },
  ];
  parts.push([loftBody(B, 18), I4, (x, y, z, ny) => (z > 8.1 && ny > -0.45 ? ((Math.abs(Math.sin(z * 4.2)) < 0.16 || Math.abs(Math.sin(Math.atan2(y - 1.65, x) * 4)) < 0.12) ? frame : glass) : body(x, y, z, ny))]);
  // Invasionsstreifen (Juni 1944) am Rumpfheck: Ringe knapp über der Haut, je Streifen ein Stück (scharfe Kanten)
  const secAt = (z) => { for (let i = 0; i + 1 < B.length; i++) if (z <= B[i].z && z >= B[i + 1].z) { const f = (B[i].z - z) / (B[i].z - B[i + 1].z), q = (k) => B[i][k] + (B[i + 1][k] - B[i][k]) * f; return { z, w: q('w') * 1.012, h: q('h') * 1.012, y: q('y'), e: q('e') }; } return B[0]; };
  for (let k = 0; k < 5; k++) { const z0 = -4.2 - k * 0.5, z1 = z0 - 0.5; parts.push([loftBody([secAt(z0), secAt((z0 + z1) / 2), secAt(z1)], 18), I4, k % 2 ? black : white]); }
  const wcol = fabric(top, top2, belly, 40, { ribX: 0.7, dmg });
  const wy = (x) => 2.85 + (x - 0.5) / 8 * 0.1, wc = (x) => 3.4 - (x - 0.5) / 8 * 0.7, wz = (x) => 3.1 - (x - 0.5) / 8 * 0.3;
  for (const s of [-1, 1]) {
    const mir = s < 0 ? new THREE.Matrix4().makeScale(-1, 1, 1) : I4;
    const piece = (a, b, col, n) => parts.push([wingLoft(a, b, wc(a), wc(b), wz(a), wz(b), wy(a), wy(b), 0.16 - (a - 0.5) * 0.004, 0.16 - (b - 0.5) * 0.004, 9, n), mir, col]);
    piece(0.5, 3.2, wcol, 2); for (let k = 0; k < 5; k++) piece(3.2 + k * 0.5, 3.7 + k * 0.5, k % 2 ? black : white, 1); piece(5.7, 8.5, wcol, 3);
    const brk = dmg && s < 0 ? new THREE.Matrix4().multiplyMatrices(T(8.5, 2.95, 1.5, -0.05, -0.06, -0.28), T(-8.5, -2.95, -1.5)) : I4;
    parts.push([wingLoft(8.5, 13.4, 2.7, 1.5, 2.8, 2.3, 2.95, 3.1, 0.13, 0.1, 9, 4), new THREE.Matrix4().multiplyMatrices(mir, brk), wcol]);
    // Fahrwerk (Hauptbeine mit Rad) und Strebe
    parts.push([new THREE.CylinderGeometry(0.42, 0.42, 0.24, 12), T(s * 1.45, 0.42, 1.4, 0, 0, PI / 2), black]);
    parts.push([new THREE.CylinderGeometry(0.06, 0.07, 1.7, 5), T(s * 1.0, 0.95, 1.4, 0, 0, s * 0.85), dark]);
  }
  const tcol = fabric(top, top2, belly, 41, { ribX: 0.5, dmg });
  for (const s of [-1, 1]) parts.push([wingLoft(0.1, 3.6, 1.9, 1.1, -9.0, -9.4, 2.4, 2.45, 0.1, 0.08, 7, 3), s < 0 ? new THREE.Matrix4().makeScale(-1, 1, 1) : I4, tcol]);
  parts.push([wingLoft(0, 2.8, 2.4, 1.2, 0, -0.6, 0, 0, 0.1, 0.08, 7, 3), new THREE.Matrix4().multiplyMatrices(T(0, 2.6, -8.6), T(0, 0, 0, 0, 0, PI / 2)), tcol]);
  parts.push([new THREE.CylinderGeometry(0.3, 0.3, 0.18, 10), T(0, 0.3, 8.6, 0, 0, PI / 2), black]); // Bugrad
  parts.push([new THREE.CylinderGeometry(0.05, 0.05, 0.9, 5), T(0, 0.7, 8.6), dark]);
  parts.push([new THREE.BoxGeometry(0.05, 1.4, 1.1), T(-1.1, 1.5, 4.4), dark]); // Tür
  return mergeParts(parts);
}
let _mat = null;
export function gliderMesh(kind = 'dfs230') {
  let g = _cache.get(kind);
  const dmg = kind.endsWith('|d'); // V5-OBJ: '…|d' = nach der Landung beschädigt (abgeknickte Flügelspitze, Risse)
  if (!g) _cache.set(kind, (g = kind.startsWith('horsa') ? horsa(dmg) : dfs230(dmg)));
  if (!_mat) _mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 });
  const m = new THREE.Mesh(g, _mat); m.castShadow = true; m.receiveShadow = true;
  const root = new THREE.Group(); root.add(m); root.userData.glider = kind.replace('|d', '');
  return root;
}

// Alle Segler einer Art teilen sich ein InstancedMesh (1 Draw Call + Schatten für alle, auch nach der Landung)
const _e = new THREE.Euler(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function gliderSlot(g, kind) {
  const pools = g._gliderPools || (g._gliderPools = {});
  let P = pools[kind];
  if (!P || P.mesh.parent !== g.scene) {
    gliderMesh(kind); // Geometrie/Material anlegen
    const mesh = new THREE.InstancedMesh(_cache.get(kind), _mat, 12);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.userData.glider = kind;
    for (let i = 0; i < 12; i++) mesh.setMatrixAt(i, ZERO);
    mesh.count = 0;
    g.scene.add(mesh);
    P = pools[kind] = { mesh, n: 0 };
  }
  const i = P.n++ % 12;
  P.mesh.count = Math.min(12, P.n);
  return { set(m) { P.mesh.setMatrixAt(i, m); P.mesh.instanceMatrix.needsUpdate = true; } };
}

/**
 * Landung eines Lastenseglers mit Trupp.
 * g: Spiel; o: { x, z (Haltepunkt), heading (Landerichtung, rad), delay (s), kind 'dfs230'|'horsa', side, units (spawnGroup-Liste),
 *   group (spawnGroup-Optionen), skid (Rutschstrecke m), exit (s bis Aussteigen fertig), onLanded(us) }
 */
export function landGlider(g, o) {
  const kind = o.kind || 'dfs230', big = kind === 'horsa';
  const h = o.heading || 0, dx = Math.sin(h), dz = Math.cos(h);
  const skid = o.skid ?? (big ? 34 : 24), glide = big ? 190 : 160, alt = big ? 48 : 40;
  const tA = o.approach ?? 5.2, tS = big ? 3.0 : 2.6;
  const Tx = o.x - dx * skid, Tz = o.z - dz * skid, Sx = Tx - dx * glide, Sz = Tz - dz * glide;
  const r = mkRand(Math.round(o.x * 31 + o.z * 17 + 900));
  const roll = (r() - 0.5) * 0.12, yaw = (r() - 0.5) * 0.25;
  g.later(o.delay || 0, () => {
    if (!g.active) return;
    const slot = gliderSlot(g, kind);
    const ter = g.terrain, fx = g.effects;
    let dustT = 0, landed = false;
    const place = (x, z, y, pitch, rl, yw) => { _e.set(pitch, h + yw, rl, 'YXZ'); _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s); slot.set(_m); };
    place(Sx, Sz, ter.surface(Sx, Sz) + alt, 0.08, 0, 0);
    g.animations.push({
      t: 0, dur: tA + tS, fn: (k, dt) => {
        const t = k * (tA + tS);
        if (t < tA) {
          const q = t / tA, x = Sx + (Tx - Sx) * q, z = Sz + (Tz - Sz) * q;
          const flare = q > 0.8 ? (q - 0.8) / 0.2 : 0;
          const y = ter.surface(x, z) + 0.35 + alt * Math.pow(1 - q, 1.35);
          place(x, z, y, 0.12 * (1 - flare) - 0.06 * flare, Math.sin(q * 5) * 0.03, 0);
        } else {
          const q = (t - tA) / tS, s = skid * (1 - (1 - q) * (1 - q));
          const x = Tx + dx * s, z = Tz + dz * s, bounce = Math.abs(Math.sin(q * 9)) * 0.25 * (1 - q);
          const y = ter.surface(x, z) + 0.05 + bounce;
          place(x, z, y, -0.04 * (1 - q), roll * q, yaw * q);
          dustT -= dt;
          if (fx && dustT <= 0 && q < 0.95) {
            dustT = 0.05;
            const sp = (1 - q) * 6;
            for (let i = 0; i < 3; i++) fx.smoke.emit(x - dx * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2, y + 0.4, z - dz * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2,
              (Math.random() - 0.5) * 2 - dx * sp * 0.3, 0.6 + Math.random() * 1.2, (Math.random() - 0.5) * 2 - dz * sp * 0.3,
              (big ? 3.2 : 2.4) + Math.random() * 1.5, 2.2 + Math.random() * 1.6, 0.46, 0.4, 0.31, 0.55, { grow: 1.6, drag: 1.2, fadeIn: 0.06 });
          }
        }
        if (k >= 1 && !landed) { // V5-OBJ: liegt – Wechsel auf das beschädigte Modell
          landed = true;
          slot.set(ZERO); const ds = gliderSlot(g, kind + '|d');
          _e.set(0, h + yaw, roll, 'YXZ'); _m.compose(_p.set(o.x, ter.surface(o.x, o.z) + 0.05, o.z), _q.setFromEuler(_e), _s); ds.set(_m);
        }
      },
    });
  });
  // Trupp steigt an der Tür (linke Seite) aus, sobald der Segler steht
  const tDone = (o.delay || 0) + tA + tS + 0.5;
  g.later(tDone, () => {
    if (!g.active) return;
    const lx = -Math.cos(h), lz = Math.sin(h); // links der Flugrichtung
    const back = big ? 3.5 : 3.0; // V5-END: hinter der Flügelhinterkante aussteigen (vorher mittig unter der Tragfläche – Figuren steckten im Flügel)
    const ex = o.x + lx * (big ? 4.5 : 3.6) - dx * back, ez = o.z + lz * (big ? 4.5 : 3.6) - dz * back;
    const us = g.spawnGroup(o.units, o.side || 'UA', ex, ez, { spacing: 2.2, cols: 3, heading: h + PI / 2, ...(o.group || {}) });
    for (const u of us) { u.immobilized = true; u.holdFire = true; g.later(o.exit ?? 2.0, () => { u.immobilized = false; u.holdFire = false; }); }
    if (o.onLanded) o.onLanded(us);
  });
  return tDone;
}

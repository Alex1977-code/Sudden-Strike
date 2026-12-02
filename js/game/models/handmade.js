// V5-OBJ: „Handgemachte“ Bausteine im Stil des Original-Sudden-Strike – krumme Zäune, schiefe Pfosten, durchhängende Latten,
// pralle Sandsäcke, unregelmäßige Erd-/Steinbrocken, Stahl mit Rost. Alles seedbasiert (eigener Generator, kein Sim-/Optik-
// Zufallsstrom), Geometrien gecacht. Farbabweichungen je Teil als Vertexfarbe ('color'), die optimize()/mergeParts in
// models.js mit der Materialfarbe multipliziert – dadurch bleibt es bei einem Sammel-Mesh (kein zusätzlicher Draw Call).
import * as THREE from 'three';

export function hrand(seed) { // mulberry32
  let a = (Math.floor(seed) ^ 0x9e3779b9) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function h3(i, j, k) { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), fx = x - i, fy = y - j, fz = z - k;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz), l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h3(i, j, k), h3(i + 1, j, k), u), l(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v),
    l(l(h3(i, j, k + 1), h3(i + 1, j, k + 1), u), l(h3(i, j + 1, k + 1), h3(i + 1, j + 1, k + 1), u), v), w);
}

const _cache = new Map();
const shared = (g) => { g.userData.shared = true; return g; };
export const cached = (k, f) => _cache.get(k) || (_cache.set(k, shared(f())), _cache.get(k));
const _o = new THREE.Object3D();
export function m4(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) { _o.position.set(x, y, z); _o.rotation.set(rx, ry, rz, 'YXZ'); _o.scale.set(sx, sy, sz); _o.updateMatrix(); return _o.matrix.clone(); }

// Sammler mit Vertexfarbe je Teil → nicht indizierte BufferGeometry (position, normal, uv, color)
export class TintMerger {
  constructor() { this.parts = []; }
  add(geo, matrix, tint = null) { this.parts.push([geo, matrix, tint]); return this; }
  box(w, h, d, matrix, tint) { return this.add(boxUnit(), new THREE.Matrix4().multiplyMatrices(matrix, new THREE.Matrix4().makeScale(w, h, d)), tint, true); }
  build() {
    const P = [], N = [], U = [], C = [];
    const nm = new THREE.Matrix3(), v = new THREE.Vector3();
    for (const [geo, m, t] of this.parts) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
      nm.getNormalMatrix(m);
      const flip = m.determinant() < 0;
      const cnt = p.count;
      for (let i0 = 0; i0 < cnt; i0 += 3) {
        const ord = flip ? [i0, i0 + 2, i0 + 1] : [i0, i0 + 1, i0 + 2];
        for (const i of ord) {
          v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(v.x, v.y, v.z);
          if (n) { v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); } else N.push(0, 1, 0);
          if (uv) U.push(uv.getX(i), uv.getY(i)); else U.push(0, 0);
          C.push(t ? t[0] : 1, t ? t[1] : 1, t ? t[2] : 1);
        }
      }
      if (g !== geo) g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    out.computeBoundingBox(); out.computeBoundingSphere();
    return out;
  }
}
let _box = null;
function boxUnit() { return _box || (_box = shared(new THREE.BoxGeometry(1, 1, 1))); }

// Holzton-Variation (verwittert: einzelne Latten grauer/dunkler/heller)
export function woodTint(r, amt = 1) { const k = 1 + (r() - 0.5) * 0.3 * amt, g = (r() - 0.5) * 0.12 * amt; return [k * (1 - g * 0.3), k, k * (1 + g)]; }

// Glatte Normalen nach Positionsgleichheit (nicht indizierte Geometrie, z. B. aus Ikosaeder) – keine Facetten
export function smoothNormals(g) {
  const p = g.attributes.position, n = g.attributes.normal || new THREE.Float32BufferAttribute(new Float32Array(p.count * 3), 3);
  g.setAttribute('normal', n);
  const key = (i) => `${Math.round(p.getX(i) * 1e3)},${Math.round(p.getY(i) * 1e3)},${Math.round(p.getZ(i) * 1e3)}`;
  const acc = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const fn = new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)); // flächengewichtet
    for (const k of [i, i + 1, i + 2]) { const kk = key(k); const s = acc.get(kk); if (s) s.add(fn); else acc.set(kk, fn.clone()); }
  }
  for (let i = 0; i < p.count; i++) { const s = acc.get(key(i)); a.copy(s).normalize(); n.setXYZ(i, a.x, a.y, a.z); }
  n.needsUpdate = true;
  return g;
}

// Unregelmäßiger Brocken (Stein, Erdklumpen): verrauschter Ikosaeder, gestaucht, glatte Normalen. Einheitsgröße ~1.
export function lumpG(seed, detail = 1, flat = 0.75, rough = 0.32) {
  return cached(`lump${seed},${detail},${flat},${rough}`, () => {
    const g0 = new THREE.IcosahedronGeometry(0.5, detail), g = g0.index ? g0.toNonIndexed() : g0; // V5-END: Ikosaeder ist schon nicht indiziert (sonst three.js-Warnung je Aufruf)
    const p = g.attributes.position, v = new THREE.Vector3(), s = seed * 7.13;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); const d = v.clone().normalize();
      const n = noise3(d.x * 1.7 + s, d.y * 1.7, d.z * 1.7 - s) * 0.7 + noise3(d.x * 4.1 - s, d.y * 4.1 + 3, d.z * 4.1) * 0.3;
      let r = 0.5 * (1 + (n - 0.5) * 2 * rough);
      v.copy(d).multiplyScalar(r); v.y *= flat; if (v.y < -0.18) v.y = -0.18 - (v.y + 0.18) * 0.25; // Unterseite abgeflacht (liegt auf)
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.deleteAttribute('uv'); const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) + p.getZ(i) * 0.5; uv[i * 2 + 1] = p.getY(i); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return smoothNormals(g);
  });
}

// Praller Sandsack (Superellipsoid, oben/unten abgeflacht), Länge 1 entlang x
export function pillowG(lo = false) {
  return cached(`pillow${lo ? 'l' : 'h'}`, () => {
    const g = new THREE.SphereGeometry(0.5, lo ? 6 : 8, lo ? 4 : 5).toNonIndexed();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * 2, y = p.getY(i) * 2, z = p.getZ(i) * 2, e = 0.45;
      const sx = Math.sign(x) * Math.pow(Math.abs(x), e), sy = Math.sign(y) * Math.pow(Math.abs(y), 0.7), sz = Math.sign(z) * Math.pow(Math.abs(z), e);
      p.setXYZ(i, sx * 0.5, sy * 0.5, sz * 0.5);
    }
    return smoothNormals(g);
  });
}

// Mauer-/Wallstück mit krummer Oberkante und leichter Bauchung (für Lehm-/Hofmauern), UVs in Metern / s
export function wallG(len, h, t, seed, s = 3, sag = 0.12) {
  return cached(`wall${len},${h},${t},${seed},${s},${sag}`, () => {
    const nx = Math.max(2, Math.round(len / 0.6));
    const g = new THREE.BoxGeometry(len, h, t, nx, 2, 1).toNonIndexed();
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
      uv.setXY(i, ay > 0.5 ? x / s : ax > 0.5 ? z / s : x / s, ay > 0.5 ? z / s : (y + h / 2) / s);
      const top = (y + h / 2) / h; // 0 unten … 1 oben
      const dy = top > 0.99 ? (noise3(x * 0.9 + seed, seed * 0.3, 1.7) - 0.6) * sag * 2 - (noise3(x * 3.1, seed, 4) * 0.5) * sag * 0.6 : 0;
      const dz = (noise3(x * 0.5 + seed * 1.3, y * 0.4, 7.1) - 0.5) * 0.08 * top;
      p.setXYZ(i, x, y + dy, z + dz);
    }
    g.computeVertexNormals();
    g.userData.tiledS = s;
    return g;
  });
}

// Krummer Lattenzaun (Gartenzaun): Pfosten geneigt, Latten unterschiedlich lang/schief, einzelne fehlen, Riegel hängen durch.
// Länge entlang x, Zaun bei z = 0, Boden y = 0. variant 0..4
export function picketFenceG(len, variant = 0, lo = false) {
  return cached(`pf${len},${variant},${lo ? 1 : 0}`, () => {
    const r = hrand(len * 1000 + variant * 7919 + 13), T = new TintMerger();
    const nPost = Math.max(1, Math.round(len / 2.4)), postX = [], postH = [], postLean = [];
    for (let i = 0; i <= nPost; i++) {
      postX.push(-len / 2 + i * len / nPost + (i > 0 && i < nPost ? (r() - 0.5) * 0.3 : 0));
      postH.push(1.02 + (r() - 0.5) * 0.14); postLean.push((r() - 0.5) * 0.09);
    }
    for (let i = 0; i <= nPost; i++) T.box(0.1, postH[i], 0.1, m4(postX[i] + postLean[i] * postH[i] * 0.5, postH[i] / 2, -0.03, (r() - 0.5) * 0.2, (r() - 0.5) * 0.06, -postLean[i]), woodTint(r, 0.8));
    // Riegel je Feld: leicht durchhängend/schief (zwei Hälften mit kleinem Knick)
    for (let i = 0; i < nPost; i++) {
      const x0 = postX[i], x1 = postX[i + 1];
      for (const [yy, broken] of [[0.32, r() < 0.06], [0.74, r() < 0.1]]) {
        if (broken) continue;
        const y0 = yy + (r() - 0.5) * 0.05, y1 = yy + (r() - 0.5) * 0.05, sg = 0.02 + r() * 0.05, xm = (x0 + x1) / 2, ym = (y0 + y1) / 2 - sg;
        for (const [ax, ay, bx, by] of [[x0, y0, xm, ym], [xm, ym, x1, y1]]) {
          const L = Math.hypot(bx - ax, by - ay) + 0.04;
          T.box(L, 0.06, 0.045, m4((ax + bx) / 2, (ay + by) / 2, -0.07, 0, 0, Math.atan2(by - ay, bx - ax)), woodTint(r, 0.6));
        }
      }
    }
    // Latten
    const n = Math.max(2, Math.round(len / (lo ? 0.32 : 0.22)));
    for (let i = 0; i < n; i++) {
      if (r() < 0.07) continue; // fehlt
      const x = -len / 2 + (i + 0.5) * len / n + (r() - 0.5) * 0.04;
      const short = r() < 0.05;
      const h = short ? 0.35 + r() * 0.35 : 0.9 + (r() - 0.5) * 0.1;
      const lean = (r() - 0.5) * (r() < 0.12 ? 0.32 : 0.08);
      T.box(lo ? 0.09 : 0.07, h, 0.025, m4(x + lean * h * 0.5, h / 2 + 0.04, 0.0, (r() - 0.5) * 0.1, 0, -lean), woodTint(r, 1.2));
    }
    return T.build();
  });
}

// Eisenteile mit Rostfarbe (Panzersperre, Draht): Tönung zwischen Stahl und Rost
export function rustTint(r) { const k = r(); return k < 0.5 ? [0.95 + r() * 0.1, 0.9 + r() * 0.08, 0.86 + r() * 0.06] : [1.25 + r() * 0.2, 0.95 + r() * 0.08, 0.72 + r() * 0.08]; }

// ---------------- fertige Baugruppen (geben ein Mesh zurück; Geometrie gecacht) ----------------
function meshOf(parent, geo, mat, x = 0, y = 0, z = 0, ry = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
}
// Sandsackreihe: pralle Säcke, versetzt, leicht verdreht/gekippt, ungleich groß, einzelne dunkler (nass) oder heller (ausgeblichen)
export function sandbagG(len, rows, seed = 1, lo = false, curve = 0) {
  return cached(`sbw${len},${rows},${seed},${lo ? 1 : 0},${curve}`, () => {
    const r = hrand(seed * 131 + len * 17 + rows), T = new TintMerger(), P = pillowG(lo);
    const n = Math.max(1, Math.round(len / 0.82));
    for (let k = 0; k < rows; k++) for (let i = 0; i < n + (k % 2 ? -1 : 0); i++) {
      if (k === rows - 1 && rows > 1 && r() < 0.08) continue; // oben fehlt einer
      const u = -len / 2 + (i + 0.5 + (k % 2) * 0.5) * (len / n) + (r() - 0.5) * 0.06;
      const a = curve ? u / curve : 0, x = curve ? Math.sin(a) * curve : u, z = curve ? curve - Math.cos(a) * curve : 0;
      const s = 0.92 + r() * 0.16, y = 0.14 + k * 0.255 + (r() - 0.5) * 0.03;
      const w = r(), t = w < 0.15 ? [0.78, 0.76, 0.72] : w > 0.88 ? [1.12, 1.1, 1.04] : [0.94 + r() * 0.12, 0.94 + r() * 0.1, 0.92 + r() * 0.1];
      T.add(P, m4(x, y, z + (r() - 0.5) * 0.06, -a + (r() - 0.5) * 0.22, (r() - 0.5) * 0.08, (r() - 0.5) * 0.1, 0.86 * s, 0.3 * (0.9 + r() * 0.2), 0.5 * s), t);
    }
    return T.build();
  });
}
export function sandbagWall(parent, mat, x, z, len, ry = 0, rows = 2, seed = 1, lo = false, curve = 0) { return meshOf(parent, sandbagG(len, rows, seed, lo, curve), mat, x, 0, z, ry); }
// Erdwall (Aushub, Brustwehr): Kette flacher, ineinander geschobener Erdbrocken mit unruhiger Kante
export function earthBankG(len, h, w, seed = 1) {
  return cached(`eb${len},${h},${w},${seed}`, () => {
    const r = hrand(seed * 977 + len * 31), T = new TintMerger();
    const n = Math.max(2, Math.round(len / (w * 0.75)));
    for (let i = 0; i < n; i++) { // lang gezogene, flache Schollen mit starker Überlappung → durchgehender Wall mit unruhiger Krone
      const x = -len / 2 + (i + 0.5) * len / n + (r() - 0.5) * 0.15, sx = len / n * (2.3 + r() * 0.5);
      T.add(lumpG(1 + Math.floor(r() * 6), 1, 0.5, 0.22), m4(x, h * 0.12, (r() - 0.5) * w * 0.25, (r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.08, sx, h * (2.0 + r() * 0.5), w * (1.05 + r() * 0.3)), [0.92 + r() * 0.14, 0.92 + r() * 0.12, 0.9 + r() * 0.12]);
    }
    return T.build();
  });
}
export function earthBank(parent, mat, x, z, len, h, w, ry = 0, seed = 1) { return meshOf(parent, earthBankG(len, h, w, seed), mat, x, 0, z, ry); }
// Steinpackung (Sangar, Lesesteinmauer): Bruchsteine in Lagen, ungleich groß, Lücken, entlang Kreisbogen (curve = Radius) oder Gerade
export function stoneWallG(len, rows, seed = 1, curve = 0, size = 0.7) {
  return cached(`sw${len},${rows},${seed},${curve},${size}`, () => {
    const r = hrand(seed * 4099 + len * 7 + rows), T = new TintMerger();
    for (let k = 0; k < rows; k++) {
      let u = -len / 2 + (k % 2) * size * 0.4;
      while (u < len / 2) {
        const sl = size * (0.7 + r() * 0.6); u += sl * 0.5;
        if (u > len / 2) break;
        if (!(k === rows - 1 && r() < 0.18)) {
          const a = curve ? u / curve : 0, x = curve ? Math.sin(a) * curve : u, z = curve ? curve - Math.cos(a) * curve : 0;
          const hh = size * (0.75 + r() * 0.35), g = r();
          T.add(lumpG(1 + Math.floor(r() * 8), 1, 0.9, 0.55), m4(x, 0.12 + k * size * 0.55 + hh * 0.22, z + (r() - 0.5) * 0.12, -a + (r() - 0.5) * 0.6, (r() - 0.5) * 0.3, (r() - 0.5) * 0.3, sl * 1.05, hh, size * (0.75 + r() * 0.3)),
            [0.72 + g * 0.4, 0.72 + g * 0.37, 0.7 + g * 0.36 + (r() - 0.5) * 0.08]);
        }
        u += sl * 0.5;
      }
    }
    return T.build();
  });
}
// Stacheldraht-/NATO-Drahtrolle als Schraubenlinie (dünnes Rohr), Länge entlang x
export function helixG(len, rad, turns, tube = 0.012, lo = false) {
  return cached(`hx${len},${rad},${turns},${tube},${lo ? 1 : 0}`, () => {
    const pts = [], N = Math.round(turns * (lo ? 8 : 12));
    for (let i = 0; i <= N; i++) { const t = i / N, a = t * turns * Math.PI * 2, rr = rad * (0.9 + 0.1 * Math.sin(t * 37)); pts.push(new THREE.Vector3(-len / 2 + t * len, Math.cos(a) * rr * 0.92, Math.sin(a) * rr)); }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N, tube, 3, false);
    return g;
  });
}
// Stahligel (Panzersperre): drei gekreuzte Winkelträger, leicht verschoben/verdreht, Rost an einzelnen Trägern
export function hedgehogG(seed = 1) {
  return cached(`hh${seed}`, () => {
    const r = hrand(seed * 613 + 5), T = new TintMerger();
    const tilt = (r() - 0.5) * 0.12, yaw = r() * 6.28;
    const base = new THREE.Matrix4().makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationZ(tilt));
    for (const [rx, rz] of [[0, 0.62], [0, -0.62], [1.05, 0]]) {
      const L = 2.3 + (r() - 0.5) * 0.25, t = rustTint(r);
      const mm = new THREE.Matrix4().multiplyMatrices(base, m4((r() - 0.5) * 0.06, 0.95, (r() - 0.5) * 0.06, (r() - 0.5) * 0.08, rx + (r() - 0.5) * 0.08, rz + (r() - 0.5) * 0.08));
      // Winkelprofil (L-Träger) statt Vierkant
      T.box(0.2, L, 0.03, new THREE.Matrix4().multiplyMatrices(mm, m4(0, 0, -0.085)), t);
      T.box(0.03, L, 0.2, new THREE.Matrix4().multiplyMatrices(mm, m4(-0.085, 0, 0)), t);
    }
    return T.build();
  });
}

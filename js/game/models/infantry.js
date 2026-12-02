// V4-INF: Gemeinsamer Soldaten-Baukasten (alle Epochen/Fraktionen).
// Realistische Proportionen (Körper ~1,82 m, Kopf ~1/7,8), weiche Formen (Röhren/Drehkörper statt Quader),
// Helme/Mützen je Fraktion, Ausrüstung, erkennbare Waffen-Silhouetten, Tarnmuster über eine Atlas-Textur je Fraktion.
//
// Technik: Jeder Soldat ist EIN SkinnedMesh (1 Draw Call) mit einem kleinen Skelett (16 Knochen). Die Geometrie wird je
// Ausprägung (Fraktion/Waffe/Rolle) einmal gebaut und geteilt; Material = gemeinsames Sammelmaterial (uberMat aus models.js,
// Farbe/Rauheit/Texturgewicht pro Vertex). Fernform (LOD, ≤ ~130 Dreiecke) nutzt dasselbe Skelett.
// Animation: Die bestehende Schnittstelle bleibt – unit.animate dreht legs[0|1].rotation.x (Schrittphase), tactics.pose
// kippt/senkt body (geduckt/liegend), unit.die kippt body nach hinten. Der Rig liest diese Werte (plus unit.moving/aiming/
// _pose/bino/animT über userData.unit) und stellt daraus Hüfte, Knie, Fuß, Schulter, Ellbogen, Kopf und Waffe (2-Gelenk-IK)
// pro Bild ein – nur wenn sich die Haltung ändert (sonst keine Neuberechnung, kein Textur-Upload).
// Kein Simulations-Zufall: Optik-Zufall nur über mkRand(seed).
import * as THREE from 'three';
import { makeSS } from './infantry_ss.js'; // V5-T5: Infanterie-Stil „Sudden Strike“ (?inf=ss / Standard), alter Stil per ?inf=v4

let KIT = null;
/** Von models.js gesetzt: { uberMat(map, fow) } */
export function setInfantryKit(kit) { KIT = kit; }

function mkRand(seed) { let s = seed % 2147483647 || 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const PI = Math.PI;

// ======================================================================================
// Skelett (Bind-Pose im Körperraum, Meter vor Skalierung; Füße bei y = 0, Blick nach +z)
// ======================================================================================
export const BONE = { pelvis: 0, chest: 1, head: 2, thighL: 3, shinL: 4, footL: 5, thighR: 6, shinR: 7, footR: 8, armL: 9, foreL: 10, armR: 11, foreR: 12, weapon: 13, prop: 14 };
const NB = 15;
const PARENT = [-1, 0, 1, 0, 3, 4, 0, 6, 7, 1, 9, 1, 11, 1, 1];
const HIP_X = 0.09, HIP_Y = 0.9, KNEE_Y = 0.49, ANKLE_Y = 0.085;
const SH_X = 0.185, SH_Y = 1.465, SH_Z = -0.01, EL_Y = 1.15, WR_Y = 0.885, PALM_Y = 0.81;
const PIVOT = [
  [0, 0.95, 0], [0, 1.06, 0], [0, 1.55, 0],
  [-HIP_X, HIP_Y, 0], [-HIP_X, KNEE_Y, 0], [-HIP_X, ANKLE_Y, 0],
  [HIP_X, HIP_Y, 0], [HIP_X, KNEE_Y, 0], [HIP_X, ANKLE_Y, 0],
  [-SH_X, SH_Y, SH_Z], [-SH_X, EL_Y, SH_Z], [SH_X, SH_Y, SH_Z], [SH_X, EL_Y, SH_Z],
  [0, 0, 0], [0, 0, 0],
].map((p) => new THREE.Vector3(...p));
const L_UP = SH_Y - EL_Y, L_FORE = EL_Y - PALM_Y; // Oberarm, Unterarm bis Handfläche
const L_THIGH = HIP_Y - KNEE_Y, L_SHIN = KNEE_Y - ANKLE_Y;

// ======================================================================================
// Geometrie-Bau: Teile werden mit Material (Farbe, Rauheit, Metall, Texturgewicht, Atlasfeld) und Knochengewichten
// in eine gemeinsame BufferGeometry geschrieben.
// ======================================================================================
const _c = new THREE.Color();
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _m3 = new THREE.Matrix3();
const _mt = new THREE.Matrix4(), _q0 = new THREE.Quaternion(), _e0 = new THREE.Euler(), _s1 = new THREE.Vector3(1, 1, 1);
function mtx(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e0.set(rx, ry, rz); _q0.setFromEuler(_e0); _v.set(x, y, z);
  return new THREE.Matrix4().compose(_v, _q0, new THREE.Vector3(sx, sy, sz));
}
// Material-Beschreibung: c Farbe (sRGB hex), r Rauheit, m Metall, t Texturgewicht 0..1, f Atlasfeld (0 Uniform, 1 Helm/Ausrüstung,
// 2 neutraler Stoff, 3 Gesicht), uv 'box' | 'face'
const mat = (c, r = 0.9, m = 0, t = 0, f = 2) => ({ c, r, m, t, f });

class Builder {
  constructor() { this.P = []; this.N = []; this.U = []; this.C = []; this.R = []; this.E = []; this.SI = []; this.SW = []; this.I = []; this.nv = 0; this.tris = 0; }
  // geo: BufferGeometry (lokal), matrix: Matrix4 (lokal -> Körper bzw. Waffenraum), m: Material, bones: Knochen-Index oder
  // Funktion(posKörper) -> [b0, w0, b1, w1]; uvMode 'box' | 'face'
  add(geo, matrix, m, bones, uvMode = 'box', uvSpace = null) {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const P = geo.attributes.position, N = geo.attributes.normal;
    _m3.getNormalMatrix(matrix);
    const flip = matrix.determinant() < 0;
    _c.setHex(m.c);
    const base = this.nv;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(matrix);
      _n.fromBufferAttribute(N, i).applyMatrix3(_m3).normalize();
      this.P.push(_v.x, _v.y, _v.z); this.N.push(_n.x, _n.y, _n.z);
      // Atlas-UV: Projektion im Körperraum (uvSpace: Matrix vom Waffenraum in einen Ersatz-Körperraum) – Feld f (2×2-Atlas)
      let px = _v.x, py = _v.y, pz = _v.z;
      if (uvSpace) { const w = _v.clone().applyMatrix4(uvSpace); px = w.x; py = w.y; pz = w.z; }
      let u, vv;
      if (uvMode === 'face') {
        const a = Math.atan2(px, pz - 0.0);
        u = clamp(0.5 + a / (2 * PI) * 1.6, 0.01, 0.99); vv = clamp((py - 1.575) / 0.26, 0.01, 0.99);
      } else {
        const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
        let h, v2;
        if (ax >= ay && ax >= az) { h = pz; v2 = py; } else if (ay >= az) { h = px; v2 = pz + 1; } else { h = px; v2 = py; }
        u = clamp(0.5 + h * 0.5, 0.02, 0.98); vv = clamp(v2 * 0.5, 0.02, 0.98);
      }
      const fx = (m.f % 2) * 0.5, fy = Math.floor(m.f / 2) * 0.5;
      this.U.push(fx + 0.012 + u * 0.476, fy + 0.012 + vv * 0.476);
      this.C.push(_c.r, _c.g, _c.b); this.R.push(m.r, m.m, m.t); this.E.push(0, 0, 0);
      const w = typeof bones === 'number' ? [bones, 1, 0, 0] : Array.isArray(bones) ? bones : bones(_v, i);
      this.SI.push(w[0], w[2], 0, 0); this.SW.push(w[1], w[3], 0, 0);
    }
    const I = geo.index;
    const n = I ? I.count : P.count;
    for (let i = 0; i < n; i += 3) {
      const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, c = I ? I.getX(i + 2) : i + 2;
      if (flip) this.I.push(base + a, base + c, base + b); else this.I.push(base + a, base + b, base + c);
    }
    this.nv += P.count; this.tris += n / 3;
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('ubCol', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('ubRMT', new THREE.Float32BufferAttribute(this.R, 3));
    g.setAttribute('ubEm', new THREE.Float32BufferAttribute(this.E, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.SI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.SW, 4));
    g.setIndex(this.nv > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.userData.shared = true; g.userData.tris = this.tris;
    return g;
  }
}

// Röhre entlang eines Pfads: rings [{ p:[x,y,z], r: Zahl | [ru, rv], w: Gewichte (optional) }]; Radius 0 = Pol (geschlossen)
// Querschnitt elliptisch, Ausrichtung per Paralleltransport (ref = erste Querachse). Liefert indizierte Geometrie + Gewichte je Vertex.
function tube(rings, seg, o = {}) {
  const pts = rings.map((r) => new THREE.Vector3(...r.p));
  const K = rings.length;
  const T = pts.map((p, k) => {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(K - 1, k + 1)];
    const t = b.clone().sub(a); if (t.lengthSq() < 1e-10) t.set(0, 1, 0); return t.normalize();
  });
  const ref = new THREE.Vector3(...(o.ref || [1, 0, 0]));
  let u = ref.clone().addScaledVector(T[0], -ref.dot(T[0])); if (u.lengthSq() < 1e-8) u = new THREE.Vector3(0, 0, 1).addScaledVector(T[0], -T[0].z); u.normalize();
  const pos = [], idx = [], wts = [], ringStart = [];
  const phase = o.phase || 0;
  for (let k = 0; k < K; k++) {
    if (k > 0) { u.addScaledVector(T[k], -u.dot(T[k])).normalize(); }
    const v = new THREE.Vector3().crossVectors(T[k], u);
    const rr = rings[k].r, ru = Array.isArray(rr) ? rr[0] : rr, rv = Array.isArray(rr) ? rr[1] : rr;
    ringStart.push(pos.length / 3);
    const w = rings[k].w || [0, 1, 0, 0];
    if (ru < 1e-5 && rv < 1e-5) { pos.push(pts[k].x, pts[k].y, pts[k].z); wts.push(w); continue; }
    for (let i = 0; i < seg; i++) {
      const a = phase + (i / seg) * PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      pos.push(pts[k].x + (ca * ru) * u.x + (sa * rv) * v.x, pts[k].y + (ca * ru) * u.y + (sa * rv) * v.y, pts[k].z + (ca * ru) * u.z + (sa * rv) * v.z);
      wts.push(w);
    }
  }
  const isPole = (k) => { const rr = rings[k].r; return (Array.isArray(rr) ? rr[0] : rr) < 1e-5; };
  for (let k = 0; k < K - 1; k++) {
    const a0 = ringStart[k], b0 = ringStart[k + 1];
    const pa = isPole(k), pb = isPole(k + 1);
    if (pa && pb) continue;
    for (let i = 0; i < seg; i++) {
      const i1 = (i + 1) % seg;
      if (pa) idx.push(a0, b0 + i1, b0 + i);
      else if (pb) idx.push(a0 + i, a0 + i1, b0);
      else { idx.push(a0 + i, a0 + i1, b0 + i); idx.push(a0 + i1, b0 + i1, b0 + i); }
    }
  }
  // offene Enden optional mit Deckel (Fächer zur Mitte)
  if (o.capStart && !isPole(0)) { const c = pos.length / 3; pos.push(pts[0].x, pts[0].y, pts[0].z); wts.push(rings[0].w || [0, 1, 0, 0]); for (let i = 0; i < seg; i++) idx.push(c, ringStart[0] + (i + 1) % seg, ringStart[0] + i); }
  if (o.capEnd && !isPole(K - 1)) { const c = pos.length / 3; const s = ringStart[K - 1]; pos.push(pts[K - 1].x, pts[K - 1].y, pts[K - 1].z); wts.push(rings[K - 1].w || [0, 1, 0, 0]); for (let i = 0; i < seg; i++) idx.push(s + i, s + (i + 1) % seg, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g, w: wts };
}
// Drehkörper um y: prof [[y, rx, rz?, zOff?]] von unten nach oben
function lathe(prof, seg, o = {}) {
  return tube(prof.map(([y, rx, rz = rx, zo = 0, w]) => ({ p: [0, y, zo], r: [rx, rz], w })), seg, { ref: [1, 0, 0], ...o });
}
// Ellipsoid (rings Breitenkreise)
function ellipsoid(rx, ry, rz, seg, rings) {
  const pr = [];
  for (let k = 0; k <= rings; k++) { const t = PI * (1 - k / rings); pr.push([Math.cos(t) * ry, Math.sin(t) * rx, Math.sin(t) * rz]); }
  return lathe(pr, seg).geo;
}
const _boxCache = new Map();
function boxGeo(w, h, d) { const k = `${w},${h},${d}`; let g = _boxCache.get(k); if (!g) _boxCache.set(k, (g = new THREE.BoxGeometry(w, h, d))); return g; }
function cylGeo(rt, rb, h, s = 5, open = false) { return new THREE.CylinderGeometry(rt, rb, h, s, 1, open); }

// Teil-Kontext: Hilfen, die in einen Builder mit festem Knochen schreiben
class Parts {
  constructor(b, bone, base = null) { this.b = b; this.bone = bone; this.base = base; }
  _m(x, y, z, rx, ry, rz, sx = 1, sy = 1, sz = 1) { const m = mtx(x, y, z, rx, ry, rz, sx, sy, sz); return this.base ? this.base.clone().multiply(m) : m; }
  box(w, h, d, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { this.b.add(boxGeo(w, h, d), this._m(x, y, z, rx, ry, rz), m, this.bone, 'box', this.uvs); return this; }
  cyl(rt, rb, h, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 5) { this.b.add(cylGeo(rt, rb, h, s), this._m(x, y, z, rx, ry, rz), m, this.bone, 'box', this.uvs); return this; }
  // Zylinder entlang z (Läufe, Rohre)
  zc(r, len, m, x, y, z0, s = 4, r2 = r) { return this.cyl(r2, r, len, m, x, y, z0 + len / 2, PI / 2, 0, 0, s); }
  ell(rx, ry, rz, m, x = 0, y = 0, z = 0, seg = 6, rings = 4, rotx = 0, roty = 0, rotz = 0) { this.b.add(ellipsoid(rx, ry, rz, seg, rings), this._m(x, y, z, rotx, roty, rotz), m, this.bone, 'box', this.uvs); return this; }
  lathe(prof, seg, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { this.b.add(lathe(prof, seg).geo, this._m(x, y, z, rx, ry, rz), m, this.bone, 'box', this.uvs); return this; }
  tube(rings, seg, m, o = {}) { const t = tube(rings, seg, o); this.b.add(t.geo, this.base || new THREE.Matrix4(), m, this.bone, 'box', this.uvs); return this; }
}

// ======================================================================================
// Atlas-Texturen (256², 2×2 Felder: 0 Uniform, 1 Helm/Ausrüstung, 2 neutraler Stoff, 3 Gesicht)
// ======================================================================================
const _atlas = new Map();
function fieldRect(f) { return [(f % 2) * 128, f < 2 ? 128 : 0]; } // Canvas-Koordinaten (flipY)
function hexRgb(h) { return [(h >> 16) & 255, (h >> 8) & 255, h & 255]; }
function rgbStr(c, a = 1) { return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; }
function noiseFill(x, x0, y0, base, amp, rand, size = 128) {
  const img = x.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const n = (rand() - 0.5) * amp + (((i % size) % 3 === 0) ? -amp * 0.15 : 0) + ((Math.floor(i / size) % 4 === 0) ? -amp * 0.12 : 0);
    img.data[i * 4] = clamp(base[0] + n, 0, 255); img.data[i * 4 + 1] = clamp(base[1] + n, 0, 255); img.data[i * 4 + 2] = clamp(base[2] + n * 0.9, 0, 255); img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, x0, y0);
}
function blobs(x, x0, y0, rand, col, n, r0, r1, alpha = 1, stretch = 1) {
  x.fillStyle = rgbStr(col, alpha);
  for (let i = 0; i < n; i++) {
    const cx = x0 + rand() * 128, cy = y0 + rand() * 128, r = r0 + rand() * (r1 - r0);
    x.beginPath();
    const k = 7 + Math.floor(rand() * 4);
    for (let j = 0; j <= k; j++) {
      const a = (j / k) * PI * 2, rr = r * (0.55 + rand() * 0.6);
      const px = cx + Math.cos(a) * rr * stretch, py = cy + Math.sin(a) * rr / stretch;
      j ? x.lineTo(px, py) : x.moveTo(px, py);
    }
    x.closePath(); x.fill();
  }
}
function pixels(x, x0, y0, rand, col, n, cell = 2, cl = 5) {
  x.fillStyle = rgbStr(col);
  for (let i = 0; i < n; i++) {
    let cx = Math.floor(rand() * 128 / cell) * cell, cy = Math.floor(rand() * 128 / cell) * cell;
    for (let j = 0; j < cl; j++) { x.fillRect(x0 + cx, y0 + cy, cell, cell); cx += (Math.floor(rand() * 3) - 1) * cell; cy += (Math.floor(rand() * 3) - 1) * cell; cx = clamp(cx, 0, 126); cy = clamp(cy, 0, 126); }
  }
}
function branches(x, x0, y0, rand, col, n, len = 10) {
  x.strokeStyle = rgbStr(col); x.lineWidth = 1.3;
  for (let i = 0; i < n; i++) {
    let px = x0 + rand() * 128, py = y0 + rand() * 128;
    x.beginPath(); x.moveTo(px, py);
    for (let j = 0; j < 3; j++) { px += (rand() - 0.5) * len; py += (rand() - 0.3) * len; x.lineTo(clamp(px, x0, x0 + 127), clamp(py, y0, y0 + 127)); }
    x.stroke();
  }
}
// Muster in Feld f
const PATTERNS = {
  multicam(x, x0, y0, r) { noiseFill(x, x0, y0, [140, 128, 98], 16, r); blobs(x, x0, y0, r, [104, 104, 72], 28, 5, 11, 0.85, 1.4); blobs(x, x0, y0, r, [98, 80, 58], 24, 4, 9, 0.8, 1.2); blobs(x, x0, y0, r, [162, 150, 118], 12, 4, 8, 0.6); branches(x, x0, y0, r, [62, 58, 42], 26, 9); blobs(x, x0, y0, r, [70, 66, 46], 18, 1.5, 3, 0.9); },
  emr(x, x0, y0, r) { noiseFill(x, x0, y0, [112, 116, 86], 12, r); pixels(x, x0, y0, r, [80, 88, 58], 120, 2, 9); pixels(x, x0, y0, r, [136, 126, 94], 70, 2, 7); pixels(x, x0, y0, r, [52, 52, 42], 90, 2, 5); },
  mm14(x, x0, y0, r) { noiseFill(x, x0, y0, [120, 118, 88], 12, r); pixels(x, x0, y0, r, [86, 96, 64], 110, 2, 9); pixels(x, x0, y0, r, [92, 76, 54], 80, 2, 7); pixels(x, x0, y0, r, [48, 50, 40], 60, 2, 5); },
  tropentarn(x, x0, y0, r) { noiseFill(x, x0, y0, [196, 182, 140], 14, r); blobs(x, x0, y0, r, [150, 146, 98], 70, 2.5, 5, 0.95); blobs(x, x0, y0, r, [158, 124, 86], 50, 2, 4.5, 0.95); },
  flecktarn(x, x0, y0, r) { noiseFill(x, x0, y0, [118, 122, 88], 14, r); blobs(x, x0, y0, r, [76, 88, 58], 80, 2.5, 5, 1); blobs(x, x0, y0, r, [98, 80, 58], 60, 2, 4.5, 1); blobs(x, x0, y0, r, [140, 142, 102], 40, 2, 4, 0.9); blobs(x, x0, y0, r, [36, 36, 30], 70, 1, 2.2, 1); },
  denison(x, x0, y0, r) { noiseFill(x, x0, y0, [168, 150, 110], 14, r); blobs(x, x0, y0, r, [102, 106, 70], 30, 5, 10, 0.85, 2.2); blobs(x, x0, y0, r, [110, 84, 58], 26, 4, 8, 0.85, 2.2); },
  // V4-FIX: Wintertarnung (Gegenwart/Afghanistan): Multicam Alpine (UA), Schnee-Pixel (RU, mit grauem Anteil, damit die weißen
  // Armbinden lesbar bleiben), Schneetarn (Bundeswehr)
  alpine(x, x0, y0, r) { noiseFill(x, x0, y0, [226, 228, 226], 10, r); blobs(x, x0, y0, r, [178, 180, 176], 22, 4, 9, 0.7, 1.4); branches(x, x0, y0, r, [120, 116, 104], 34, 9); blobs(x, x0, y0, r, [92, 90, 82], 22, 1.5, 3, 0.9); },
  snowpix(x, x0, y0, r) { noiseFill(x, x0, y0, [200, 204, 200], 12, r); pixels(x, x0, y0, r, [150, 156, 150], 140, 2, 9); pixels(x, x0, y0, r, [104, 110, 100], 90, 2, 7); pixels(x, x0, y0, r, [70, 74, 66], 50, 2, 5); },
  schnee(x, x0, y0, r) { noiseFill(x, x0, y0, [224, 226, 222], 10, r); blobs(x, x0, y0, r, [168, 172, 164], 60, 2.5, 5, 0.9); blobs(x, x0, y0, r, [122, 130, 112], 36, 2, 4, 0.8); },
  splinter(x, x0, y0, r) { noiseFill(x, x0, y0, [128, 120, 88], 14, r); x.fillStyle = rgbStr([88, 100, 66]); for (let i = 0; i < 22; i++) { const cx = x0 + r() * 128, cy = y0 + r() * 128; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + 14 + r() * 10, cy + r() * 6); x.lineTo(cx + 4 + r() * 8, cy + 10 + r() * 8); x.fill(); } x.strokeStyle = rgbStr([70, 60, 44]); for (let i = 0; i < 40; i++) { const cx = x0 + r() * 128, cy = y0 + r() * 128; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + 3, cy + 6); x.stroke(); } },
};
function paintField(x, f, spec, rand) {
  const [x0, y0] = fieldRect(f);
  if (spec.pat && PATTERNS[spec.pat]) PATTERNS[spec.pat](x, x0, y0, rand);
  else noiseFill(x, x0, y0, spec.col ? hexRgb(spec.col) : [232, 232, 232], spec.amp || 22, rand);
  // Falten/Abnutzung: weiche dunkle Streifen, Staub unten
  x.save(); x.beginPath(); x.rect(x0, y0, 128, 128); x.clip();
  for (let i = 0; i < 10; i++) { x.fillStyle = `rgba(30,25,20,${0.04 + rand() * 0.05})`; x.fillRect(x0 + rand() * 128, y0 + rand() * 128, 1 + rand() * 2, 6 + rand() * 18); }
  const gr = x.createLinearGradient(0, y0 + 128, 0, y0 + 84); gr.addColorStop(0, 'rgba(150,130,100,0.22)'); gr.addColorStop(1, 'rgba(150,130,100,0)');
  x.fillStyle = gr; x.fillRect(x0, y0 + 84, 128, 44);
  x.restore();
}
function paintFace(x, beard, rand) {
  const [x0, y0] = fieldRect(3);
  noiseFill(x, x0, y0, [236, 232, 228], 10, rand);
  // Feldmitte u=0.5 = Gesichtsmitte; v von unten (Kinn) nach oben (Scheitel); Canvas-y invertiert
  const cx = x0 + 64, Y = (v) => y0 + 128 - (0.012 + v * 0.476) * 0 - v * 128;
  const ex = 9.5; // Augenabstand (px)
  x.fillStyle = 'rgba(120,90,70,0.35)'; // Augenhöhlen-Schatten
  for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * ex, Y(0.52), 6, 3.2, 0, 0, PI * 2); x.fill(); }
  x.fillStyle = 'rgba(40,32,28,0.85)'; for (const s of [-1, 1]) { x.beginPath(); x.ellipse(cx + s * ex, Y(0.52), 2.2, 1.3, 0, 0, PI * 2); x.fill(); }
  x.fillStyle = 'rgba(60,45,35,0.6)'; for (const s of [-1, 1]) x.fillRect(cx + s * ex - 5, Y(0.6), 10, 1.6); // Brauen
  x.fillStyle = 'rgba(120,80,64,0.35)'; x.fillRect(cx - 1.5, Y(0.48), 3, 10); // Nasenschatten
  x.fillStyle = 'rgba(110,60,55,0.55)'; x.fillRect(cx - 5, Y(0.3), 10, 1.6); // Mund
  if (beard) { x.fillStyle = 'rgba(38,30,24,0.92)'; x.beginPath(); x.ellipse(cx, Y(0.2), 22, 15, 0, 0, PI * 2); x.fill(); x.fillStyle = 'rgba(38,30,24,0.6)'; x.fillRect(cx - 7, Y(0.36), 14, 3); }
  else { x.fillStyle = 'rgba(90,80,70,0.12)'; x.beginPath(); x.ellipse(cx, Y(0.22), 18, 10, 0, 0, PI * 2); x.fill(); }
  // Haare (Seiten/Hinterkopf)
  x.fillStyle = 'rgba(60,46,36,0.9)'; x.fillRect(x0, Y(1.0), 128, 128 * 0.22); x.fillRect(x0, y0, 30, 128); x.fillRect(x0 + 98, y0, 30, 128);
}
function atlasTex(key, spec) {
  let t = _atlas.get(key);
  if (t) return t;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  const rand = mkRand(hashStr(key) || 7);
  paintField(x, 0, spec.f0, rand);
  paintField(x, 1, spec.f1 || spec.f0, rand);
  paintField(x, 2, { col: 0xe9e9e9, amp: 20 }, rand);
  paintFace(x, spec.beard, rand);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  t.userData.shared = true;
  _atlas.set(key, t);
  return t;
}

// ======================================================================================
// Fraktions-Aussehen (Looks)
// ======================================================================================
// uni: Uniformfarbe (wenn kein Muster) | pat: Muster Feld 0 | helmPat: Muster Feld 1 (Helmbezug) | trou: Hosenfarbe (sonst wie uni)
// helmet: Kopfbedeckung | vest: Trageausrüstung | pack | boots: 'low' | 'high' (Schaftstiefel) | gaiters | skin | beard
const L = {
  UA: { pat: 'multicam', helmPat: 'multicam', helmet: 'modern', helmCol: 0xffffff, helmTex: 1, vest: 'plate', vestCol: 0x6e6a52, pouchCol: 0x77705a, pack: 'assault', packCol: 0x6c6752, boots: 'low', bootCol: 0x4a3f31, gloves: 0x3f3d33, skin: 0xd2a88c, iff: 'ua', furn: 0x23231f, rifle: 'ar', goggles: true },
  RU: { pat: 'emr', helmPat: 'emr', helmet: 'modern', helmCol: 0xffffff, helmTex: 1, vest: 'plate', vestCol: 0x53573f, pouchCol: 0x4c5038, pack: 'assault', packCol: 0x4e5240, boots: 'low', bootCol: 0x24221f, gloves: 0x2a2a24, skin: 0xcfa385, furn: 0x1e1e1c, rifle: 'ak74' },
  BW: { pat: 'tropentarn', helmPat: 'flecktarn', helmet: 'modern', helmCol: 0xffffff, helmTex: 1, vest: 'plate', vestCol: 0x9b8d68, pouchCol: 0xa3946c, pack: 'assault', packCol: 0x8f8360, boots: 'low', bootCol: 0x7a6447, gloves: 0x6d6450, skin: 0xd8b096, furn: 0x2a2a26, rifle: 'g36', goggles: true },
  BWP: { pat: 'flecktarn', helmPat: 'flecktarn', helmet: 'beret', beretCol: 0x7a1f2b, vest: 'plate', vestCol: 0x5a5e44, pouchCol: 0x60644a, pack: 'assault', packCol: 0x565a42, boots: 'low', bootCol: 0x262320, gloves: 0x2c2a26, skin: 0xd8b096, furn: 0x2a2a26, rifle: 'g36' },
  SA: { uni: 0xa69d73, trou: 0x9f966d, helmet: 'ssh68', helmCol: 0x4f5a3a, star: true, vest: 'lifchik', vestCol: 0x6f6a48, pouchCol: 0x6a6545, pack: 'ruck', packCol: 0x6a6648, boots: 'high', bootCol: 0x2b2622, gloves: null, skin: 0xd6ad90, furn: 0x6b4a2c, rifle: 'ak74w' },
  SAV: { uni: 0xa69d73, trou: 0x9f966d, helmet: 'beret', beretCol: 0x3f78bc, vest: 'lifchik', vestCol: 0x6f6a48, pouchCol: 0x6a6545, pack: 'ruck', packCol: 0x6a6648, boots: 'high', bootCol: 0x2b2622, gloves: null, skin: 0xd6ad90, furn: 0x6b4a2c, rifle: 'ak74w', stripes: true },
  TAL: { civ: true, helmet: 'turban', vest: 'chestrig', vestCol: 0x5a5a44, pouchCol: 0x5e5d47, pack: 'none', boots: 'sandal', bootCol: 0x4a3a2a, gloves: null, skin: 0xb88a66, beard: true, furn: 0x6b4a2c, rifle: 'akm' },
  MUJ: { civ: true, helmet: 'pakol', vest: 'bandolier', vestCol: 0x5c4a32, pouchCol: 0x6a5a3e, pack: 'none', boots: 'sandal', bootCol: 0x4a3a2a, gloves: null, skin: 0xb88a66, beard: true, patu: true, furn: 0x6b4a2c, rifle: 'akm' },
  US: { uni: 0x6e6b48, trou: 0x625f42, helmet: 'm1', helmCol: 0x565a3a, vest: 'ww2us', vestCol: 0x8a7f5a, pouchCol: 0x857a56, pack: 'ww2', packCol: 0x7a7152, boots: 'low', bootCol: 0x4d3a28, gaiters: 0x9a8f6a, gloves: null, skin: 0xd6ab8e, furn: 0x6f5334, rifle: 'garand' },
  UK: { uni: 0x7d6f4c, trou: 0x7a6c4a, helmet: 'brodie', helmCol: 0x5b5d3c, vest: 'ww2uk', vestCol: 0x8f8a62, pouchCol: 0x8a8560, pack: 'ww2', packCol: 0x8a8560, boots: 'low', bootCol: 0x24201c, gaiters: 0x8f8a62, gloves: null, skin: 0xdcb196, furn: 0x6f5334, rifle: 'enfield' },
  SU: { uni: 0x8b8559, trou: 0x7d7752, helmet: 'ssh40', helmCol: 0x4c5a3c, star: false, vest: 'ww2su', vestCol: 0x6a5338, pouchCol: 0x6d6448, pack: 'roll', packCol: 0x6d6650, boots: 'high', bootCol: 0x2a2420, gloves: null, skin: 0xd8ae92, furn: 0x6b4a2c, rifle: 'mosin' },
  DE: { uni: 0x5e6457, trou: 0x5a5d55, helmet: 'm35', helmCol: 0x4f5550, vest: 'ww2de', vestCol: 0x2c2722, pouchCol: 0x2f2a24, pack: 'ww2de', packCol: 0x5d5a4a, boots: 'high', bootCol: 0x1f1c1a, gloves: null, skin: 0xdcb196, furn: 0x6f5334, rifle: 'k98' },
  PRIS: { uni: 0x7a808a, trou: 0x6e747d, helmet: 'cap', helmCol: 0x4e535c, vest: 'none', pack: 'none', boots: 'low', bootCol: 0x2e2a26, gloves: null, skin: 0xceaa92, furn: 0x6f5334, rifle: 'none' },
};
// V4-FIX: Winter (season === 'winter', gesetzt von buildModel über setInfantrySeason): Schneetarnung/Überwurf je Fraktion und Epoche.
// WK2: Wehrmacht weißer Wintertarnanzug + gekalkter Helm, Rote Armee Schneehemd (Maskhalat, Helm grün), US/UK improvisierte
// Schneeüberwürfe (Hose oliv), Gegenwart/Bundeswehr Wintermuster, Sowjetarmee (Afghanistan) Schneeanzug. Zivilisten unverändert.
const WINTER = {
  UA: { pat: 'alpine', helmPat: 'alpine' }, RU: { pat: 'snowpix', helmPat: 'snowpix' },
  BW: { pat: 'schnee', helmPat: 'schnee' }, BWP: { pat: 'schnee' },
  SA: { uni: 0xd9dad2, trou: 0xd0d1c8 }, SAV: { uni: 0xd9dad2, trou: 0xd0d1c8 },
  US: { uni: 0xd8d8ce, helmCol: 0xcfd0c6 }, UK: { uni: 0xd8d8ce, trou: 0xcacbc0, helmCol: 0xcfd0c6 },
  SU: { uni: 0xdedfd6, trou: 0xd6d7ce }, DE: { uni: 0xd6d6cc, trou: 0xcacbc0, helmCol: 0xc8c9c0 },
};
let _season = null;
export function setInfantrySeason(season) { _season = season || null; }
// Zivilkleidung (Taliban/Mudschaheddin): Farbvarianten über Hash
const CIV_SHIRT = [0xb7a98a, 0x7c8070, 0x5b5242, 0x8c7a5a, 0x9aa08a, 0x9c8d6b, 0x6c6a52, 0xc4bca6];
const CIV_TROU = [0xa89c80, 0x6e6a5c, 0x8a8068, 0x5a5448];
const TURBAN = [0xd2cdbb, 0x6f6f66, 0x2a2826, 0xb0a58a];
const PAKOL = [0x8a7656, 0x6e624c, 0x9a8a6a];
const PATU = [0x8d7a5c, 0x6d6450, 0xa39276];

// ======================================================================================
// Körper, Kopf, Helme, Ausrüstung (Nah- und Fernform)
// ======================================================================================
const W1 = (b) => [b, 1, 0, 0];
const W2 = (a, b, t) => [a, 1 - t, b, t];
const { pelvis: BP, chest: BC, head: BH, thighL: BTL, shinL: BSL, footL: BFL, thighR: BTR, shinR: BSR, footR: BFR, armL: BAL, foreL: BFAL, armR: BAR, foreR: BFAR, weapon: BW_, prop: BPR } = BONE;

function addTube(b, rings, seg, m, o = {}) { const t = tube(rings, seg, o); b.add(t.geo, new THREE.Matrix4(), m, (_, i) => t.w[i], o.uv || 'box'); }

function buildBody(b, s, lo) {
  const uniM = s.uniM, trouM = s.trouM, skinM = s.skinM;
  // ---- Rumpf (elliptische Röhre; Becken -> Brust gewichtet) ----
  const tr = lo
    ? [[0.86, 0.14, 0.1, 0, W1(BP)], [1.2, 0.165, 0.11, 0, W2(BP, BC, 0.7)], [1.47, 0.18, 0.1, 0, W1(BC)], [1.57, 0, 0, 0, W1(BC)]]
    : [[0.84, 0, 0, 0, W1(BP)], [0.88, 0.13, 0.095, 0, W1(BP)], [0.96, 0.162, 0.108, 0, W1(BP)], [1.07, 0.152, 0.1, 0.005, W2(BP, BC, 0.5)],
      [1.25, 0.175, 0.112, 0.012, W1(BC)], [1.42, 0.19, 0.106, 0.004, W1(BC)], [1.51, 0.15, 0.086, -0.005, W1(BC)], [1.565, 0, 0, -0.01, W1(BC)]];
  addTube(b, tr.map(([y, rx, rz, zo, w]) => ({ p: [0, y, zo], r: [rx, rz], w })), lo ? 5 : 7, uniM);
  // Hals
  if (!lo) addTube(b, [{ p: [0, 1.5, -0.012], r: 0.052, w: W1(BC) }, { p: [0, 1.6, -0.005], r: [0.048, 0.052], w: W2(BC, BH, 0.8) }], 5, skinM);
  // ---- Beine (Hüfte -> Knie -> Knöchel), Knie gemischt ----
  for (const sd of [-1, 1]) {
    const T = sd < 0 ? BTL : BTR, S = sd < 0 ? BSL : BSR, F = sd < 0 ? BFL : BFR, x = sd * HIP_X;
    const rings = lo
      ? [[0.95, 0.075, W2(BP, T, 0.6)], [KNEE_Y, 0.055, W2(T, S, 0.5)], [0.1, 0.045, W2(S, F, 0.5)]]
      : [[0.97, 0.082, W2(BP, T, 0.5)], [0.78, 0.079, W1(T)], [0.57, 0.062, W2(T, S, 0.1)], [KNEE_Y, 0.057, W2(T, S, 0.5)], [0.38, 0.057, W2(T, S, 0.95)],
        [0.13, 0.046, W1(S)]];
    const lr = rings.map(([y, r, w]) => ({ p: [x + sd * (y > 0.9 ? 0 : 0.004), y, y < 0.6 ? 0.008 : 0], r: [r, r * 1.06], w }));
    if (lo) lr.push({ p: [x, 0.04, 0.17], r: [0.035, 0.02], w: W1(F) });
    addTube(b, lr, lo ? 3 : 5, trouM, { phase: lo ? PI / 2 : 0, ref: [1, 0, 0] });
    // Stiefel: Schaft + Fuß (Röhre Ferse -> Spitze), flache Sohle
    const bootM = s.bootM;
    if (!lo) {
      const shaft = s.look.boots === 'high' ? 0.4 : s.look.boots === 'sandal' ? 0.0 : 0.2;
      if (shaft > 0) addTube(b, [{ p: [x, 0.07, -0.01], r: [0.05, 0.055], w: W2(F, S, 0.3) }, { p: [x, shaft, 0.004], r: [0.054, 0.058], w: W1(S) }], 5, bootM, { capEnd: shaft < 0.3 });
      const foot = [[-0.07, 0, 0.0, 0.045], [-0.04, 0.046, 0.052, 0.05], [0.1, 0.046, 0.05, 0.046], [0.205, 0.0, 0.0, 0.03]];
      addTube(b, foot.map(([z, ru, rv, y]) => ({ p: [x, y, z], r: [ru, rv], w: W1(F) })), 5, s.look.boots === 'sandal' ? skinM : bootM, { ref: [1, 0, 0] });
      if (s.look.boots === 'sandal') b.add(boxGeo(0.1, 0.012, 0.28), mtx(x, 0.006, 0.07), s.bootM, W1(F));
      // Sohle flach drücken
    }
    if (s.look.gaiters && !lo) addTube(b, [{ p: [x, 0.1, 0.008], r: [0.056, 0.06], w: W1(S) }, { p: [x, 0.27, 0.008], r: [0.058, 0.062], w: W1(S) }], 6, mat(s.look.gaiters, 0.95, 0, 0.6, 2), { capEnd: false });
  }
  // ---- Arme (Schulter -> Ellbogen -> Handgelenk) + Hände ----
  for (const sd of [-1, 1]) {
    const A = sd < 0 ? BAL : BAR, F = sd < 0 ? BFAL : BFAR, x = sd * SH_X;
    const rings = lo
      ? [[SH_Y + 0.03, 0.055, W1(A)], [EL_Y, 0.045, W2(A, F, 0.5)], [WR_Y, 0.036, W1(F)]]
      : [[SH_Y + 0.05, 0, W1(A)], [SH_Y + 0.01, 0.058, W1(A)], [EL_Y + 0.05, 0.05, W1(A)], [EL_Y, 0.046, W2(A, F, 0.5)],
        [WR_Y + 0.02, 0.036, W1(F)]];
    addTube(b, rings.map(([y, r, w]) => ({ p: [x + (y > SH_Y ? -sd * 0.01 : 0), y, SH_Z], r: [r, r * 1.05], w })), lo ? 3 : 5, uniM, { phase: lo ? PI / 2 : 0 });
    const handM = s.gloveM || skinM;
    if (!lo) {
      b.add(ellipsoid(0.032, 0.062, 0.048, 4, 3), mtx(x, PALM_Y + 0.015, SH_Z + 0.008), handM, W1(F));
    }
  }
  // ---- Kopf ----
  const hz = 0.012;
  if (lo) {
    b.add(ellipsoid(0.085, 0.12, 0.1, 5, 2), mtx(0, 1.7, hz), s.faceM, W1(BH), 'face');
  } else {
    const hp = [[1.585, 0, 0, 0.045], [1.605, 0.045, 0.06, 0.034], [1.645, 0.07, 0.09, 0.018], [1.7, 0.08, 0.1, 0.008], [1.76, 0.076, 0.095, 0.002], [1.8, 0.056, 0.07, 0], [1.822, 0, 0, 0]];
    const t = tube(hp.map(([y, rx, rz, zo]) => ({ p: [0, y, hz + zo], r: [rx, rz], w: W1(BH) })), 6, { ref: [1, 0, 0], phase: PI / 2 });
    b.add(t.geo, new THREE.Matrix4(), s.faceM, BH, 'face');
    // Nase, Ohren
    b.add(new THREE.TetrahedronGeometry(0.018, 0), mtx(0, 1.69, hz + 0.1, -0.5, PI / 4, 0, 0.8, 1.6, 0.9), skinM, BH);
  }
}

// Kopfbedeckungen (Knochen Kopf)
function buildHeadgear(b, s, lo) {
  const lk = s.look, kind = s.helmet;
  const H = new Parts(b, BH);
  const seg = lo ? 5 : 7, hz = 0.012;
  const helmM = s.helmM;
  const prof = (p) => H.lathe(lo ? p.filter((_, i) => i % 2 === 0 || i === p.length - 1) : p, seg, helmM, 0, 0, hz);
  switch (kind) {
    case 'modern': { // Gefechtshelm mit Bezug (hoher Schnitt, Ohren frei)
      const p = [[1.66, 0.112, 0.128, -0.02], [1.7, 0.118, 0.134, -0.01], [1.76, 0.116, 0.132, 0], [1.81, 0.098, 0.114, 0], [1.845, 0.062, 0.074, 0], [1.862, 0, 0, 0]];
      const t = lathe(lo ? [p[0], p[3], p[5]] : p, seg);
      // Vorderkante höher (Stirn frei): untere Vertices vorne anheben
      const P = t.geo.attributes.position;
      for (let i = 0; i < P.count; i++) { const y = P.getY(i), z = P.getZ(i); if (y < 1.72 && z > 0) P.setY(i, y + z * 0.75); }
      t.geo.computeVertexNormals();
      b.add(t.geo, mtx(0, 0, hz), helmM, BH);
      if (!lo) {
        H.box(0.045, 0.035, 0.025, s.darkM, 0, 1.8, hz + 0.128, -0.3); // NVG-Halterung
        if (lk.goggles) { H.tube([{ p: [-0.1, 1.775, hz + 0.07], r: 0.012 }, { p: [-0.05, 1.795, hz + 0.128], r: 0.016 }, { p: [0.05, 1.795, hz + 0.128], r: 0.016 }, { p: [0.1, 1.775, hz + 0.07], r: 0.012 }], 4, s.darkM); }
      }
      break;
    }
    case 'm1': // US M1: tiefer runder Topf, gleichmäßige Krempe
      prof([[1.69, 0.146, 0.158], [1.705, 0.14, 0.152], [1.72, 0.128, 0.14], [1.78, 0.122, 0.134], [1.83, 0.098, 0.108], [1.862, 0.05, 0.056], [1.872, 0, 0]]);
      if (!lo) H.box(0.012, 0.09, 0.012, s.webM, 0.11, 1.65, hz + 0.03, 0, 0, 0.3); // Kinnriemen
      break;
    case 'brodie': // britischer Brodie: flache Schüssel mit breiter Krempe
      prof([[1.755, 0.2, 0.215], [1.765, 0.198, 0.212], [1.775, 0.12, 0.13], [1.81, 0.112, 0.122], [1.845, 0.08, 0.088], [1.86, 0, 0]]);
      break;
    case 'm35': { // Stahlhelm M35: Kuppel, kurzer Schirm, ausgestellter Nackenschutz (ohne Abzeichen)
      const p = [[1.66, 0.142, 0.155, -0.012], [1.675, 0.136, 0.15, -0.01], [1.71, 0.124, 0.138, 0], [1.76, 0.122, 0.135, 0], [1.81, 0.104, 0.115, 0], [1.85, 0.064, 0.072, 0], [1.866, 0, 0, 0]];
      const t = lathe(lo ? [p[0], p[3], p[6]] : p, seg);
      const P = t.geo.attributes.position;
      for (let i = 0; i < P.count; i++) { const y = P.getY(i), z = P.getZ(i); if (y < 1.7 && z > 0.02) P.setY(i, y + Math.min(0.09, z * 0.62)); }
      t.geo.computeVertexNormals();
      b.add(t.geo, mtx(0, 0, hz), helmM, BH);
      break;
    }
    case 'ssh40': case 'ssh68': // sowjetischer Stahlhelm: runde Kuppel, leicht ausgestellter Rand
      prof([[1.69, 0.134, 0.146], [1.705, 0.13, 0.142], [1.74, 0.124, 0.136], [1.79, 0.112, 0.124], [1.835, 0.08, 0.09], [1.866, 0, 0]]);
      if (lk.star && !lo) { const st = new THREE.CircleGeometry(0.03, 5); b.add(st, mtx(0, 1.775, hz + 0.132, -0.25, 0, PI / 2), s.starM, BH); }
      break;
    case 'para': // rundlicher Springerhelm ohne Krempe
      prof([[1.66, 0.118, 0.13], [1.72, 0.124, 0.138], [1.79, 0.112, 0.125], [1.84, 0.075, 0.084], [1.865, 0, 0]]);
      break;
    case 'pilotka': // Feldmütze (Schiffchen)
      H.tube([{ p: [0, 1.79, hz - 0.12], r: 0 }, { p: [0, 1.795, hz - 0.1], r: [0.06, 0.045] }, { p: [0, 1.805, hz], r: [0.074, 0.05] }, { p: [0, 1.8, hz + 0.1], r: [0.06, 0.045] }, { p: [0, 1.79, hz + 0.12], r: 0 }], lo ? 4 : 6, helmM, { ref: [1, 0, 0] });
      break;
    case 'cap': // Schirmmütze/Feldmütze (Offizier) bzw. Häftlingsmütze
    case 'peaked': {
      const big = kind === 'peaked';
      prof([[1.75, 0.092, 0.108], [1.8, 0.1, 0.118], [1.835, big ? 0.13 : 0.098, big ? 0.142 : 0.112], [1.852, big ? 0.13 : 0.09, big ? 0.142 : 0.1], [1.858, 0, 0]]);
      if (big && !lo) H.tube([{ p: [0, 1.788, hz + 0.115], r: [0.105, 0.012] }, { p: [0, 1.775, hz + 0.175], r: [0.085, 0.008] }], 6, s.darkM, { ref: [1, 0, 0], capStart: true, capEnd: true });
      else if (!lo) H.tube([{ p: [0, 1.775, hz + 0.1], r: [0.07, 0.008] }, { p: [0, 1.77, hz + 0.15], r: [0.06, 0.006] }], 6, helmM, { ref: [1, 0, 0], capStart: true, capEnd: true });
      break;
    }
    case 'patrol': // weiche Feldmütze mit Schirm (moderne Offiziere)
      prof([[1.74, 0.088, 0.106], [1.8, 0.094, 0.112], [1.84, 0.08, 0.096], [1.852, 0, 0]]);
      if (!lo) H.tube([{ p: [0, 1.765, hz + 0.1], r: [0.07, 0.008] }, { p: [0, 1.76, hz + 0.16], r: [0.06, 0.006] }], 6, helmM, { ref: [1, 0, 0], capStart: true, capEnd: true });
      break;
    case 'boonie': case 'panama': // Buschhut / „Panamka“
      prof([[1.725, 0.17, 0.18], [1.74, 0.15, 0.16], [1.755, 0.096, 0.112], [1.81, 0.094, 0.11], [1.845, 0.07, 0.08], [1.855, 0, 0]]);
      break;
    case 'beret': { // Barett, nach rechts gezogen
      const t = ellipsoid(0.115, 0.035, 0.12, lo ? 6 : 9, lo ? 3 : 4);
      b.add(t, mtx(0.02, 1.81, hz - 0.005, 0, 0, -0.22), s.beretM, BH);
      if (!lo) b.add(boxGeo(0.02, 0.022, 0.015), mtx(-0.06, 1.795, hz + 0.1), s.darkM, BH);
      break;
    }
    case 'ushanka':
      prof([[1.7, 0.118, 0.128], [1.76, 0.124, 0.134], [1.84, 0.112, 0.122], [1.875, 0.06, 0.066], [1.885, 0, 0]]);
      if (!lo) for (const sd of [-1, 1]) H.box(0.03, 0.1, 0.11, helmM, sd * 0.11, 1.69, hz - 0.01, 0, 0, sd * 0.1);
      break;
    case 'tanker': // gepolsterter Panzerhelm (Besatzung)
      prof([[1.64, 0.098, 0.11, -0.02], [1.7, 0.104, 0.118], [1.77, 0.1, 0.114], [1.83, 0.074, 0.086], [1.857, 0, 0]]);
      if (!lo) for (const sd of [-1, 1]) H.ell(0.025, 0.04, 0.04, s.darkM, sd * 0.1, 1.71, hz, 5, 3);
      break;
    case 'turban': // gewickelter Turban (neutral)
      prof([[1.74, 0.104, 0.12], [1.77, 0.13, 0.143], [1.81, 0.138, 0.15], [1.85, 0.124, 0.136], [1.885, 0.08, 0.092], [1.9, 0, 0]]);
      if (!lo) H.box(0.06, 0.2, 0.02, helmM, 0.03, 1.66, hz - 0.13, 0.15, 0, 0.05); // Tuchende
      break;
    case 'pakol': // gerollte Wollmütze
      prof([[1.765, 0.11, 0.12], [1.79, 0.124, 0.136], [1.83, 0.13, 0.142], [1.86, 0.124, 0.136], [1.874, 0.1, 0.11], [1.878, 0, 0]]);
      break;
    case 'none': default: break;
  }
}

// Trageausrüstung, Taschen, Rucksack, Armbinden, Rollen-Extras (Knochen Brust/Becken)
function buildGear(b, s, lo) {
  const lk = s.look, C = new Parts(b, BC), Pv = new Parts(b, BP);
  const vestM = s.vestM, pouchM = s.pouchM, webM = s.webM;
  const v = lk.vest;
  // ---- Weste/Koppel ----
  if (v === 'plate') { // Plattenträger mit Magazintaschen
    if (!lo) {
      addTube(b, [{ p: [0, 1.1, 0.012], r: [0.19, 0.13], w: W1(BC) }, { p: [0, 1.28, 0.016], r: [0.2, 0.135], w: W1(BC) }, { p: [0, 1.44, 0.008], r: [0.198, 0.122], w: W1(BC) }], 7, vestM, { capEnd: false });
      C.box(0.25, 0.11, 0.05, pouchM, 0, 1.17, 0.145); // Magazintaschen
      C.box(0.07, 0.12, 0.08, pouchM, -0.2, 1.14, -0.02); // Seitentasche
      if (lk.radio !== false) C.box(0.065, 0.14, 0.045, s.darkM, -0.13, 1.33, -0.14).cyl(0.004, 0.006, 0.35, s.darkM, -0.15, 1.58, -0.15, 0.1, 0, 0.1, 3); // Funkgerät + Antenne
    }
  } else if (v === 'lifchik' || v === 'chestrig') { // Brusttaschen-Weste
    if (!lo) {
      C.box(0.34, 0.2, 0.06, vestM, 0, 1.23, 0.125, -0.06);
      for (let i = -1; i <= 1; i++) C.box(0.085, 0.13, 0.04, pouchM, i * 0.1, 1.2, 0.165, -0.06);
      for (const sd of [-1, 1]) C.box(0.04, 0.3, 0.025, vestM, sd * 0.1, 1.42, 0.06, -0.35, 0, 0);
    }
  } else if (v === 'bandolier') {
    if (!lo) { C.tube([{ p: [-0.17, 1.47, -0.02], r: [0.03, 0.02] }, { p: [-0.02, 1.32, 0.13], r: [0.03, 0.02] }, { p: [0.15, 1.08, 0.12], r: [0.03, 0.02] }, { p: [0.17, 0.98, 0.0], r: [0.03, 0.02] }], 4, vestM); C.box(0.3, 0.12, 0.05, pouchM, 0, 1.18, 0.13); }
  } else if (v && v.startsWith('ww2')) { // Koppel, Tragegurte, Patronentaschen
    if (!lo) {
      addTube(b, [{ p: [0, 1.0, 0.004], r: [0.172, 0.118], w: W1(BP) }, { p: [0, 1.06, 0.006], r: [0.168, 0.116], w: W2(BP, BC, 0.5) }], 8, s.beltM);
      const strap = (sd, front) => C.tube([{ p: [sd * 0.1, 1.08, front ? 0.12 : -0.115], r: [0.024, 0.008] }, { p: [sd * 0.13, 1.33, front ? 0.128 : -0.12], r: [0.024, 0.008] }, { p: [sd * 0.15, 1.5, 0.0], r: [0.024, 0.012] }], 3, webM, { ref: [1, 0, 0] });
      for (const sd of [-1, 1]) { strap(sd, true); strap(sd, false); }
      if (v === 'ww2us') { for (let i = -2; i <= 2; i++) if (i) Pv.box(0.06, 0.07, 0.04, pouchM, i * 0.07, 1.02, 0.12 - Math.abs(i) * 0.01); }
      else if (v === 'ww2uk') { for (const sd of [-1, 1]) C.box(0.11, 0.13, 0.06, pouchM, sd * 0.1, 1.2, 0.14); }
      else if (v === 'ww2su') { for (const sd of [-1, 1]) Pv.box(0.08, 0.07, 0.04, pouchM, sd * 0.1, 1.03, 0.12); }
      else { for (const sd of [-1, 1]) Pv.box(0.12, 0.06, 0.035, s.beltM, sd * 0.09, 1.02, 0.115, 0, sd * 0.25, 0); } // Patronentaschen K98
      // Feldflasche + Spaten
      Pv.cyl(0.04, 0.04, 0.13, s.metalOD || pouchM, 0.16, 0.97, -0.08, 0, 0, 0, 5);
      if (v === 'ww2de' || v === 'ww2us') Pv.box(0.13, 0.16, 0.03, s.darkM, -0.08, 0.93, -0.14, 0, 0, 0);
      if (v === 'ww2de') { Pv.cyl(0.055, 0.055, 0.26, s.helmM, 0.15, 0.95, -0.15, 0, 0, 0, 5); Pv.box(0.16, 0.12, 0.06, s.packM, -0.14, 0.93, -0.06); } // Gasmaskenbüchse, Brotbeutel
    } else Pv.box(0.36, 0.06, 0.25, s.beltM, 0, 1.03, 0.005);
  }
  // ---- Rücken ----
  const pk = lk.pack;
  if (pk === 'assault') C.box(0.3, 0.32, 0.12, s.packM, 0, 1.28, -0.18);
  else if (pk === 'ruck') { C.box(0.32, 0.36, 0.16, s.packM, 0, 1.26, -0.2); if (!lo) C.box(0.28, 0.12, 0.06, s.packM, 0, 1.18, -0.3); }
  else if (pk === 'ww2') C.box(0.28, 0.24, 0.1, s.packM, 0, 1.34, -0.17);
  else if (pk === 'ww2de') { if (!lo) { C.box(0.24, 0.18, 0.08, s.packM, 0, 1.36, -0.16); C.tube([{ p: [-0.15, 1.46, -0.13], r: 0.03 }, { p: [0, 1.5, -0.15], r: 0.032 }, { p: [0.15, 1.46, -0.13], r: 0.03 }], 5, s.packM, { capStart: true, capEnd: true }); } }
  else if (pk === 'roll' && !lo) { // Mantelrolle über die Schulter (sowjetisch)
    const U = V(-0.42, 1, 0).normalize().multiplyScalar(0.33), R = [];
    for (let i = 0; i <= 10; i++) { const a = (i / 10) * PI * 2 + 0.3; R.push({ p: [U.x * Math.cos(a), 1.2 + U.y * Math.cos(a), 0.165 * Math.sin(a)], r: 0.045 }); }
    const t = tube(R, 5, {}); b.add(t.geo, new THREE.Matrix4(), s.packM, BC);
  }
  // Patu (Schultertuch) / lange Hemden: über buildCiv
  // ---- Kennzeichnungen ----
  if (!lo) {
    const band = (sd, col) => b.add(tube([{ p: [sd * SH_X, SH_Y - 0.1, SH_Z], r: 0.064 }, { p: [sd * SH_X, SH_Y - 0.17, SH_Z], r: 0.062 }], 5).geo, new THREE.Matrix4(), mat(col, 0.7, 0, 0, 2), sd < 0 ? BAL : BAR);
    if (lk.iff === 'ua') { band(1, 0xe8c41a); band(-1, 0x2f6cc8); }
    if (s.iffRU) { band(1, 0xe2e2dc); band(-1, 0xe2e2dc); }
    if (s.role.medic) band(-1, 0xf2f2ee); // neutrale weiße Armbinde (ohne Symbol)
  } else {
    if (lk.iff === 'ua') b.add(boxGeo(0.13, 0.07, 0.13), mtx(SH_X, SH_Y - 0.13, SH_Z), mat(0xe8c41a, 0.7), BAR);
    if (s.role.medic) b.add(boxGeo(0.13, 0.07, 0.13), mtx(-SH_X, SH_Y - 0.13, SH_Z), mat(0xf2f2ee, 0.7), BAL);
    if (s.iffRU) b.add(boxGeo(0.13, 0.07, 0.13), mtx(SH_X, SH_Y - 0.13, SH_Z), mat(0xe2e2dc, 0.7), BAR);
  }
  // ---- Rollen ----
  const r = s.role;
  if (r.medic && !lo) { for (const sd of [-1, 1]) Pv.box(0.1, 0.13, 0.09, mat(lk.civ ? 0x8a7a5a : 0xe0ddd2, 0.9, 0, 0.5, 2), sd * 0.19, 0.98, 0.02); C.box(0.3, 0.3, 0.13, mat(0xd8d4c8, 0.9, 0, 0.5, 2), 0, 1.28, -0.2); }
  if (r.engineer) { if (!lo) { C.box(0.32, 0.36, 0.16, s.packM, 0, 1.24, -0.22); C.cyl(0.015, 0.015, 0.62, s.woodM, 0.12, 1.25, -0.31, 0, 0, 0.12, 4); C.box(0.15, 0.18, 0.02, s.darkM, 0.16, 0.92, -0.31, 0, 0, 0.12); } else C.box(0.3, 0.3, 0.14, s.packM, 0, 1.25, -0.22); }
  if (r.detector && !lo) { C.cyl(0.012, 0.012, 1.1, s.darkM, -0.15, 1.2, -0.3, 0, 0, -0.2, 4); C.cyl(0.1, 0.1, 0.02, s.darkM, -0.03, 0.66, -0.31, 0, 0, -0.2, 8); }
  if (r.officer && !lo) { // Kartentasche, Pistolentasche
    Pv.box(0.16, 0.12, 0.03, s.beltM, -0.16, 0.94, 0.07, 0, 0.4, 0);
    Pv.box(0.05, 0.1, 0.07, s.beltM, 0.17, 0.97, 0.04);
  }
  if (r.radio && !lo) { C.box(0.24, 0.3, 0.12, s.darkM, 0, 1.3, -0.2).cyl(0.005, 0.007, 1.1, s.darkM, 0.08, 1.95, -0.22, 0.05, 0, 0.05, 3); }
  if (r.ew) { C.box(0.3, 0.42, 0.16, s.darkM, 0, 1.32, -0.22); if (!lo) { C.cyl(0.006, 0.008, 0.8, s.darkM, -0.09, 1.82, -0.24, 0.1, 0, 0.1, 3).cyl(0.006, 0.008, 0.65, s.darkM, 0.09, 1.76, -0.24, 0.05, 0, -0.15, 3); C.box(0.4, 0.06, 0.025, mat(0xe07818, 0.7, 0, 0, 2), 0, 1.44, 0.135); } }
  if (r.spool) { C.box(0.32, 0.36, 0.17, s.packM, 0, 1.28, -0.22); if (!lo) C.cyl(0.12, 0.12, 0.14, mat(0xd8822a, 0.6, 0.1, 0, 2), 0, 1.32, -0.34, PI / 2, 0, 0, 10); }
  if (r.mortar && !lo) C.cyl(0.17, 0.17, 0.035, s.darkM, 0, 1.25, -0.24, PI / 2, 0, 0, 10); // Bodenplatte auf dem Rücken
  if (r.ied && !lo) { C.box(0.3, 0.26, 0.14, mat(0x8c7a5a, 0.95, 0, 0.6, 2), 0, 1.24, -0.2); C.cyl(0.05, 0.05, 0.12, s.darkM, 0.1, 1.05, -0.28, PI / 2, 0, 0, 6); }
  if (r.slungRifle && !lo) { // Gewehr auf dem Rücken (Drohnenpilot/Beobachter)
    const k = new Parts(b, BC, mtx(0.05, 1.25, -0.2, 0, 0, 0.6)); k.box(0.04, 0.07, 0.75, s.darkM, 0, 0, 0, PI / 2 - 0.05, 0, 0);
  }
  // Zivil: Patu-Schultertuch
  if (lk.patu && !lo) C.tube([{ p: [-0.2, 1.42, -0.06], r: [0.05, 0.035] }, { p: [-0.06, 1.5, -0.02], r: [0.06, 0.04] }, { p: [0.1, 1.48, 0.02], r: [0.06, 0.04] }, { p: [0.22, 1.25, 0.04], r: [0.05, 0.035] }], 5, s.patuM, { capStart: true, capEnd: true });
}

// Lange Hemden (Perahan) / Mantelschöße über den Hüften – Rock, mitbewegt (Becken/Oberschenkel)
function buildSkirt(b, s, lo, len = 0.36, flare = 0.2) {
  const y0 = 1.04, y1 = y0 - len;
  const t = tube([{ p: [0, y0, 0.004], r: [0.16, 0.108] }, { p: [0, (y0 + y1) / 2 + 0.05, 0.004], r: [0.18, 0.125] }, { p: [0, y1, 0.0], r: [flare, flare * 0.72] }], lo ? 5 : 7);
  b.add(t.geo, new THREE.Matrix4(), s.uniM, (p) => { if (p.y > 0.95) return [BP, 1, 0, 0]; const k = clamp((0.95 - p.y) / 0.3, 0, 1) * 0.6 * clamp(Math.abs(p.x) / 0.1, 0, 1); return [BP, 1 - k, p.x < 0 ? BTL : BTR, k]; });
}

// ======================================================================================
// Waffen (Knochen „weapon“; lokaler Raum: Ursprung = Griff der rechten Hand, +z Mündung, +y oben)
// Rückgabe: { lh: Stützhand, butt: Schaftkappe (Anschlagpunkt), muzzle, style, lo: Fernform-Maße }
// ======================================================================================
const WM = {
  metal: mat(0x1f2022, 0.42, 0.65), metal2: mat(0x2c2e30, 0.5, 0.55), black: mat(0x1d1d1b, 0.6, 0.1), wood: mat(0x6b4a2c, 0.7, 0), woodL: mat(0x8a6238, 0.7, 0),
  olive: mat(0x535b3a, 0.75, 0.15), tan: mat(0x8c7b5a, 0.75, 0.05), sand: mat(0x9c8c64, 0.8, 0.05), green: mat(0x4a5636, 0.75, 0.15), optic: mat(0x0f1a16, 0.15, 0.8), grey: mat(0x585c5e, 0.5, 0.5),
};
function weaponDef(kind, s) {
  const furn = mat(s.look.furn || 0x23231f, s.look.furn === 0x6b4a2c || s.look.furn === 0x6f5334 ? 0.7 : 0.6, 0, 0, 2);
  const D = { lh: [0, 0.02, 0.26], butt: [0, 0.035, -0.3], muzzle: [0, 0.045, 0.62], style: 'rifle', lo: { z0: -0.3, z1: 0.62, h: 0.08 } };
  const F = (o) => Object.assign({}, D, o);
  const ak = (wood, len = 0.62) => (G) => { // AK-Familie
    G.box(0.045, 0.075, 0.42, WM.metal, 0, 0.05, 0.12); G.zc(0.011, len - 0.33, WM.metal, 0, 0.06, 0.33);
    G.box(0.052, 0.07, 0.2, wood ? WM.wood : furn, 0, 0.055, 0.3);
    G.box(0.035, 0.2, 0.06, wood ? WM.metal2 : furn, 0, -0.06, 0.12, 0.45, 0, 0); // Bogenmagazin
    G.box(0.04, 0.1, 0.045, furn, 0, -0.03, -0.0, -0.3, 0, 0); // Pistolengriff
    G.box(0.045, 0.07, 0.24, wood ? WM.wood : furn, 0, 0.02, -0.16, 0.12, 0, 0); // Schaft
  };
  switch (kind) {
    case 'none': return { none: true, style: 'none', lh: [0, 0, 0], butt: [0, 0, 0], muzzle: [0, 0, 0.3] };
    case 'ak74': return F({ geo: ak(false) });
    case 'ak74w': case 'akm': return F({ geo: ak(true, kind === 'akm' ? 0.6 : 0.63) });
    case 'ar': return F({ geo: (G) => { // AR-15/M4-Typ
      G.box(0.045, 0.08, 0.34, WM.metal, 0, 0.055, 0.1); G.box(0.05, 0.06, 0.24, furn, 0, 0.055, 0.36); G.zc(0.011, 0.16, WM.metal, 0, 0.06, 0.48);
      G.box(0.03, 0.16, 0.06, WM.metal, 0, -0.04, 0.12, 0.12, 0, 0); G.box(0.035, 0.09, 0.04, furn, 0, -0.03, 0.0, -0.35, 0, 0);
      G.box(0.04, 0.06, 0.22, furn, 0, 0.04, -0.17, 0.05, 0, 0); G.cyl(0.02, 0.02, 0.1, WM.optic, 0, 0.12, 0.12, PI / 2, 0, 0, 6); // Rotpunkt
    }, muzzle: [0, 0.06, 0.64] });
    case 'g36': return F({ geo: (G) => {
      G.box(0.05, 0.1, 0.48, WM.black, 0, 0.05, 0.12); G.zc(0.011, 0.2, WM.metal, 0, 0.06, 0.36); G.box(0.04, 0.06, 0.2, WM.black, 0, 0.14, 0.1); // Tragegriff/Optik
      G.box(0.03, 0.15, 0.06, mat(0x3a3a36, 0.4, 0), 0, -0.05, 0.12, 0.25, 0, 0); G.box(0.04, 0.06, 0.24, WM.black, 0, 0.04, -0.18);
    }, muzzle: [0, 0.06, 0.58] });
    case 'garand': case 'k98': case 'mosin': case 'enfield': case 'bolt': { // Repetier-/Selbstladegewehre mit Holzschaft
      const len = kind === 'mosin' ? 0.82 : kind === 'enfield' ? 0.66 : 0.72;
      return F({ geo: (G) => {
        G.box(0.05, 0.065, len - 0.1, WM.wood, 0, 0.035, (len - 0.1) / 2 - 0.08); G.zc(0.011, 0.2, WM.metal, 0, 0.06, len - 0.2); G.box(0.035, 0.035, 0.22, WM.metal, 0, 0.075, 0.08);
        G.box(0.045, 0.09, 0.3, WM.wood, 0, 0.0, -0.2, 0.18, 0, 0); if (kind === 'enfield') G.box(0.03, 0.06, 0.05, WM.metal, 0, -0.03, 0.12);
        if (kind === 'mosin') G.zc(0.006, 0.38, WM.metal, 0.0, 0.03, len); // Bajonett
      }, muzzle: [0, 0.06, len], lh: [0, 0.02, 0.32], lo: { z0: -0.32, z1: len, h: 0.07 } });
    }
    case 'thompson': return F({ geo: (G) => { G.box(0.05, 0.08, 0.32, WM.metal, 0, 0.05, 0.08); G.zc(0.016, 0.22, WM.metal, 0, 0.055, 0.24); G.box(0.03, 0.2, 0.05, WM.metal, 0, -0.07, 0.1); G.box(0.04, 0.06, 0.07, WM.wood, 0, -0.03, 0.26); G.box(0.045, 0.08, 0.26, WM.wood, 0, 0.02, -0.18, 0.12, 0, 0); }, lh: [0, -0.02, 0.24], muzzle: [0, 0.055, 0.46], lo: { z0: -0.3, z1: 0.46, h: 0.09 } });
    case 'ppsh': return F({ geo: (G) => { G.box(0.055, 0.07, 0.4, WM.wood, 0, 0.03, -0.05, 0.05, 0, 0); G.zc(0.024, 0.26, WM.metal, 0, 0.06, 0.14); G.cyl(0.085, 0.085, 0.06, WM.metal, 0, -0.06, 0.08, 0, 0, PI / 2, 10); G.box(0.04, 0.06, 0.18, WM.wood, 0, 0.0, -0.27, 0.15, 0, 0); }, lh: [0, -0.06, 0.08], muzzle: [0, 0.06, 0.42], lo: { z0: -0.35, z1: 0.42, h: 0.11 } });
    case 'mp40': return F({ geo: (G) => { G.box(0.045, 0.07, 0.3, WM.metal, 0, 0.05, 0.05); G.zc(0.014, 0.2, WM.metal, 0, 0.055, 0.2); G.box(0.03, 0.24, 0.045, WM.metal, 0, -0.1, 0.12); G.box(0.012, 0.04, 0.24, WM.metal, 0, 0.04, -0.16); }, lh: [0, -0.12, 0.12], muzzle: [0, 0.055, 0.4] });
    case 'sten': return F({ geo: (G) => { G.zc(0.022, 0.4, WM.metal, 0, 0.05, -0.02); G.box(0.2, 0.035, 0.04, WM.metal, -0.1, 0.05, 0.12); G.box(0.012, 0.05, 0.25, WM.metal, 0, 0.03, -0.18); }, lh: [-0.08, 0.04, 0.12], muzzle: [0, 0.05, 0.4] });
    case 'bar': case 'bren': case 'dp28': case 'mg42': case 'pkm': case 'mg4': case 'pkmB': { // MGs
      const L = kind === 'bren' ? 0.78 : kind === 'mg42' ? 0.78 : 0.75;
      return F({ style: 'mg', geo: (G) => {
        G.box(0.06, 0.1, 0.42, kind === 'mg4' ? WM.black : WM.metal, 0, 0.05, 0.08);
        if (kind === 'mg42' || kind === 'dp28') G.zc(0.026, L - 0.32, WM.metal2, 0, 0.06, 0.3, 7); else G.zc(0.016, L - 0.3, WM.metal, 0, 0.06, 0.3);
        if (kind === 'bar' || kind === 'bren' || kind === 'dp28') G.box(0.05, 0.08, 0.32, WM.wood, 0, 0.02, -0.2, 0.08, 0, 0); else G.box(0.05, 0.09, 0.26, kind === 'mg4' ? WM.black : furn, 0, 0.03, -0.18, 0.05, 0, 0);
        if (kind === 'bren') G.box(0.035, 0.16, 0.06, WM.metal, 0, 0.17, 0.08, -0.4, 0, 0);
        else if (kind === 'dp28') G.cyl(0.12, 0.12, 0.03, WM.metal2, 0, 0.12, 0.06, 0, 0, 0, 12);
        else if (kind === 'bar') G.box(0.04, 0.14, 0.07, WM.metal, 0, -0.06, 0.12);
        else G.box(0.11, 0.12, 0.13, kind === 'mg4' ? mat(0x6b6450, 0.8, 0) : s.look.civ ? mat(0x4a5636, 0.8) : mat(0x3f4532, 0.8, 0.1), -0.07, -0.06, 0.1); // Gurtkasten
        for (const sd of [-1, 1]) G.box(0.012, 0.012, 0.3, WM.metal, sd * 0.025, 0.02, L - 0.32, 0.25, 0, 0); // eingeklapptes Zweibein
      }, lh: [0, -0.01, 0.3], muzzle: [0, 0.06, L], butt: [0, 0.03, -0.33], lo: { z0: -0.33, z1: L, h: 0.11 } });
    }
    case 'sniper': case 'svd': case 'g82': { // Scharfschützengewehr mit Zielfernrohr
      const L = kind === 'g82' ? 1.05 : 0.9;
      return F({ geo: (G) => {
        G.box(0.05, 0.08, 0.55, kind === 'svd' ? WM.wood : furn, 0, 0.04, 0.12); G.zc(0.012, L - 0.38, WM.metal, 0, 0.06, 0.38);
        G.zc(0.022, 0.32, WM.black, 0, 0.13, -0.04, 7); G.cyl(0.028, 0.022, 0.06, WM.black, 0, 0.13, 0.3, PI / 2, 0, 0, 7); G.box(0.02, 0.05, 0.03, WM.metal, 0, 0.1, 0.12); // Zielfernrohr
        G.box(0.045, 0.1, 0.3, kind === 'svd' ? WM.wood : furn, 0, 0.01, -0.22, 0.08, 0, 0);
        if (kind === 'svd') G.box(0.03, 0.14, 0.05, WM.metal, 0, -0.05, 0.14, 0.2, 0, 0);
        else for (const sd of [-1, 1]) G.box(0.01, 0.01, 0.24, WM.metal, sd * 0.02, 0.02, L - 0.36, 0.2, 0, 0);
        if (kind === 'g82') G.box(0.05, 0.04, 0.06, WM.metal, 0, 0.06, L);
      }, muzzle: [0, 0.06, L], lh: [0, 0.0, 0.3], butt: [0, 0.03, -0.36], lo: { z0: -0.36, z1: L, h: 0.08 } });
    }
    case 'scoped_bolt': return F({ geo: (G) => { G.box(0.05, 0.065, 0.62, WM.wood, 0, 0.035, 0.23); G.zc(0.011, 0.2, WM.metal, 0, 0.06, 0.54); G.zc(0.02, 0.26, WM.black, 0, 0.12, -0.0, 7); G.box(0.045, 0.09, 0.3, WM.wood, 0, 0.0, -0.2, 0.18, 0, 0); }, muzzle: [0, 0.06, 0.74], lh: [0, 0.02, 0.32], lo: { z0: -0.32, z1: 0.74, h: 0.08 } });
    case 'pistol': return F({ style: 'pistol', geo: (G) => { G.box(0.03, 0.035, 0.17, WM.metal, 0, 0.06, 0.06); G.box(0.028, 0.1, 0.04, WM.metal, 0, 0.0, 0.0, -0.25, 0, 0); }, lh: [-0.02, -0.02, 0.0], butt: [0, 0, -0.05], muzzle: [0, 0.06, 0.15], lo: { z0: -0.02, z1: 0.15, h: 0.07 } });
    // ---- Rohrwaffen auf der Schulter (Griff = rechte Hand unter dem Rohr; Rohrachse y = +0.09) ----
    case 'rpg7': return F({ style: 'tube', geo: (G) => {
      G.zc(0.035, 0.95, WM.wood, 0, 0.09, -0.45, 7); G.lathe([[0, 0, 0], [0.04, 0.035], [0.12, 0.075], [0.28, 0.06], [0.36, 0.02], [0.4, 0]], 8, WM.green, 0, 0.09, 0.5, PI / 2, 0, 0); // Gefechtskopf
      G.cyl(0.065, 0.035, 0.18, WM.metal, 0, 0.09, -0.52, PI / 2, 0, 0, 8); G.box(0.03, 0.1, 0.04, WM.wood, 0, 0.02, 0.0, -0.2, 0, 0); G.box(0.03, 0.08, 0.04, WM.metal, 0, 0.03, 0.2); G.box(0.025, 0.05, 0.06, WM.metal, -0.04, 0.15, 0.08);
    }, lh: [0, 0.02, 0.22], butt: [0, 0.14, -0.15], muzzle: [0, 0.09, 0.9], lo: { tube: 0.05, z0: -0.6, z1: 0.9, y: 0.09 } });
    case 'bazooka': return F({ style: 'tube', geo: (G) => { G.zc(0.045, 1.38, WM.olive, 0, 0.1, -0.7, 8); G.cyl(0.06, 0.045, 0.1, WM.olive, 0, 0.1, 0.66, PI / 2, 0, 0, 8); G.box(0.04, 0.12, 0.05, WM.wood, 0, 0.03, 0.0, -0.2, 0, 0); G.box(0.04, 0.1, 0.05, WM.wood, 0, 0.03, 0.24); G.box(0.05, 0.08, 0.16, WM.wood, 0, 0.06, -0.26); }, lh: [0, 0.03, 0.24], butt: [0, 0.15, -0.15], muzzle: [0, 0.1, 0.7], lo: { tube: 0.05, z0: -0.7, z1: 0.7, y: 0.1 } });
    case 'panzerschreck': return F({ style: 'tube', geo: (G) => { G.zc(0.05, 1.5, WM.olive, 0, 0.1, -0.8, 8); G.box(0.36, 0.34, 0.015, WM.olive, -0.08, 0.14, 0.12); G.box(0.04, 0.12, 0.05, WM.metal, 0, 0.03, 0.0, -0.2, 0, 0); G.box(0.04, 0.1, 0.05, WM.metal, 0, 0.03, 0.26); }, lh: [0, 0.03, 0.26], butt: [0, 0.15, -0.15], muzzle: [0, 0.1, 0.7], lo: { tube: 0.055, z0: -0.8, z1: 0.7, y: 0.1 } });
    case 'piat': return F({ style: 'tube', geo: (G) => { G.box(0.09, 0.1, 0.8, WM.olive, 0, 0.08, -0.05); G.zc(0.045, 0.3, WM.olive, 0, 0.08, 0.35, 7); G.box(0.08, 0.06, 0.18, WM.metal, 0, 0.1, -0.5); G.box(0.04, 0.1, 0.05, WM.metal, 0, 0.0, 0.0, -0.2, 0, 0); }, lh: [0, 0.0, 0.3], butt: [0, 0.12, -0.15], muzzle: [0, 0.08, 0.65], lo: { tube: 0.06, z0: -0.55, z1: 0.65, y: 0.08 } });
    case 'faust': return F({ style: 'tube', geo: (G) => { G.zc(0.025, 0.85, WM.olive, 0, 0.09, -0.4, 6); G.lathe([[0, 0, 0], [0.04, 0.05], [0.14, 0.075], [0.24, 0.05], [0.28, 0]], 8, WM.olive, 0, 0.09, 0.42, PI / 2, 0, 0); G.box(0.02, 0.06, 0.04, WM.metal, 0, 0.14, 0.2); }, lh: [0, 0.03, 0.22], butt: [0, 0.14, -0.15], muzzle: [0, 0.09, 0.66], lo: { tube: 0.05, z0: -0.4, z1: 0.7, y: 0.09 } });
    case 'pzf3': return F({ style: 'tube', geo: (G) => { G.zc(0.05, 1.1, WM.olive, 0, 0.1, -0.55, 8); G.lathe([[0, 0, 0], [0.04, 0.055], [0.12, 0.055], [0.3, 0.05], [0.36, 0]], 8, WM.olive, 0, 0.1, 0.55, PI / 2, 0, 0); G.box(0.09, 0.13, 0.22, WM.black, -0.08, 0.13, 0.05); G.box(0.04, 0.12, 0.05, WM.black, 0, 0.02, 0.0, -0.2, 0, 0); }, lh: [0, 0.02, 0.28], butt: [0, 0.16, -0.15], muzzle: [0, 0.1, 0.9], lo: { tube: 0.055, z0: -0.55, z1: 0.9, y: 0.1 } });
    case 'milan': return F({ style: 'tube', geo: (G) => { G.zc(0.065, 1.0, WM.olive, 0, 0.12, -0.4, 8); G.box(0.24, 0.2, 0.28, WM.green, -0.04, 0.12, -0.38); G.box(0.08, 0.06, 0.1, WM.optic, -0.05, 0.25, -0.38); G.box(0.04, 0.12, 0.05, WM.black, 0, 0.02, 0.0, -0.2, 0, 0); }, lh: [0, 0.0, 0.3], butt: [0, 0.2, -0.15], muzzle: [0, 0.12, 0.6], lo: { tube: 0.07, z0: -0.5, z1: 0.6, y: 0.12 } });
    case 'spg9': return F({ style: 'tube', geo: (G) => { G.zc(0.05, 1.7, WM.green, 0, 0.1, -0.9, 8); G.cyl(0.08, 0.05, 0.2, WM.metal, 0, 0.1, -0.95, PI / 2, 0, 0, 8); G.box(0.04, 0.12, 0.05, WM.metal, 0, 0.02, 0.0, -0.2, 0, 0); }, lh: [0, 0.02, 0.3], butt: [0, 0.16, -0.15], muzzle: [0, 0.1, 0.8], lo: { tube: 0.055, z0: -1.0, z1: 0.8, y: 0.1 } });
    case 'javelin': return F({ style: 'tube', geo: (G) => { G.zc(0.07, 1.2, WM.sand, 0, 0.11, -0.45, 9); G.cyl(0.085, 0.085, 0.07, WM.sand, 0, 0.11, 0.72, PI / 2, 0, 0, 9); G.box(0.22, 0.2, 0.26, WM.olive, -0.12, 0.12, -0.05); G.zc(0.035, 0.12, WM.optic, -0.12, 0.17, 0.08, 6); G.box(0.04, 0.12, 0.05, WM.black, 0, 0.02, 0.0, -0.2, 0, 0); }, lh: [-0.06, 0.04, 0.26], butt: [0, 0.18, -0.15], muzzle: [0, 0.11, 0.78], lo: { tube: 0.07, z0: -0.45, z1: 0.78, y: 0.11 } });
    case 'kornet': return F({ style: 'tube', geo: (G) => { G.zc(0.075, 1.15, WM.green, 0, 0.11, -0.5, 9); G.box(0.2, 0.18, 0.22, WM.green, -0.1, 0.12, -0.1); G.box(0.06, 0.06, 0.08, WM.optic, -0.1, 0.24, -0.06); G.box(0.04, 0.12, 0.05, WM.black, 0, 0.02, 0.0, -0.2, 0, 0); }, lh: [0, 0.03, 0.3], butt: [0, 0.18, -0.15], muzzle: [0, 0.11, 0.65], lo: { tube: 0.075, z0: -0.5, z1: 0.65, y: 0.11 } });
    case 'manpads': case 'stinger': case 'igla': { // tragbare Fla-Rakete: dünnes langes Rohr, Griffstück, Freund-Feind-Antenne
      const ru = kind === 'igla';
      return F({ style: 'tube', geo: (G) => { G.zc(0.04, 1.5, ru ? WM.green : WM.olive, 0, 0.1, -0.6, 8); G.cyl(0.07, 0.04, 0.16, ru ? WM.green : WM.olive, 0, 0.1, -0.68, PI / 2, 0, 0, 8); G.box(0.04, 0.15, 0.1, WM.black, 0, 0.0, 0.0, -0.1, 0, 0); G.box(0.03, 0.08, 0.08, WM.black, 0, 0.02, 0.3); if (!ru) G.box(0.14, 0.008, 0.1, WM.grey, -0.1, 0.2, 0.3, 0, 0, 0.3); else G.box(0.03, 0.06, 0.05, WM.metal, -0.06, 0.16, 0.1); }, lh: [0, 0.03, 0.3], butt: [0, 0.15, -0.15], muzzle: [0, 0.1, 0.9], lo: { tube: 0.045, z0: -0.7, z1: 0.9, y: 0.1 } });
    }
    case 'ptrd': return F({ style: 'tube', geo: (G) => { G.zc(0.018, 1.3, WM.metal, 0, 0.09, 0.1); G.box(0.06, 0.09, 0.5, WM.metal, 0, 0.07, -0.05); G.box(0.05, 0.12, 0.25, WM.wood, 0, 0.04, -0.4); G.cyl(0.035, 0.035, 0.12, WM.metal, 0, 0.09, 1.38, PI / 2, 0, 0, 6); for (const sd of [-1, 1]) G.box(0.012, 0.012, 0.32, WM.metal, sd * 0.03, 0.06, 0.5, 0.15, 0, 0); }, lh: [0, 0.03, 0.3], butt: [0, 0.1, -0.5], muzzle: [0, 0.09, 1.42], lo: { z0: -0.5, z1: 1.42, h: 0.07 } });
    case 'mortar': return F({ style: 'mortar', geo: (G) => { G.zc(0.045, 0.75, WM.metal2, 0, 0.06, -0.15, 8); G.cyl(0.055, 0.045, 0.06, WM.metal2, 0, 0.06, 0.6, PI / 2, 0, 0, 8); G.box(0.02, 0.32, 0.02, WM.metal, 0.06, -0.12, 0.35, 0.2, 0, 0.2); G.box(0.02, 0.32, 0.02, WM.metal, -0.06, -0.12, 0.35, 0.2, 0, -0.2); }, lh: [0, 0.02, 0.35], butt: [0, 0.1, -0.1], muzzle: [0, 0.06, 0.62], lo: { tube: 0.05, z0: -0.15, z1: 0.62, y: 0.06 } });
    case 'tablet': return F({ style: 'tablet', geo: (G) => { G.box(0.26, 0.018, 0.18, WM.black, -0.06, 0.0, 0.06); G.box(0.23, 0.004, 0.15, mat(0x1a3040, 0.15, 0.4), -0.06, 0.011, 0.06); G.box(0.12, 0.04, 0.08, WM.black, -0.06, -0.03, -0.06); G.cyl(0.006, 0.006, 0.22, WM.black, 0.05, 0.1, -0.06, 0, 0, 0, 3); }, lh: [-0.13, 0, 0.0], butt: [-0.06, 0, -0.1], muzzle: [-0.06, 0.02, 0.15], lo: { z0: -0.05, z1: 0.15, h: 0.03, w: 0.26, x: -0.06 } });
    case 'ewgun': return F({ geo: (G) => { G.box(0.07, 0.12, 0.5, WM.tan, 0, 0.05, 0.12); G.box(0.24, 0.24, 0.06, WM.tan, 0, 0.06, 0.42); G.box(0.2, 0.2, 0.02, WM.black, 0, 0.06, 0.455); G.box(0.04, 0.1, 0.05, WM.black, 0, -0.03, 0.0, -0.3, 0, 0); G.box(0.04, 0.07, 0.2, WM.black, 0, 0.04, -0.16); }, muzzle: [0, 0.06, 0.46], lo: { z0: -0.26, z1: 0.46, h: 0.16 } });
    default: return F({ geo: ak(false) });
  }
}
function buildWeapon(b, wd, lo) {
  if (wd.none) return;
  const G = new Parts(b, BW_);
  // Atlas-UV im Waffenraum: neutrales Stofffeld/ohne Textur (Waffen tw=0) – keine Umrechnung nötig
  if (lo) {
    const l = wd.lo;
    if (l.tube) G.zc(l.tube, l.z1 - l.z0, WM.olive, 0, l.y, l.z0, 4);
    else G.box(l.w || 0.04, l.h * 0.75, l.z1 - l.z0, WM.metal, l.x || 0, 0.03, (l.z0 + l.z1) / 2);
    return;
  }
  wd.geo(G);
}
// Fernglas (Knochen „prop“, lokaler Raum: Mitte zwischen den Okularen, +z Blickrichtung)
function buildProp(b, s, lo) {
  if (!s.role.binoc || lo) return;
  const G = new Parts(b, BPR);
  for (const sd of [-1, 1]) G.zc(0.028, 0.13, mat(0x24262a, 0.5, 0.3), sd * 0.035, 0, -0.05, 6);
  G.box(0.05, 0.02, 0.06, mat(0x24262a, 0.5, 0.3), 0, 0.01, 0.0);
}

// ======================================================================================
// Ausprägung (Spec) -> Geometrie (Nah/Fern, geteilt) + Material
// ======================================================================================
const _protos = new Map();
function lookFor(o) {
  const lk = Object.assign({}, L[o.look] || L.UA, o.lookOver || {});
  return lk;
}
function makeProto(o) {
  const key = JSON.stringify(o);
  let pr = _protos.get(key);
  if (pr) return pr;
  const lk = lookFor(o);
  const h = hashStr(key);
  const role = o.role || {};
  // Zivil: Farbvarianten
  let uni = lk.uni, trou = lk.trou || lk.uni, headCol = lk.helmCol;
  if (lk.civ) { uni = CIV_SHIRT[(o.variant ?? h) % CIV_SHIRT.length]; trou = CIV_TROU[((o.variant ?? h) >> 3) % CIV_TROU.length]; }
  const helmet = o.helmet || lk.helmet;
  if (helmet === 'turban') headCol = TURBAN[((o.variant ?? h) >> 5) % TURBAN.length];
  else if (helmet === 'pakol') headCol = PAKOL[((o.variant ?? h) >> 5) % PAKOL.length];
  else if (helmet === 'panama' || helmet === 'boonie' || helmet === 'patrol') headCol = lk.pat ? 0xffffff : (lk.uni || 0x6e6a52);
  else if (helmet === 'peaked') headCol = o.capCol || lk.capCol || lk.uni || 0x55583e;
  else if (helmet === 'tanker') headCol = o.look === 'RU' || o.look === 'SA' || o.look === 'SU' ? 0x4a4a3a : 0x5a5440;
  else if (helmet === 'pilotka' || helmet === 'ushanka') headCol = helmet === 'ushanka' ? 0x5b5346 : lk.uni;
  const atlasKey = `${o.look}|${lk.pat || ''}|${lk.helmPat || ''}|${lk.beard ? 'b' : ''}|${lk.uni || ''}`;
  const tex = atlasTex(atlasKey, { f0: lk.pat ? { pat: lk.pat } : { col: 0xe4e4e4, amp: 26 }, f1: lk.helmPat ? { pat: lk.helmPat } : { col: 0xe4e4e4, amp: 18 }, beard: lk.beard });
  const patTex = !!lk.pat;
  const s = {
    look: lk, role, helmet,
    uniM: patTex ? mat(0xffffff, 0.95, 0, 1, 0) : mat(uni, 0.95, 0, 0.85, 2),
    trouM: patTex ? mat(0xf4f4f4, 0.95, 0, 1, 0) : mat(trou, 0.95, 0, 0.85, 2),
    skinM: mat(lk.skin, 0.7, 0, 0, 2), faceM: mat(lk.skin, 0.68, 0, 1, 3),
    bootM: mat(lk.bootCol, 0.75, 0.05, 0.4, 2), gloveM: lk.gloves ? mat(lk.gloves, 0.85, 0, 0.5, 2) : null,
    helmM: (helmet === 'modern' || ((helmet === 'panama' || helmet === 'boonie' || helmet === 'patrol') && lk.helmPat)) ? mat(0xffffff, 0.9, 0, 1, 1) : mat(headCol || 0x555a40, ['m1', 'brodie', 'm35', 'ssh40', 'ssh68', 'para'].includes(helmet) ? 0.62 : 0.95, ['m1', 'brodie', 'm35', 'ssh40', 'ssh68', 'para'].includes(helmet) ? 0.2 : 0, 0.5, 2),
    beretM: mat(o.beretCol || lk.beretCol || 0x7a1f2b, 0.95, 0, 0.6, 2),
    vestM: mat(lk.vestCol || 0x5a5a44, 0.9, 0, 0.7, 2), pouchM: mat(lk.pouchCol || 0x5a5a44, 0.9, 0, 0.7, 2),
    webM: mat(lk.vestCol || 0x8a7f5a, 0.9, 0, 0.6, 2), beltM: mat(lk.vest === 'ww2de' ? 0x2a2420 : lk.vest === 'ww2su' ? 0x5a4330 : (lk.vestCol || 0x6a5a40), 0.8, 0, 0.5, 2),
    packM: mat(lk.packCol || 0x5a5a44, 0.92, 0, 0.7, 2), darkM: mat(0x262724, 0.6, 0.2, 0, 2), woodM: mat(0x7a5d3a, 0.85, 0, 0, 2),
    metalOD: mat(0x55583e, 0.6, 0.3, 0, 2), starM: mat(0xb3161b, 0.6, 0, 0, 2), patuM: mat(PATU[h % PATU.length], 0.95, 0, 0.8, 2),
    iffRU: !!o.iffRU,
  };
  const wd = weaponDef(o.weapon || lk.rifle, s);
  const build = (lo) => {
    const b = new Builder();
    const parts = {}; let t0 = 0; const mark = (k) => { parts[k] = b.tris - t0; t0 = b.tris; };
    buildBody(b, s, lo); mark('body');
    if (lk.civ || o.skirt) buildSkirt(b, s, lo, lk.civ ? 0.4 : 0.3, lk.civ ? 0.22 : 0.19);
    buildHeadgear(b, s, lo); mark('head');
    buildGear(b, s, lo); mark('gear');
    buildWeapon(b, wd, lo); mark('weapon');
    buildProp(b, s, lo); mark('prop');
    const g = b.build(); g.userData.parts = parts; return g;
  };
  pr = { near: build(false), far: build(true), tex, wd, key, scale: o.scale || 1.45 };
  _protos.set(key, pr);
  return pr;
}

// ======================================================================================
// Rig: Haltung aus Spielzustand -> Knochenmatrizen (nur bei Änderung)
// ======================================================================================
const DUMMY_BONES = Array.from({ length: NB }, () => new THREE.Bone());
const ID_INV = Array.from({ length: NB }, () => new THREE.Matrix4());
const Q = () => new THREE.Quaternion();
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _qa = Q(), _qb = Q(), _qc = Q(), _va = V(), _vb = V(), _vc = V(), _vd = V(), _ml = new THREE.Matrix4(), _down = V(0, -1, 0);
const qx = (q, a) => q.set(Math.sin(a / 2), 0, 0, Math.cos(a / 2));
const qy = (q, a) => q.set(0, Math.sin(a / 2), 0, Math.cos(a / 2));
const qz = (q, a) => q.set(0, 0, Math.sin(a / 2), Math.cos(a / 2));
const qeul = (q, x, y, z) => q.setFromEuler(_e0.set(x, y, z, 'YXZ'));

// Haltetabellen je Waffenstil (Brustraum = Körper-Bind-Raum): Ankerpunkt (Schaftkappe / Griff) + Orientierung
const SHOULDER_POCKET = V(0.115, 1.405, 0.1);
function weaponPlacement(style, state, wd, out) {
  // out: { p: Vector3 (Griffposition), q: Quaternion }
  const q = out.q, p = out.p;
  if (state === 'ready' && wd.ready) { q.copy(wd.ready.q); p.copy(wd.ready.p); return; } // V5-T5: eigene Trageweise (SS-Stil: Gewehr schräg vor dem Körper)
  if (style === 'rifle' || style === 'mg') {
    if (state === 'aim') { qy(q, 0.04); p.copy(SHOULDER_POCKET).sub(_va.fromArray(wd.butt).applyQuaternion(q)); }
    else if (style === 'mg') { qeul(q, 0.18, -0.22, 0.1); p.set(0.17, 1.03, 0.2); }
    else { qeul(q, 0.42, -0.8, 0.35); p.set(0.16, 1.12, 0.2); }
  } else if (style === 'tube' || style === 'mortar') {
    if (style === 'mortar' && state !== 'aim') { qeul(q, -0.95, -0.1, 0); p.set(0.14, 1.27, 0.12); }
    else { qeul(q, state === 'aim' ? 0 : -0.12, 0.02, 0); p.set(0.16, SH_Y + 0.04, 0.02).sub(_va.fromArray(wd.butt).applyQuaternion(q)).add(_vb.set(0, 0, 0.0)); }
  } else if (style === 'pistol') {
    if (state === 'aim') { qy(q, -0.05); p.set(0.05, 1.4, 0.5); }
    else { qeul(q, 1.25, 0, 0); p.set(SH_X + 0.03, 0.9, 0.06); }
  } else if (style === 'tablet') { qeul(q, -0.75, 0, 0); p.set(0.06, 1.16, 0.3); }
  else { q.identity(); p.set(0.2, 0.85, 0.05); }
}

class Rig {
  constructor(body, legs, wd, skeleton) {
    this.body = body; this.legs = legs; this.wd = wd; this.sk = skeleton;
    this.q = Array.from({ length: NB }, Q); this.off = Array.from({ length: NB }, () => V());
    this.M = Array.from({ length: NB }, () => new THREE.Matrix4());
    this.aimW = 0; this.walkW = 0; this.deadW = 0; this.binoW = 0; this.t = 0; this.key = '';
    this.wp = { p: V(), q: Q() }; this.wp2 = { p: V(), q: Q() };
    this.style = wd.style; this.ck = -1; this.fk = null;
    this.cache = wd.poseCache || (wd.poseCache = new Map()); // je Ausprägung geteilt
  }
  update() {
    const body = this.body, u = body.userData.unit;
    const now = performance.now(); let dt = this.t ? (now - this.t) / 1000 : 1; this.t = now; dt = clamp(dt, 0, 0.25);
    const bp = body.rotation.x;
    const dead = u ? u.alive === false : bp < -0.4;
    let p = dead ? 0 : (u && u._pose != null ? u._pose : (bp > 0.32 ? 1 + (bp - 0.32) / 1.13 : Math.max(0, bp / 0.32)));
    if (u && u.garrison) p = 0;
    const moving = !dead && (u ? !!u.moving : Math.abs(this.legs[0].rotation.x) > 0.02);
    let ph;
    if (u && u.animT != null) ph = u.animT * 9; else { const s = clamp(this.legs[0].rotation.x / 0.6, -1, 1); ph = Math.asin(s); }
    const aim = !dead && !moving && u && (u.aiming || u.garrison) ? 1 : 0;
    const bino = !dead && !moving && u && u.bino && u.bino.on ? 1 : 0;
    const thr = u && u._throwT != null && u.game ? (u.game.time - u._throwT) : 99;
    const k = Math.min(1, dt * 7);
    this.aimW += (aim - this.aimW) * k; this.walkW += ((moving ? 1 : 0) - this.walkW) * Math.min(1, dt * 9);
    this.deadW += ((dead ? 1 : 0) - this.deadW) * Math.min(1, dt * 6); this.binoW += (bino - this.binoW) * k;
    if (Math.abs(this.aimW - aim) < 0.01) this.aimW = aim; if (Math.abs(this.walkW - (moving ? 1 : 0)) < 0.01) this.walkW = moving ? 1 : 0;
    if (Math.abs(this.deadW - (dead ? 1 : 0)) < 0.01) this.deadW = dead ? 1 : 0; if (Math.abs(this.binoW - bino) < 0.01) this.binoW = bino;
    const throwW = thr >= 0 && thr < 0.7 ? Math.sin(Math.min(1, thr / 0.7) * PI) : 0;
    const aw = this.aimW, ww = this.walkW, dw = this.deadW, bw = this.binoW;
    // Ruhige Zustände (Gewichte 0/1, Pose 0/1/2): Phase auf 32 Stufen je Schrittzyklus gerastert, Knochenmatrizen je Ausprägung
    // geteilt zwischengespeichert – laufende/stehende/liegende Trupps kosten dann nur eine Kopie (bzw. nichts, wenn unverändert).
    if ((p === 0 || p === 1 || p === 2) && (aw === 0 || aw === 1) && (ww === 0 || ww === 1) && (dw === 0 || dw === 1) && (bw === 0 || bw === 1) && throwW === 0) {
      const pi = ww ? (((Math.round(ph / (2 * PI) * 32) % 32) + 32) % 32) : 32;
      const ck = ((((p * 2 + aw) * 2 + ww) * 2 + dw) * 2 + bw) * 33 + pi + (body.userData.sit ? 100000 : 0);
      if (ck === this.ck) return;
      this.ck = ck; this.fk = null;
      let m = this.cache.get(ck);
      if (!m) {
        this.solve(p, bp, ww ? pi / 32 * 2 * PI : ph, moving, 0, 99);
        this.compose(false);
        m = new Float32Array(this.sk.boneMatrices.subarray(0, NB * 16));
        if (this.cache.size < 800) this.cache.set(ck, m);
      } else this.sk.boneMatrices.set(m);
      if (this.sk.boneTexture) this.sk.boneTexture.needsUpdate = true;
      return;
    }
    this.ck = -1;
    const fk = this.fkArr || (this.fkArr = new Float32Array(9));
    const nv = [p, bp, body.position.y, ww ? ph : 0, aw, ww, dw, bw, throwW];
    let same = this.fk === fk;
    for (let i = 0; i < 9; i++) { if (Math.abs(fk[i] - nv[i]) > 1e-4) same = false; fk[i] = nv[i]; }
    if (same) return;
    this.fk = fk;
    this.solve(p, bp, ph, moving, throwW, thr);
    this.compose();
  }
  // Körperraum <- „Bodenraum“ (Wurzel/inner, ohne Skalierung): Rx(-bp)·(v - bodyPos)
  toBody(v) { const b = this.body; v.y -= b.position.y; v.z -= b.position.z; const c = Math.cos(-b.rotation.x), s = Math.sin(-b.rotation.x); const y = v.y * c - v.z * s, z = v.y * s + v.z * c; v.y = y; v.z = z; return v; }
  solve(p, bp, ph, moving, throwW, thr) {
    const q = this.q, off = this.off, wd = this.wd;
    for (let i = 0; i < NB; i++) { q[i].identity(); off[i].set(0, 0, 0); }
    const wS = clamp(1 - p, 0, 1), wC = clamp(1 - Math.abs(p - 1), 0, 1), wP = clamp(p - 1, 0, 1);
    const walk = this.walkW, aimW = this.aimW, deadW = this.deadW;
    const crawl = wP > 0.5 && moving;
    const sn = Math.sin(ph), cs = Math.cos(ph);
    // ---------------- Rumpf/Kopf ----------------
    const lean = walk * (crawl ? 0 : 0.13) * (1 - wP) - wC * 0.26 * (1 - walk * 0.4); // Laufen vorgebeugt, geduckt aufgerichtet
    const twist = aimW * (this.style === 'rifle' || this.style === 'mg' ? 0.32 : this.style === 'pistol' ? 0.12 : 0.18) * (1 - wP);
    qeul(q[BC], lean + walk * 0.03 * Math.sin(ph * 2) * (1 - wP), twist + walk * 0.06 * sn * (1 - wP), 0);
    // Kopf: Blick waagerecht (Körperneigung ausgleichen), beim Zielen leicht zur Waffe
    const headPitch = -(bp + lean) * (wP > 0 ? 0.82 : 0.9) + (this.style === 'tablet' ? 0.38 * (1 - this.binoW) : 0) + aimW * 0.1 - this.binoW * 0.05;
    qeul(q[BH], clamp(headPitch, -1.25, 0.6), -twist * 0.85, aimW * (this.style === 'rifle' ? 0.12 : 0));
    // ---------------- Beine ----------------
    const thighs = [q[BTL], q[BTR]], shins = [q[BSL], q[BSR]], feet = [q[BFL], q[BFR]];
    // Stand / Laufen (FK)
    const legStand = (i, out) => {
      const sd = i ? 1 : -1;
      const sgn = i ? -1 : 1; // linkes Bein = unit.legs[0] (sin), rechtes = -sin
      let th = -0.06 * (1 - walk), kn = 0.06, ft = 0;
      if (aimW > 0 && !walk) { th += (i ? 0.12 : -0.18) * aimW; kn += 0.12 * aimW; }
      if (walk > 0) {
        const s2 = sgn * sn, c2 = sgn * cs;
        const wth = -0.12 + 0.55 * s2, wkn = 0.12 + 1.15 * Math.pow(Math.max(0, -c2), 1.4) + 0.22 * Math.max(0, c2) * Math.max(0, -s2);
        const wft = -(wth + wkn) * 0.85 + 0.55 * Math.max(0, s2) * Math.max(0, c2 + 0.3);
        th = th * (1 - walk) + wth * walk; kn = kn * (1 - walk) + wkn * walk; ft = ft * (1 - walk) + wft * walk;
      }
      // Körperneigung (geduckt) für die Beine ausgleichen
      th -= bp * (1 - wP) * 0.9;
      out.push(qeul(Q(), th, 0, sd * -0.03), qx(Q(), kn), qx(Q(), ft - (th + kn) * 0 ));
    };
    // Hocke (IK auf Bodenpunkte)
    const legCrouch = (i, out) => {
      const sd = i ? 1 : -1;
      const tgt = this.toBody(_va.set(sd * 0.14, ANKLE_Y + 0.01, i ? -0.05 : 0.46));
      if (moving) tgt.z += (i ? 1 : -1) * 0.1 * sn;
      const hip = PIVOT[i ? BTR : BTL];
      const pole = this.toBody(_vb.set(sd * 0.25, 0.4, 1.5)).sub(this.toBody(_vc.set(0, 0, 0))).normalize();
      const [q1, q2] = ik2(hip, tgt, L_THIGH, L_SHIN, pole);
      // Fuß flach zum Boden (rechts auf den Zehen)
      const qf = Q().copy(q1).multiply(q2).invert().multiply(qx(Q(), -bp + (i ? -0.5 : 0)));
      out.push(q1, q2, qf);
    };
    // Bauchlage / Kriechen
    const legProne = (i, out) => {
      const sd = i ? 1 : -1;
      if (crawl) {
        const s2 = (i ? -1 : 1) * sn, up = Math.max(0, s2);
        out.push(qeul(Q(), 0.05, 0, sd * (0.12 + 0.75 * up)), qeul(Q(), 0, 0, -sd * 1.5 * up), qeul(Q(), 0.4, sd * 0.8, 0));
      } else out.push(qeul(Q(), 0.04, 0, sd * 0.13), qx(Q(), 0.06), qeul(Q(), 0.5, sd * 0.9, 0));
    };
    for (let i = 0; i < 2; i++) {
      const A = [], B = [], C = [];
      legStand(i, A);
      let r = A;
      if (wC > 0 && p <= 1) { legCrouch(i, B); r = A.map((qq, j) => qq.slerp(B[j], Math.min(1, p))); }
      if (wP > 0) { const base = p <= 1 ? r : (legCrouch(i, B), B); legProne(i, C); r = base.map((qq, j) => qq.slerp(C[j], wP)); }
      thighs[i].copy(r[0]); shins[i].copy(r[1]); feet[i].copy(r[2]);
      if (this.body.userData.sit) { qeul(thighs[i], -1.5, 0, (i ? 1 : -1) * 0.12); qx(shins[i], 1.45); qx(feet[i], 0.05); } // sitzend (Fahrzeug-Besatzung)
    }
    // ---------------- Waffe + Arme ----------------
    const style = this.style;
    const wp = this.wp, wp2 = this.wp2;
    // Grundhaltung (bereit) und Anschlag (Zielen) mischen; Gehen: bereit + Wippen
    weaponPlacement(style, 'ready', wd, wp); weaponPlacement(style, 'aim', wd, wp2);
    wp.p.lerp(wp2.p, aimW); wp.q.slerp(wp2.q, aimW);
    if (walk > 0 && !crawl) { wp.p.y += 0.012 * Math.sin(ph * 2) * walk; wp.q.multiply(qy(_qa, 0.05 * sn * walk)); }
    // Rumpfdrehung beim Zielen ausgleichen (Waffe/Blick nach vorn)
    if (twist) { wp.q.premultiply(qy(_qa, -twist)); wp.p.applyQuaternion(_qa); }
    // geduckt: Waffe trotz Körperneigung waagerecht halten (im Brustraum gegendrehen)
    const tilt = (bp + lean) * (1 - wP);
    if (Math.abs(tilt) > 1e-4 && aimW > 0) { _qb.copy(qx(_qa, -tilt * aimW)); wp.q.premultiply(_qb); wp.p.sub(PIVOT[BC]).applyQuaternion(_qb).add(PIVOT[BC]); }
    // Bauchlage: Waffe flach vor dem Kopf (Bodenraum -> Körper -> Brust)
    if (wP > 0) {
      const gp = this.toBody(_vc.set(0.11, 0.24, 0.92 + (crawl ? 0.08 * sn : 0)));
      const gq = Q().copy(qx(_qa, -bp)).multiply(qy(_qb, 0.03));
      if (style === 'tablet') { gp.copy(this.toBody(_vc.set(0.0, 0.2, 0.9))); gq.multiply(qx(_qa, -0.5)); }
      else if (style === 'tube' || style === 'mortar') gp.copy(this.toBody(_vc.set(0.16, 0.22, 0.7)));
      this.toChest(gp, gq, q[BC]);
      wp.p.lerp(gp, wP); wp.q.slerp(gq, wP);
    }
    // Tot: Waffe liegt neben dem Körper
    if (deadW > 0) {
      const gp = this.toBody(_vc.set(0.55, 0.04, -0.6)), gq = Q().copy(qx(_qa, -this.body.rotation.x)).multiply(qeul(_qb, 0, 1.2, PI / 2));
      this.toChest(gp, gq, q[BC]);
      wp.p.lerp(gp, deadW); wp.q.slerp(gq, deadW);
    }
    // Fernglas: Waffe abgehängt (Gewehr seitlich/Tablet vor der Brust)
    if (this.binoW > 0) { _vd.set(0.2, 0.95, 0.05); _qc.copy(qeul(_qa, 1.2, 0, 0)); wp.p.lerp(_vd, this.binoW); wp.q.slerp(_qc, this.binoW); }
    q[BW_].copy(wp.q); off[BW_].copy(wp.p);
    // Fernglas-Prop: hängt vor der Brust, beim Beobachten vor den Augen
    _vd.set(0, 1.33, 0.15); _qc.copy(qx(_qa, 0.4));
    if (this.binoW > 0) { _vd.lerp(_vb.set(0, 1.71, 0.17), this.binoW); _qc.slerp(qx(_qb, -0.05), this.binoW); }
    q[BPR].copy(_qc); off[BPR].copy(_vd);
    // Handziele (Brustraum)
    const wq = wp.q, wpp = wp.p;
    const rh = V().copy(wpp), lh = V().fromArray(wd.lh).applyQuaternion(wq).add(wpp);
    let freeL = style === 'none' || (style === 'pistol' && aimW < 0.5) || style === 'none';
    let freeR = style === 'none';
    if (this.binoW > 0.5) { rh.set(0.035, 1.71, 0.14); lh.set(-0.035, 1.71, 0.14); freeL = freeR = false; }
    if (deadW > 0.5) freeL = freeR = true;
    // Kriechen: linke Hand greift abwechselnd nach vorn
    if (crawl) { lh.copy(this.toBody(_vc.set(-0.24, 0.06, 1.0 + 0.16 * sn))); this.toChest(lh, null, q[BC]); freeL = false; }
    const armIK = (side, target) => {
      const sh = PIVOT[side < 0 ? BAL : BAR];
      const pole = V(side * 0.7, -0.9, -0.45).normalize();
      if (wP > 0) pole.set(side * 0.8, -0.2, 0.6).normalize();
      return ik2(sh, target, L_UP, L_FORE, pole);
    };
    const armFree = (side) => { // Hängen/Pendeln
      const s2 = (side < 0 ? -1 : 1) * sn * walk; // linker Arm gegen linkes Bein
      const sw = -0.42 * s2 * (1 - wP);
      return [qeul(Q(), sw + 0.05, 0, side * 0.1 * (1 - deadW) + side * deadW * 1.25), qx(Q(), -0.25 - 0.35 * walk * Math.max(0, -s2) - 0.1 * walk)];
    };
    const ra = freeR ? armFree(1) : armIK(1, rh), la = freeL ? armFree(-1) : armIK(-1, lh);
    if (deadW > 0 && !(freeL && freeR)) { const fr = armFree(1), fl = armFree(-1); ra[0].slerp(fr[0], deadW); ra[1].slerp(fr[1], deadW); la[0].slerp(fl[0], deadW); la[1].slerp(fl[1], deadW); }
    // Wurf: rechter Arm holt über die Schulter aus
    if (throwW > 0 && thr < 0.7) { const a = thr / 0.7; const sw = a < 0.45 ? -2.6 * (a / 0.45) : -2.6 + 3.6 * ((a - 0.45) / 0.55); const tq = qeul(Q(), sw, 0, 0.25); const te = qx(Q(), a < 0.45 ? -1.4 : -0.3); ra[0].slerp(tq, throwW); ra[1].slerp(te, throwW); }
    q[BAR].copy(ra[0]); q[BFAR].copy(ra[1]); q[BAL].copy(la[0]); q[BFAL].copy(la[1]);
    // ---------------- Tot: Glieder entspannen, Körper auf den Boden ----------------
    if (deadW > 0) {
      off[BP].set(0, 0, -0.16 * deadW);
      thighs[1].slerp(qeul(_qa, -0.5, 0, 0.25), deadW); shins[1].slerp(qx(_qb, 0.9), deadW);
      thighs[0].slerp(qeul(_qa, 0.05, 0, -0.15), deadW); shins[0].slerp(qx(_qb, 0.1), deadW);
      feet[0].slerp(qx(_qa, 0.5), deadW); feet[1].slerp(qx(_qa, 0.5), deadW);
      q[BH].slerp(qeul(_qa, 0.2, 0.5, 0), deadW); q[BC].slerp(_qb.identity(), deadW);
    }
  }
  // Punkt/Orientierung vom Körperraum in den Brustraum (Brust-Knochen dreht um seinen Drehpunkt)
  toChest(p, qq, qc) {
    _qc.copy(qc).invert();
    p.sub(PIVOT[BC]).applyQuaternion(_qc).add(PIVOT[BC]);
    if (qq) qq.premultiply(_qc);
  }
  compose(upload = true) {
    const arr = this.sk.boneMatrices, q = this.q, off = this.off, M = this.M;
    for (let i = 0; i < NB; i++) {
      const pv = PIVOT[i];
      _ml.makeRotationFromQuaternion(q[i]);
      _va.copy(pv).applyQuaternion(q[i]);
      const e = _ml.elements; e[12] = pv.x + off[i].x - _va.x; e[13] = pv.y + off[i].y - _va.y; e[14] = pv.z + off[i].z - _va.z;
      const par = PARENT[i];
      if (par < 0) M[i].copy(_ml); else M[i].multiplyMatrices(M[par], _ml);
      M[i].toArray(arr, i * 16);
    }
    if (upload && this.sk.boneTexture) this.sk.boneTexture.needsUpdate = true;
  }
}
// 2-Gelenk-IK: Wurzel S, Ziel T, Längen a/b, Polvektor -> [q Oberglied (lokal zum Elternraum), q Unterglied (lokal)]
// Bind-Richtung beider Glieder: -y
function ik2(S, T, a, b, pole) {
  const d = _va.copy(T).sub(S); let len = d.length();
  if (len < 1e-5) { d.set(0, -1, 0); len = 1e-5; }
  const dist = clamp(len, Math.abs(a - b) + 0.01, a + b - 0.002);
  const u = d.multiplyScalar(1 / len);
  const x = (a * a - b * b + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, a * a - x * x));
  const w = _vb.copy(pole).addScaledVector(u, -pole.dot(u)); if (w.lengthSq() < 1e-8) w.set(0, 0, 1); w.normalize();
  const E = _vc.copy(S).addScaledVector(u, x).addScaledVector(w, h);
  const d1 = _vd.copy(E).sub(S).normalize();
  const q1 = Q().setFromUnitVectors(_down, d1);
  const Tc = V().copy(S).addScaledVector(u, dist);
  const d2 = Tc.sub(E).normalize().applyQuaternion(_qa.copy(q1).invert());
  const q2 = Q().setFromUnitVectors(_down, d2);
  return [q1, q2];
}

// ======================================================================================
// Öffentliche Fabrik
// ======================================================================================
// o: { look: 'UA'|'RU'|'BW'|'BWP'|'SA'|'SAV'|'TAL'|'MUJ'|'US'|'UK'|'SU'|'DE'|'PRIS', weapon, helmet, role: {medic, officer, engineer,
//      binoc, radio, ew, spool, mortar, ied, detector, slungRifle}, iffRU, variant, lookOver, scale, height, quality }
// Rückgabe wie bisher soldier(): { root, turret:null, barrel:null, muzzle, height, body, legs:[L,R], arm, inner }
// V5-T5: Stilwahl. URL ?inf=v4 → bisheriger V4-Stil, ?inf=ss → neuer Stil „Sudden Strike“ (infantry_ss.js); ohne Parameter: INF_DEFAULT.
const INF_DEFAULT = 'ss'; // V5-T5 Stufe 2: neuer Stil ist Standard
const INF_URL = (() => { try { const v = new URLSearchParams(globalThis.location ? globalThis.location.search : '').get('inf'); return v === 'v4' || v === 'ss' ? v : null; } catch { return null; } })();
export function infantryStyle() { return INF_URL || INF_DEFAULT; }
let _ss = null;
function SS() {
  if (!_ss) _ss = makeSS({ THREE, Builder, tube, lathe, ellipsoid, boxGeo, mat, mtx, Parts, BONE, PATTERNS, noiseFill, blobs, mkRand, hashStr, clamp, weaponDef, buildWeapon, buildProp, getKit: () => KIT,
    J: { HIP_X, HIP_Y, KNEE_Y, ANKLE_Y, SH_X, SH_Y, SH_Z, EL_Y, WR_Y, PALM_Y } });
  return _ss;
}
export function buildSoldier(o) {
  const quality = o.quality || 'high';
  const winter = o.winter ?? (_season === 'winter');
  const style = o.style || infantryStyle(); // V5-T5
  const wl = winter ? (style === 'ss' ? SS().WINTER : WINTER)[o.look || 'UA'] : null;
  const spec = { look: o.look, weapon: o.weapon, helmet: o.helmet, role: o.role, iffRU: o.iffRU, variant: o.variant, lookOver: wl ? { ...wl, ...(o.lookOver || {}) } : o.lookOver, skirt: o.skirt, beretCol: o.beretCol, capCol: o.capCol, scale: o.scale };
  for (const k of Object.keys(spec)) if (spec[k] === undefined) delete spec[k];
  const pr = style === 'ss' ? SS().makeProto(spec) : makeProto(spec);
  const g = new THREE.Group();
  const inner = new THREE.Group(); g.add(inner);
  const body = new THREE.Group(); inner.add(body);
  const legL = new THREE.Object3D(), legR = new THREE.Object3D(); legL.position.set(-HIP_X, HIP_Y, 0); legR.position.set(HIP_X, HIP_Y, 0); body.add(legL, legR);
  const sk = new THREE.Skeleton(DUMMY_BONES, ID_INV);
  const rig = new Rig(body, [legL, legR], pr.wd, sk);
  sk.update = () => rig.update();
  const material = pr.mat || KIT.uberMat(pr.tex, false); // V5-T5: SS-Stil bringt eigenes Material (Silhouettenrand)
  const mk = (geo) => {
    const m = new THREE.SkinnedMesh(geo, material);
    m.bindMode = THREE.DetachedBindMode; m.bind(sk, new THREE.Matrix4());
    m.boundingSphere = new THREE.Sphere(V(0, 0.95, 0.15), 1.25); m.boundingBox = new THREE.Box3(V(-0.7, -0.1, -0.7), V(0.7, 2.0, 1.1));
    m.castShadow = true; m.receiveShadow = true; m.raycast = () => {};
    return m;
  };
  if (quality === 'low' || quality === 'lod') body.add(mk(pr.far));
  else {
    const lod = new THREE.LOD();
    lod.addLevel(mk(pr.near), 0); lod.addLevel(mk(pr.far), quality === 'medium' ? 55 : 85); // Kameraabstand (m) für die Fernform
    body.add(lod);
  }
  // Mündung (Anschlag im Stand)
  const wp = { p: V(), q: Q() };
  weaponPlacement(pr.wd.style, 'aim', pr.wd, wp);
  const muzzle = new THREE.Object3D(); muzzle.position.fromArray(pr.wd.muzzle).applyQuaternion(wp.q).add(wp.p); body.add(muzzle);
  rig.compose();
  g.scale.setScalar(pr.scale);
  g.addEventListener('removed', () => sk.dispose());
  // Fernform für Galerie/LOD-Infrastruktur: eigenständiges Modell mit der Fernform-Geometrie
  g.userData.lod = () => buildSoldier({ ...o, winter, style, quality: 'low' });
  g.userData.infStyle = style;
  g.userData.infantry = { near: pr.near.userData.tris, far: pr.far.userData.tris, parts: pr.near.userData.parts, partsFar: pr.far.userData.parts };
  return { root: g, turret: null, barrel: null, muzzle, height: o.height || 2.9 * pr.scale / 1.45, body, legs: [legL, legR], arm: null, inner };
}

// Fahrzeug-Besatzungen/Reiter: buildSoldier(...) und body.userData.sit = true setzen (Oberschenkel waagerecht, Unterschenkel
// senkrecht; Hüfte liegt dann ~0,45 m tiefer als im Stand -> Figur um 0,45·scale absenken). Ein Draw Call je Figur.
export function infantryStats() { let n = 0; for (const p of _protos.values()) n++; return { protos: n }; }

// V4-FIX: Sitzende Fahrzeug-Besatzungen/Reiter (Motorrad, Buggy, Pick-up-Ladefläche) aus dem Soldaten-Baukasten.
// Die Figur wird mit body.userData.sit = true einmal gestellt und die Sitzhaltung in eine statische Geometrie „eingebacken“
// (kein Skelett/keine Knochentextur je Reiter, keine Rig-Berechnung pro Bild). Alle Reiter eines Fahrzeugs mit derselben
// Atlas-Textur werden zu EINEM Mesh zusammengeführt (1 Draw Call, gecacht je Fahrzeugtyp/Qualität und geteilt).
// list: [{ look, weapon, helmet, variant, lookOver, iffRU, x, y (Sitzhöhe), z, ry, scale }]; quality: high/medium → Nahform,
// low/lod → Fernform. Rückgabe: THREE.Group (userData.rider) zum Einhängen in die Fahrzeugwurzel. Die Meshes tragen
// userData.noWreck (nicht in optimize() zusammenführen) und userData.rider (wreckify blendet sie aus).
const _riderCache = new Map();
const _rv = new THREE.Vector3(), _rn = new THREE.Vector3(), _rt = new THREE.Vector3(), _rm = new THREE.Matrix4(), _rnm = new THREE.Matrix3();
function bakeSeated(o, far) {
  const r = buildSoldier({ ...o, quality: far ? 'low' : 'high' });
  r.body.userData.sit = true;
  let sm = null; r.root.traverse((c) => { if (c.isSkinnedMesh && !sm) sm = c; });
  if (far) { /* Fernform ist das einzige Mesh */ } else { const lod = r.body.children.find((c) => c.isLOD); if (lod) sm = lod.levels[0].object; }
  sm.skeleton.update();
  const B = sm.skeleton.boneMatrices, src = sm.geometry;
  const pos = src.attributes.position, nor = src.attributes.normal, si = src.attributes.skinIndex, sw = src.attributes.skinWeight;
  const geo = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(src.attributes)) if (k !== 'skinIndex' && k !== 'skinWeight') geo.setAttribute(k, a.clone());
  if (src.index) geo.setIndex(src.index.clone());
  const P = geo.attributes.position, N = geo.attributes.normal;
  const m = new THREE.Matrix4();
  for (let i = 0; i < pos.count; i++) {
    _rv.fromBufferAttribute(pos, i); if (nor) _rn.fromBufferAttribute(nor, i);
    const op = _rt.set(0, 0, 0), on = new THREE.Vector3();
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k); if (!w) continue;
      m.fromArray(B, si.getComponent(i, k) * 16);
      op.addScaledVector(_rv.clone().applyMatrix4(m), w);
      if (nor) on.addScaledVector(_rn.clone().transformDirection(m), w);
    }
    P.setXYZ(i, op.x, op.y, op.z);
    if (nor) { on.normalize(); N.setXYZ(i, on.x, on.y, on.z); }
  }
  sm.skeleton.dispose();
  return { geo, material: sm.material, scale: r.root.scale.x };
}
export function buildRiders(list, quality) {
  const far = quality === 'low' || quality === 'lod';
  const winter = _season === 'winter';
  const key = JSON.stringify(list) + (far ? '|far' : '|near') + (winter ? '|w' : '') + '|' + infantryStyle(); // V5-T5
  let parts = _riderCache.get(key);
  if (!parts) {
    const byMat = new Map();
    for (const s of list) {
      const { x = 0, y = 1, z = 0, ry = 0, scale, ...o } = s;
      const b = bakeSeated({ ...o, winter }, far);
      const sc = scale || b.scale;
      // Gesäß (Hüfte − 0,08 m) auf Sitzhöhe y
      _rm.compose(new THREE.Vector3(x, y - (HIP_Y - 0.08) * sc, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sc, sc, sc));
      b.geo.applyMatrix4(_rm);
      let e = byMat.get(b.material); if (!e) byMat.set(b.material, (e = []));
      e.push(b.geo);
    }
    parts = [];
    for (const [material, geos] of byMat) {
      let geo = geos[0];
      if (geos.length > 1) {
        // gleiche Attribut-Sätze (gleiche Bauart) → einfache Verkettung
        geo = new THREE.BufferGeometry();
        for (const k of Object.keys(geos[0].attributes)) {
          const A0 = geos[0].attributes[k], n = geos.reduce((s, g) => s + g.attributes[k].count, 0);
          const arr = new A0.array.constructor(n * A0.itemSize); let off = 0;
          for (const g of geos) { arr.set(g.attributes[k].array, off); off += g.attributes[k].array.length; }
          geo.setAttribute(k, new THREE.BufferAttribute(arr, A0.itemSize, A0.normalized));
        }
        const nIdx = geos.reduce((s, g) => s + g.index.count, 0), nV = geos.reduce((s, g) => s + g.attributes.position.count, 0);
        const idx = nV > 65535 ? new Uint32Array(nIdx) : new Uint16Array(nIdx); let io = 0, vo = 0;
        for (const g of geos) { const a = g.index.array; for (let i = 0; i < a.length; i++) idx[io++] = a[i] + vo; vo += g.attributes.position.count; g.dispose(); }
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
      }
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      geo.userData.shared = true;
      parts.push({ geo, material });
    }
    _riderCache.set(key, parts);
  }
  const g = new THREE.Group(); g.userData.rider = true; g.name = 'riders';
  for (const p of parts) {
    const m = new THREE.Mesh(p.geo, p.material);
    m.castShadow = quality === 'high'; m.receiveShadow = true; m.raycast = () => {};
    m.userData.noWreck = true; m.userData.rider = true;
    g.add(m);
  }
  return g;
}

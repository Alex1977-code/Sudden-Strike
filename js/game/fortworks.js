// V5-EMAEL: Betonbauwerke (Feldbunker, Kasematte, Panzerkuppeln) im „handgemachten“ Sudden-Strike-Look.
// - Beton mit Fasen, leicht schiefen Kanten (seedbasiertes Vertex-Jitter über mkRand/Hash, stabil je Modell),
//   Schalungsabdrücke, Wasserläufe unter den Scharten, Moos/Schmutz an der Erdkante (Vertexfarben × Textur)
// - eingegraben: Erdanschüttung mit Grasnarbe deckt Flanken/Rückseite, sichtbar bleiben Stirnwand/Scharten bzw. Kuppel
// - Schießscharten mit Tiefe (getreppte Laibung, dunkler Raum, Stahlblende mit Schlitz, Rohrstummel)
// - zerstörter Zustand: fortRuin() – geborstener Betonstumpf, verkantete Deckenschollen, Bewehrungseisen, Ruß
// Je Modell höchstens 4 Materialien (Beton, Erde, Stahl, Dunkel) → 4 Draw Calls; Geometrie je Typ gecacht.
// Farben nach Leitbild (V5 Nachtrag 2): erdig, gedeckt, verwittert. Kein Sim-Zufall (nur mkRand/Hash).
import * as THREE from 'three';
import { normalFromCanvas } from '../engine/textures.js';

const PI = Math.PI;
export function mkRand(seed) { let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- Rauschen (deterministisch) ----------
function hash3(ix, iy, iz, seed) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(iz | 0, 2147483647) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x, y, z, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(ix + dx, iy + dy, iz + dz, seed);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}

// ---------- Geometrie-Sammler: Dreiecke → BufferGeometry (Jitter, flache Normalen, Box-UVs, Vertexfarben) ----------
class GB {
  constructor() { this.p = []; }
  tri(a, b, c) { this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  // Fremdgeometrie (three.js-Grundkörper) mit Matrix übernehmen
  addGeo(geo, m) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    const a = g.attributes.position.array;
    for (let i = 0; i < a.length; i++) this.p.push(a[i]);
    g.dispose();
  }
  // o: { jit, freq, seed, color(x,y,z,nx,ny,nz) → [r,g,b], uv: Maßstab m/Kachel, smooth: false }
  build(o = {}) {
    const P = this.p, n = P.length / 3, jit = o.jit || 0, f = o.freq || 0.7, seed = o.seed || 1, uvS = o.uv || 3;
    const pos = new Float32Array(P.length);
    for (let i = 0; i < n; i++) {
      let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (jit) {
        // Jitter nach (gerundeter) Lage: gemeinsame Ecken verschieben sich gleich → keine Risse
        const qx = Math.round(x * 200) / 200, qy = Math.round(y * 200) / 200, qz = Math.round(z * 200) / 200;
        const k = jit * (o.ground ? smooth(-0.1, 0.4, qy) : 1);
        x += vnoise(qx * f, qy * f, qz * f, seed) * k;
        y += vnoise(qx * f + 17.3, qy * f, qz * f, seed) * k * 0.6;
        z += vnoise(qx * f, qy * f + 9.1, qz * f + 3.7, seed) * k;
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    }
    const nor = new Float32Array(P.length), uv = new Float32Array(n * 2), col = new Float32Array(P.length);
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
    for (let t = 0; t < n / 3; t++) {
      const i = t * 9;
      A.set(pos[i], pos[i + 1], pos[i + 2]); B.set(pos[i + 3], pos[i + 4], pos[i + 5]); C.set(pos[i + 6], pos[i + 7], pos[i + 8]);
      N.subVectors(C, B).cross(B.clone().sub(A)).normalize().negate();
      if (!Number.isFinite(N.x)) N.set(0, 1, 0);
      const ax = Math.abs(N.x), ay = Math.abs(N.y), az = Math.abs(N.z);
      for (let k = 0; k < 3; k++) {
        const j = t * 3 + k, x = pos[j * 3], y = pos[j * 3 + 1], z = pos[j * 3 + 2];
        nor[j * 3] = N.x; nor[j * 3 + 1] = N.y; nor[j * 3 + 2] = N.z;
        if (ay >= ax && ay >= az) { uv[j * 2] = x / uvS; uv[j * 2 + 1] = z / uvS; } else if (ax >= az) { uv[j * 2] = z / uvS; uv[j * 2 + 1] = y / uvS; } else { uv[j * 2] = x / uvS; uv[j * 2 + 1] = y / uvS; }
        const c = o.color ? o.color(x, y, z, N.x, N.y, N.z) : [1, 1, 1];
        col[j * 3] = c[0]; col[j * 3 + 1] = c[1]; col[j * 3 + 2] = c[2];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (o.smooth) smoothNormals(g, o.smooth);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}
// Normalen gleicher Positionen mitteln (weiche Erdhügel), Winkelgrenze cos
function smoothNormals(g, cosLim = 0.3) {
  const p = g.attributes.position.array, nr = g.attributes.normal.array, map = new Map(), n = p.length / 3;
  const key = (i) => `${Math.round(p[i * 3] * 100)},${Math.round(p[i * 3 + 1] * 100)},${Math.round(p[i * 3 + 2] * 100)}`;
  for (let i = 0; i < n; i++) { const k = key(i); let l = map.get(k); if (!l) map.set(k, (l = [])); l.push(i); }
  const out = new Float32Array(nr.length);
  for (const l of map.values()) for (const i of l) {
    let x = 0, y = 0, z = 0;
    for (const j of l) { const d = nr[i * 3] * nr[j * 3] + nr[i * 3 + 1] * nr[j * 3 + 1] + nr[i * 3 + 2] * nr[j * 3 + 2]; if (d >= cosLim) { x += nr[j * 3]; y += nr[j * 3 + 1]; z += nr[j * 3 + 2]; } }
    const L = Math.hypot(x, y, z) || 1; out[i * 3] = x / L; out[i * 3 + 1] = y / L; out[i * 3 + 2] = z / L;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
}

// Lofts aus Ringen (gleich viele Punkte) mit Deckel; Flächen werden nach außen orientiert
function loft(gb, rings, { cap = true, bottom = false, cx = 0, cz = 0 } = {}) {
  const n = rings[0].pts.length, yMid = (rings[0].y + rings[rings.length - 1].y) / 2;
  const P = (r, j) => { const q = r.pts[(j + n) % n]; return [q[0], r.y + (q[2] || 0), q[1]]; };
  const out = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (a[0] + b[0] + c[0]) / 3 - cx, my = (a[1] + b[1] + c[1]) / 3 - yMid, mz = (a[2] + b[2] + c[2]) / 3 - cz;
    return nx * mx + ny * my * 0.2 + nz * mz >= 0;
  };
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) {
    const a = P(rings[i], j), b = P(rings[i], j + 1), c = P(rings[i + 1], j + 1), d = P(rings[i + 1], j);
    if (out(a, b, c)) gb.quad(a, b, c, d); else gb.quad(a, d, c, b);
  }
  const capRing = (r, up) => {
    let mx = 0, my = 0, mz = 0; for (let j = 0; j < n; j++) { const q = P(r, j); mx += q[0]; my += q[1]; mz += q[2]; }
    const m = [mx / n, my / n + (up ? (r.dome || 0) : 0), mz / n];
    for (let j = 0; j < n; j++) {
      const a = P(r, j), b = P(r, j + 1);
      const ny = (b[2] - a[2]) * (m[0] - a[0]) - (b[0] - a[0]) * (m[2] - a[2]);
      if ((ny > 0) === up) gb.tri(a, b, m); else gb.tri(a, m, b);
    }
  };
  if (cap) capRing(rings[rings.length - 1], true);
  if (bottom) capRing(rings[0], false);
}
// Achteck-Grundriss (Rechteck mit gefasten senkrechten Kanten)
const oct = (cx, cz, hx, hz, c) => [[cx + hx - c, cz + hz], [cx + hx, cz + hz - c], [cx + hx, cz - hz + c], [cx + hx - c, cz - hz], [cx - hx + c, cz - hz], [cx - hx, cz - hz + c], [cx - hx, cz + hz - c], [cx - hx + c, cz + hz]];
// Quader mit Fasen (senkrecht c, oben ct), y0..y1
function cbox(gb, cx, y0, cz, w, h, d, c = 0.12, ct = 0.15, o = {}) {
  const hx = w / 2, hz = d / 2, y1 = y0 + h, cc = Math.min(c, hx * 0.45, hz * 0.45), tt = Math.min(ct, h * 0.4, hx * 0.4, hz * 0.4);
  loft(gb, [{ y: y0, pts: oct(cx, cz, hx, hz, cc) }, { y: y1 - tt, pts: oct(cx, cz, hx, hz, cc) }, { y: y1, pts: oct(cx, cz, hx - tt, hz - tt, cc * 0.6) }], { cx, cz, bottom: !!o.bottom });
}

// ---------- Texturen (prozedural, seedbasiert) ----------
let _tex = null;
function canvas(S) { const c = document.createElement('canvas'); c.width = c.height = S; return c; }
function concreteCanvas() {
  const S = 256, c = canvas(S), x = c.getContext('2d'), r = mkRand(4711);
  x.fillStyle = '#c9c2b2'; x.fillRect(0, 0, S, S);
  // Schalungsbretter (waagerechte Abdrücke, leicht schief)
  for (let y = 0; y < S; y += 26 + Math.floor(r() * 10)) {
    x.strokeStyle = `rgba(70,62,50,${0.05 + r() * 0.06})`; x.lineWidth = 0.8 + r() * 0.6;
    x.beginPath(); x.moveTo(0, y + r() * 2); for (let k = 1; k <= 8; k++) x.lineTo(k * S / 8, y + (r() - 0.5) * 2.5); x.stroke();
  }
  // Flecken, Poren, Abplatzer
  for (let i = 0; i < 900; i++) { const v = r(); x.fillStyle = v < 0.5 ? `rgba(60,55,45,${r() * 0.18})` : `rgba(235,228,210,${r() * 0.14})`; const s = 0.6 + r() * 2.2; x.fillRect(r() * S, r() * S, s, s); }
  for (let i = 0; i < 26; i++) {
    const px = r() * S, py = r() * S, rr = 6 + r() * 22, g = x.createRadialGradient(px, py, 0, px, py, rr);
    const moss = r() < 0.4; g.addColorStop(0, moss ? 'rgba(88,92,52,0.16)' : 'rgba(70,60,46,0.12)'); g.addColorStop(1, 'rgba(70,60,46,0)');
    x.fillStyle = g; x.fillRect(px - rr, py - rr, rr * 2, rr * 2);
  }
  // senkrechte Wasserläufe
  for (let i = 0; i < 14; i++) { const px = r() * S, len = 30 + r() * 90, py = r() * S; const g = x.createLinearGradient(0, py, 0, py + len); g.addColorStop(0, 'rgba(55,50,42,0.22)'); g.addColorStop(1, 'rgba(55,50,42,0)'); x.fillStyle = g; x.fillRect(px, py, 1.5 + r() * 4, len); }
  return c;
}
function earthCanvas() {
  const S = 256, c = canvas(S), x = c.getContext('2d'), r = mkRand(911);
  x.fillStyle = '#9d9278'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) { const px = r() * S, py = r() * S, rr = 8 + r() * 30, g = x.createRadialGradient(px, py, 0, px, py, rr); const k = r(); g.addColorStop(0, k < 0.5 ? 'rgba(120,110,70,0.18)' : 'rgba(95,78,55,0.18)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px - rr, py - rr, rr * 2, rr * 2); }
  // Grasbüschel/Erdkrümel
  for (let i = 0; i < 1600; i++) { const k = r(); x.fillStyle = k < 0.55 ? `rgba(${90 + r() * 30 | 0},${96 + r() * 26 | 0},${52 + r() * 18 | 0},0.55)` : k < 0.85 ? `rgba(70,58,42,${0.3 + r() * 0.3})` : `rgba(200,190,160,${r() * 0.3})`; const s = 1 + r() * 2.5; x.fillRect(r() * S, r() * S, s * 0.6, s); }
  return c;
}
function steelCanvas() {
  const S = 128, c = canvas(S), x = c.getContext('2d'), r = mkRand(77);
  x.fillStyle = '#a8a69c'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) { const px = r() * S, py = r() * S, rr = 4 + r() * 18, g = x.createRadialGradient(px, py, 0, px, py, rr); g.addColorStop(0, r() < 0.6 ? 'rgba(120,80,50,0.18)' : 'rgba(60,58,52,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px - rr, py - rr, rr * 2, rr * 2); }
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(40,36,30,${r() * 0.25})`; x.fillRect(r() * S, r() * S, 1, 1); }
  return c;
}
// Mittlere Farbe einer Canvas-Textur (linear), für den Farbausgleich bei loMerge
function avgLin(c) {
  const k = document.createElement('canvas'); k.width = k.height = 8; const x = k.getContext('2d'); x.drawImage(c, 0, 0, 8, 8);
  const d = x.getImageData(0, 0, 8, 8).data, s = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) { const v = d[i + j] / 255; s[j] += v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }
  return s.map((v) => v / 64);
}
function texOf(c, srgb = true) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; }
const _mats = new Map();
export function fortMats(quality = 'high') {
  const lo = quality === 'low' || quality === 'lod';
  const key = lo ? 'lo' : 'hi';
  if (_mats.has(key)) return _mats.get(key);
  if (!_tex) {
    const cc = concreteCanvas(), ec = earthCanvas(), sc = steelCanvas();
    _tex = { conc: texOf(cc), concN: texOf(normalFromCanvas(cc, 1.6), false), earth: texOf(ec), earthN: texOf(normalFromCanvas(ec, 2.2), false), steel: texOf(sc) };
    _tex.earthTint = avgLin(ec).map((v, i) => v / Math.max(0.02, avgLin(cc)[i])); // für loMerge: Erdton trotz Betontextur
  }
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  const M = {
    conc: std({ map: _tex.conc, roughness: 0.96, ...(lo ? {} : { normalMap: _tex.concN, normalScale: new THREE.Vector2(0.7, 0.7) }) }),
    earth: std({ map: _tex.earth, roughness: 1, ...(lo ? {} : { normalMap: _tex.earthN, normalScale: new THREE.Vector2(0.9, 0.9) }) }),
    steel: std({ map: _tex.steel, roughness: 0.62, metalness: 0.35 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x14120f, roughness: 1 }),
  };
  _mats.set(key, M);
  return M;
}

// ---------- Farbfunktionen (gedeckt, erdig) ----------
const CONC = [0.6, 0.58, 0.52], MOSS = [0.42, 0.43, 0.28], SOOT = [0.1, 0.095, 0.085];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function concColor(seed, streaks = [], burnt = 0) {
  return (x, y, z, nx, ny, nz) => {
    let c = CONC;
    const bl = vnoise(x * 0.9, y * 0.9, z * 0.9, seed) * 0.5 + 0.5;
    c = mix(c, [0.58, 0.55, 0.49], bl * 0.4);
    c = mix(c, MOSS, (1 - smooth(0.0, 0.9, y)) * 0.55 + (ny > 0.7 ? 0.22 * (vnoise(x * 0.6, 3, z * 0.6, seed + 5) * 0.5 + 0.5) : 0));
    for (const s of streaks) if (nz > 0.5 && Math.abs(x - s.x) < s.w && y < s.y) c = mix(c, [0.38, 0.36, 0.31], 0.5 * (1 - Math.abs(x - s.x) / s.w) * smooth(s.y - 2.2, s.y, y));
    if (burnt) c = mix(c, SOOT, burnt * (0.55 + 0.45 * (vnoise(x * 1.3, y * 1.3, z * 1.3, seed + 9) * 0.5 + 0.5)));
    return c;
  };
}
function earthColor(seed, burnt = 0) {
  return (x, y, z, nx, ny) => {
    // Grasnarbe (Farbe nahe am Geländegras, damit die Anschüttung in die Wiese übergeht), Erdflecken auf steilen Stellen
    const patch = vnoise(x * 0.45, 1, z * 0.45, seed) * 0.5 + 0.5;
    const grass = Math.min(1, smooth(0.05, 0.5, ny) * (0.65 + 0.5 * patch));
    // V5-EMAEL (Nachtrag 2): gedeckte Sudden-Strike-Töne – Olivgrün, trockenes Ocker, Erdbraun; nichts Grelles
    const dry = vnoise(x * 0.3, 2, z * 0.3, seed + 7) * 0.5 + 0.5;
    let c = mix([0.5, 0.42, 0.33], mix([0.4, 0.45, 0.27], [0.52, 0.48, 0.3], smooth(0.45, 0.8, dry)), grass);
    c = mix(c, [0.42, 0.36, 0.3], (1 - smooth(0.0, 0.7, y)) * 0.2);
    if (burnt) c = mix(c, [0.16, 0.14, 0.12], burnt * (0.5 + 0.5 * (vnoise(x * 0.8, 0, z * 0.8, seed + 3) * 0.5 + 0.5)));
    return c;
  };
}
const steelColor = (seed, burnt = 0) => (x, y, z) => { const r = vnoise(x * 1.5, y * 1.5, z * 1.5, seed) * 0.5 + 0.5; return mix(mix([0.36, 0.36, 0.33], [0.42, 0.3, 0.22], r * 0.5), SOOT, burnt * 0.6); };

// Erdanschüttung: elliptischer, verbeulter Hügel (Ringe mit Radialrauschen), Zentrum (cx,cz), Halbachsen ax/az, Höhe h
function mound(gb, cx, cz, ax, az, h, seed, { n = 18, rings = 5, flat = 0.35, cut = null, fh = 3 } = {}) {
  const R = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, rr = 1 - t * (1 - flat) - (i === rings ? 0 : 0), y = h * Math.sin(t * PI / 2) ** 1.4;
    const pts = [];
    for (let j = 0; j < n; j++) {
      const a = j / n * PI * 2, k = 1 + 0.16 * vnoise(Math.cos(a) * 2 + i * 0.3, Math.sin(a) * 2, i * 0.7, seed);
      let px = cx + Math.cos(a) * ax * rr * (i === rings ? flat / Math.max(flat, 1e-3) : 1) * k, pz = cz + Math.sin(a) * az * rr * k;
      if (i === rings) { px = cx + Math.cos(a) * ax * flat * k; pz = cz + Math.sin(a) * az * flat * k; }
      // Front frei lassen: Punkte vor der Linie z = cut (Stirnwand) hinter die Wand ziehen; neben der Wand fällt die
      // Anschüttung seitlich ab (Böschung neben den Flügelmauern)
      let dy = i === 0 ? -0.15 : 0;
      if (cut !== null && pz > cut - 0.1) { pz = cut - 0.1 - (pz - cut) * 0.08; dy -= y * 0.85 * smooth(fh, fh + 2.6, Math.abs(px - cx)); }
      pts.push([px, pz, dy]);
    }
    R.push({ y: i === 0 ? -0.1 : y, pts, dome: i === rings ? h * 0.06 : 0 });
  }
  loft(gb, R, { cx, cz });
}

// Schießscharte in der Stirnwand (z = zf, nach +z), Mitte (sx, sy), Öffnung w×h, Laibungstiefe dep
function embrasure(G, sx, sy, zf, w, h, dep, gun = true) {
  const t = 0.42; // Wangen-/Sturzstärke
  // getreppte Laibung: zwei Stufen
  for (const [k, d0] of [[1.0, dep], [1.45, dep * 0.45]]) {
    const W = w * k, H = h * k;
    cbox(G.conc, sx - W / 2 - t / 2, sy - H / 2 - t, zf + d0 / 2, t, H + 2 * t, d0, 0.06, 0.08);
    cbox(G.conc, sx + W / 2 + t / 2, sy - H / 2 - t, zf + d0 / 2, t, H + 2 * t, d0, 0.06, 0.08);
    cbox(G.conc, sx, sy + H / 2, zf + d0 / 2, W + 2 * t, t, d0, 0.06, 0.08);
    cbox(G.conc, sx, sy - H / 2 - t, zf + d0 / 2, W + 2 * t, t, d0, 0.06, 0.08);
  }
  // dunkler Raum hinter der Scharte
  G.dark.addGeo(new THREE.BoxGeometry(w * 1.05, h * 1.05, 0.08), new THREE.Matrix4().makeTranslation(sx, sy, zf + 0.04));
  // Stahlblende mit Schlitz und Rohrstummel
  if (gun) {
    const sw = w * 0.92, sh = h * 0.9;
    G.steel.addGeo(new THREE.BoxGeometry(sw, sh * 0.36, 0.1), new THREE.Matrix4().makeTranslation(sx, sy + sh * 0.32, zf + 0.12));
    G.steel.addGeo(new THREE.BoxGeometry(sw, sh * 0.36, 0.1), new THREE.Matrix4().makeTranslation(sx, sy - sh * 0.32, zf + 0.12));
    const cyl = new THREE.CylinderGeometry(0.07, 0.08, dep * 0.9, 7); cyl.rotateX(PI / 2);
    G.steel.addGeo(cyl, new THREE.Matrix4().makeTranslation(sx, sy, zf + dep * 0.45));
    const m = new THREE.CylinderGeometry(0.2, 0.22, 0.3, 8); m.rotateX(PI / 2);
    G.steel.addGeo(m, new THREE.Matrix4().makeTranslation(sx, sy, zf + 0.2));
  }
}

const _geo = new Map();
function meshes(root, geos, M) {
  for (const [k, g] of Object.entries(geos)) {
    if (!g) continue;
    const m = new THREE.Mesh(g, M[k]);
    m.castShadow = k === 'conc' || k === 'steel'; m.receiveShadow = true; // Erdanschüttung wirft keinen eigenen Schatten (Draw Calls)
    root.add(m);
  }
}
function newG() { return { conc: new GB(), earth: new GB(), steel: new GB(), dark: new GB() }; }
// Geometrien gleicher Attribute aneinanderhängen (Draw Calls sparen: Stahl/Dunkles laufen im Betonmaterial mit)
function concat(list) {
  list = list.filter(Boolean);
  if (list.length < 2) return list[0] || null;
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv', 'color']) {
    const n = list.reduce((a, q) => a + q.attributes[k].array.length, 0), arr = new Float32Array(n);
    let o = 0; for (const q of list) { arr.set(q.attributes[k].array, o); o += q.attributes[k].array.length; }
    g.setAttribute(k, new THREE.BufferAttribute(arr, list[0].attributes[k].itemSize));
  }
  for (const q of list) q.dispose();
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}
const DARKC = () => [0.035, 0.032, 0.028];
// Stufe „niedrig“: Erdanschüttung läuft im Betonmaterial mit (Vertexfarben tragen den Ton) → 1 Draw Call je Werk statt 2
const isLo = (q) => q === 'low' || q === 'lod';
function loMerge(geos, q) {
  if (!isLo(q) || !geos.earth) return geos;
  const t = _tex?.earthTint || [1, 1, 1], c = geos.earth.attributes.color.array;
  for (let i = 0; i < c.length; i += 3) for (let j = 0; j < 3; j++) c[i + j] = Math.min(1, c[i + j] * t[j]);
  return { ...geos, conc: concat([geos.conc, geos.earth]), earth: null };
}
function finish(G, seed, { streaks = [], burnt = 0, jit = 0.07 } = {}) {
  const conc = G.conc.p.length ? G.conc.build({ jit, freq: 0.9, seed, uv: 3, color: concColor(seed, streaks, burnt), ground: true }) : null;
  // Stahl: dunkles Grau × Betontextur (wirkt wie verwitterter Stahl), Dunkles: fast schwarz
  const steel = G.steel.p.length ? G.steel.build({ jit: 0.01, seed: seed + 2, uv: 1.5, color: (x, y, z) => steelColor(seed, burnt)(x, y, z).map((v) => v * 0.8) }) : null;
  const dark = G.dark.p.length ? G.dark.build({ seed, color: DARKC }) : null;
  return {
    conc: concat([conc, steel, dark]),
    earth: G.earth.p.length ? G.earth.build({ jit: 0.12, freq: 0.5, seed: seed + 1, uv: 3, color: earthColor(seed, burnt), smooth: 0.2 }) : null,
  };
}

// ---------- Modelle ----------
// kind: 'bunker' (Feldbunker 6×5), 'casemate' (Kasematte 10×6, zwei Scharten), 'cupola' (MG-/Beobachtungskuppel), 'cupola120' (Doppelturm)
export function fortModel(kind, quality = 'high') {
  const M = fortMats(quality), root = new THREE.Group(), out = { root, height: 3 };
  root.userData.fortKind = kind;
  const key = `${kind}|${quality === 'low' || quality === 'lod' ? 'lo' : 'hi'}`;
  let geos = _geo.get(key), tur = null;
  if (kind === 'cupola' || kind === 'cupola120') {
    // Kuppel: Betonkragen bündig in der Erdanschüttung, Stahlkuppel als drehbarer Turm
    const big = kind === 'cupola120', R = big ? 3.0 : 1.25, Rc = big ? 4.4 : 2.1, seed = big ? 120 : 33;
    if (!geos) {
      const G = newG();
      const ring = (r, y, n = 20, jj = 0) => Array.from({ length: n }, (_, j) => { const a = j / n * PI * 2; return [Math.cos(a) * r * (1 + jj * vnoise(Math.cos(a) * 3, y, Math.sin(a) * 3, seed)), Math.sin(a) * r * (1 + jj * vnoise(Math.cos(a) * 3, y + 4, Math.sin(a) * 3, seed))]; });
      // Kragen (Vorpanzer + Betonring), oben gefast
      loft(G.conc, [{ y: -0.1, pts: ring(Rc + 0.25, 0, 22) }, { y: 0.35, pts: ring(Rc, 0.35, 22) }, { y: 0.62, pts: ring(Rc - 0.35, 0.6, 22) }, { y: 0.66, pts: ring(R + 0.12, 0.66, 22) }]);
      G.dark.addGeo(new THREE.CylinderGeometry(R + 0.1, R + 0.1, 0.06, 20), new THREE.Matrix4().makeTranslation(0, 0.64, 0));
      // Erdanschüttung ringsum (flach, verbeult), Kragen ragt knapp heraus
      mound(G.earth, 0, 0, Rc + (big ? 4.5 : 2.6), Rc + (big ? 4.2 : 2.4), 0.45, seed, { n: 20, rings: 3, flat: 0.72 });
      geos = loMerge(finish(G, seed, { jit: 0.05 }), quality);
      // Turm (Stahlkuppel, Rohre/Scharten)
      const T = new GB();
      const prof = big ? [[R, 0], [R * 0.99, R * 0.12], [R * 0.93, R * 0.24], [R * 0.78, R * 0.34], [R * 0.5, R * 0.41], [0.001, R * 0.44]]
        : [[R, 0], [R * 0.98, R * 0.3], [R * 0.86, R * 0.58], [R * 0.6, R * 0.8], [R * 0.3, R * 0.9], [0.001, R * 0.93]];
      const lat = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), big ? 22 : 16);
      T.addGeo(lat, new THREE.Matrix4().makeTranslation(0, 0.6, 0));
      if (big) for (const s of [-1, 1]) {
        const b = new THREE.CylinderGeometry(0.11, 0.15, 3.4, 8); b.rotateX(PI / 2); T.addGeo(b, new THREE.Matrix4().makeTranslation(s * 0.55, 0.95, R + 1.25));
        const m = new THREE.CylinderGeometry(0.3, 0.34, 0.5, 8); m.rotateX(PI / 2); T.addGeo(m, new THREE.Matrix4().makeTranslation(s * 0.55, 0.95, R - 0.25));
      }
      const tg = T.build({ jit: 0.015, seed: seed + 7, uv: 1.5, color: steelColor(seed) });
      const D = new GB();
      if (!big) for (let k = 0; k < 4; k++) { const a = k * PI / 2 + PI / 4 * 0; D.addGeo(new THREE.BoxGeometry(0.42, 0.12, 0.08), new THREE.Matrix4().makeRotationY(a).premultiply(new THREE.Matrix4().makeTranslation(Math.sin(a) * R * 0.93, 0.6 + R * 0.38, Math.cos(a) * R * 0.93))); }
      else D.addGeo(new THREE.BoxGeometry(0.5, 0.14, 0.06), new THREE.Matrix4().makeTranslation(1.6, 0.6 + R * 0.3, R * 0.68));
      geos.turret = concat([tg, D.p.length ? D.build({ seed, color: DARKC }) : null]);
      _geo.set(key, geos);
    }
    meshes(root, { conc: geos.conc, earth: geos.earth }, M);
    tur = new THREE.Group(); root.add(tur);
    meshes(tur, { steel: geos.turret }, M);
    const mz = new THREE.Object3D(); mz.position.set(0, big ? 0.95 : 0.6 + R * 0.38, big ? R + 3.0 : R + 0.1); tur.add(mz);
    out.turret = tur; out.muzzle = mz; out.height = big ? 1.9 : 0.6 + R;
    return out;
  }
  const C = kind === 'casemate' ? { w: 10, d: 6.4, h: 3.3, emb: [-2.6, 2.6], seed: 61, mz: 2.2 } : { w: 6, d: 5, h: 2.6, emb: [0], seed: 23, mz: 1.6 };
  if (!geos) {
    const G = newG(), { w, d, h } = C, hz = d / 2, zf = hz;
    // Hauptkörper: Achteckgrundriss, obere Fase, Deckenplatte mit Überstand (leicht schief durch Jitter)
    loft(G.conc, [{ y: -0.2, pts: oct(0, 0, w / 2, hz, 0.25) }, { y: h - 0.3, pts: oct(0, 0, w / 2, hz, 0.25) }, { y: h, pts: oct(0, 0, w / 2 - 0.25, hz - 0.25, 0.2) }]);
    cbox(G.conc, 0, h - 0.15, 0.25, w + 0.7, 0.7, d + 0.2, 0.3, 0.28, { bottom: true });
    // Stirnschürze (Abweiser über den Scharten)
    cbox(G.conc, 0, h * 0.62 + 0.55, zf + 0.35, w + 0.3, 0.32, 0.8, 0.12, 0.12, { bottom: true });
    for (const ex of C.emb) embrasure(G, ex, h * 0.5, zf, kind === 'casemate' ? 1.5 : 1.3, 0.55, 0.75);
    // Flügelmauern (Erde seitlich abgefangen), schräg auslaufend
    for (const s of [-1, 1]) loft(G.conc, [{ y: -0.2, pts: oct(s * (w / 2 + 0.9), zf - 0.2, 0.9, 0.22, 0.06) }, { y: h * 0.55, pts: oct(s * (w / 2 + 0.7), zf - 0.2, 0.7, 0.22, 0.06) }, { y: h * 0.62, pts: oct(s * (w / 2 + 0.5), zf - 0.2, 0.5, 0.18, 0.05) }]);
    // Eingang an der Rückseite (in der Anschüttung ausgespart): Türnische
    cbox(G.conc, -w / 2 + 1.3, -0.2, -hz - 0.9, 2.2, 2.2, 1.0, 0.08, 0.1);
    G.dark.addGeo(new THREE.BoxGeometry(1.0, 1.7, 0.06), new THREE.Matrix4().makeTranslation(-w / 2 + 1.3, 0.85, -hz - 1.42));
    // Erdanschüttung: Flanken, Rückseite und Decke (Grasnarbe), Stirnwand bleibt frei
    mound(G.earth, 0, -0.9, w / 2 + 3.6, hz + 3.4, h + 0.95, C.seed, { n: 22, rings: 5, flat: 0.5, cut: zf - 0.05, fh: w / 2 + 0.4 });
    // Erdkeil vor der Stirnwand (Fuß), unregelmäßig
    mound(G.earth, 0, zf + 1.2, w / 2 + 1.2, 1.4, 0.55, C.seed + 3, { n: 16, rings: 2, flat: 0.35 });
    const streaks = C.emb.map((x) => ({ x, w: 0.9, y: h * 0.5 - 0.3 }));
    geos = loMerge(finish(G, C.seed, { streaks, jit: 0.08 }), quality);
    _geo.set(key, geos);
  }
  meshes(root, geos, M);
  const mz = new THREE.Object3D(); mz.position.set(C.emb[0], C.h * 0.5, C.d / 2 + 0.8); root.add(mz);
  out.muzzle = mz; out.height = C.h + 0.8;
  return out;
}

// ---------- Trümmer (zerstörter Zustand) ----------
// Statt eines Lochs: geborstener Betonstumpf, verkantete Deckenschollen, Bewehrungseisen, verrußt; Kuppeln: Stahlkuppel
// abgehoben und verkantet daneben. seed aus der Lage → jede Ruine anders, aber stabil.
export function fortRuin(kind, seed = 1, quality = 'high') {
  const M = fortMats(quality), r = mkRand(seed * 13 + 7), root = new THREE.Group(), G = newG();
  const cup = kind === 'cupola' || kind === 'cupola120', big = kind === 'cupola120';
  const w = kind === 'casemate' ? 10 : cup ? (big ? 8 : 4) : 6, d = kind === 'casemate' ? 6.4 : cup ? w : 5, h = kind === 'casemate' ? 3.3 : 2.6;
  if (!cup) {
    // Stumpf mit gezackter Bruchkante (Ringhöhen verrauscht)
    const n = 8, base = oct(0, 0, w / 2, d / 2, 0.25);
    const top = base.map(([x, z]) => [x * (0.92 + r() * 0.06), z * (0.9 + r() * 0.08), (r() - 0.5) * 1.1]);
    loft(G.conc, [{ y: -0.2, pts: base }, { y: h * 0.45, pts: top }], {});
    void n;
    // Deckenschollen, verkantet auf dem Stumpf und daneben
    for (let i = 0; i < 5; i++) {
      const sw = w * (0.25 + r() * 0.3), sd = d * (0.25 + r() * 0.3), px = (r() - 0.5) * w * 0.9, pz = (r() - 0.5) * d * 0.9;
      const sl = new GB(); cbox(sl, 0, -0.3, 0, sw, 0.6, sd, 0.1, 0.12, { bottom: true });
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((r() - 0.5) * 0.9, r() * PI, (r() - 0.5) * 0.9)).premultiply(new THREE.Matrix4().makeTranslation(px, h * 0.45 + 0.1 + r() * 0.5 - (i > 2 ? h * 0.4 : 0), pz));
      const g = sl.build({}); g.applyMatrix4(m); const a = g.attributes.position.array; for (let k = 0; k < a.length; k++) G.conc.p.push(a[k]); g.dispose();
    }
  } else {
    // Kragen bleibt, Kuppel abgehoben und schräg daneben
    const R = big ? 3.0 : 1.25, Rc = big ? 4.4 : 2.1;
    const ring = (rr, n = 18) => Array.from({ length: n }, (_, j) => { const a = j / n * PI * 2; return [Math.cos(a) * rr, Math.sin(a) * rr]; });
    loft(G.conc, [{ y: -0.1, pts: ring(Rc + 0.25) }, { y: 0.3, pts: ring(Rc).map(([x, z]) => [x, z, -r() * 0.25]) }, { y: 0.5, pts: ring(R + 0.2).map(([x, z]) => [x, z, -r() * 0.3]) }]);
    G.dark.addGeo(new THREE.CylinderGeometry(R + 0.15, R + 0.15, 0.05, 18), new THREE.Matrix4().makeTranslation(0, 0.42, 0));
    const lat = new THREE.LatheGeometry((big ? [[R, 0], [R * 0.93, R * 0.24], [R * 0.5, R * 0.41], [0.001, R * 0.44]] : [[R, 0], [R * 0.86, R * 0.58], [R * 0.3, R * 0.9], [0.001, R * 0.93]]).map(([a, b]) => new THREE.Vector2(a, b)), 14);
    const ang = r() * PI * 2, dist = R + Rc * 0.55;
    G.steel.addGeo(lat, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.5 + r() * 0.5, ang, 0.3)).premultiply(new THREE.Matrix4().makeTranslation(Math.cos(ang) * dist, R * 0.35, Math.sin(ang) * dist)));
  }
  // Brocken und Bewehrungseisen
  const nB = cup ? 7 : 12;
  for (let i = 0; i < nB; i++) {
    const s = 0.3 + r() * (cup ? 0.6 : 0.9), a = r() * PI * 2, dd = (cup ? 1.5 : w * 0.45) + r() * (cup ? 4 : 5);
    G.conc.addGeo(new THREE.DodecahedronGeometry(s, 0), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)).premultiply(new THREE.Matrix4().makeScale(1, 0.6, 1)).premultiply(new THREE.Matrix4().makeTranslation(Math.cos(a) * dd, s * 0.25, Math.sin(a) * dd)));
  }
  for (let i = 0; i < (cup ? 4 : 10); i++) {
    const L = 0.8 + r() * 1.6, rod = new THREE.CylinderGeometry(0.025, 0.025, L, 4);
    G.steel.addGeo(rod, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((r() - 0.5) * 1.6, r() * 3, (r() - 0.5) * 1.6)).premultiply(new THREE.Matrix4().makeTranslation((r() - 0.5) * w * 0.8, (cup ? 0.5 : h * 0.45) + L * 0.3, (r() - 0.5) * d * 0.8)));
  }
  // aufgerissene, verbrannte Erde ringsum
  mound(G.earth, 0, cup ? 0 : -0.5, w / 2 + 3.4, d / 2 + 3.2, cup ? 0.35 : h * 0.55, seed, { n: 18, rings: 3, flat: 0.5, cut: cup ? null : d / 2 - 0.3, fh: w / 2 });
  const geos = loMerge(finish(G, (seed % 997) + 3, { burnt: 0.9, jit: 0.12 }), quality);
  meshes(root, geos, M);
  root.userData.ruin = true;
  return root;
}
export const FORT_KIND = { ww2_bunker: 'bunker', ww2_casemate: 'casemate', ww2_cupola: 'cupola', ww2_cupola120: 'cupola120' };

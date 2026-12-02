// V5-TRACK: Fahrspuren. Bodenfahrzeuge (Ketten/Räder) prägen Spuren in Schnee, Matsch, Sand und – dezent – in Gras/Acker.
// Rein optisch: kein Sim-Zufall, keine Rückwirkung auf Simulation/Speicherstand. Läuft in jedem Client lokal (liest nur u.pos).
//
// Technik: EIN dynamisches Mesh (Ringpuffer aus Quads, 1 Draw Call) mit Spuratlas (Ketten | Reifen), polygonOffset, Lambert-Beleuchtung
// (Tag/Nacht/Schatten passen automatisch), Nebel des Krieges + Dunst über applyFow. Das Verblassen läuft im Vertex-Shader
// (Geburtszeit je Vertex) – pro Frame werden nur die neu geschriebenen Quads zur GPU übertragen.
//
// Spurbreite/-abstand werden einmal je Einheitentyp aus der Modellgeometrie gemessen (Auflagepunkte der Ketten/Reifen).
// Keine Spuren auf Asphalt/Wasser. Beim Drehen auf der Stelle (kaum Mittelpunktverschiebung) entstehen keine Segmente.
import * as THREE from 'three';
import { distToPolyline } from './util.js';
import { applyFow } from './fow.js';

// Untergrundklassen
const K_NONE = 0, K_GRASS = 1, K_FIELD = 2, K_DIRT = 3, K_SAND = 4, K_SNOW = 5, K_MUD = 6, K_FOREST = 7;
// Farbe (linear, wird mit Spurtextur multipliziert) und Grundstärke (Alpha) je Untergrund
const KIND = [
  null,
  { c: [0.095, 0.085, 0.045], a: 0.34 },  // Gras: plattgedrückt, olivbraun, dezent
  { c: [0.11, 0.075, 0.045], a: 0.5 },    // Acker: erdbraun
  { c: [0.12, 0.09, 0.06], a: 0.5 },      // Feldweg: staubig braun
  { c: [0.2, 0.14, 0.08], a: 0.72 },    // Sand: warmes Ockerbraun
  { c: [0.28, 0.27, 0.27], a: 0.8 },      // Schnee: eingedrückt, warmgrau (nicht schwarz)
  { c: [0.03, 0.022, 0.015], a: 0.94 },  // Matsch: nasses, dunkles Erdbraun
  { c: [0.09, 0.075, 0.045], a: 0.24 },   // Waldboden
];
const ATLAS_W = 256, ATLAS_H = 128;

// ---- Spuratlas: links Ketten (Querrillen), rechts Reifen (Profilblöcke); u = quer, v = längs (wiederholt) ----
function makeAtlas() {
  const d = new Uint8Array(ATLAS_W * ATLAS_H * 4);
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let y = 0; y < ATLAS_H; y++) {
    const a = y / ATLAS_H;
    for (let x = 0; x < ATLAS_W; x++) {
      const reg = x < 128 ? 0 : 1, c = ((x % 128) + 0.5) / 128;
      const e = ss(0.0, 0.16, c) * ss(0.0, 0.16, 1 - c);
      let al, sh;
      if (reg === 0) { // Kette: 6 Querstollen, schmale Mittelrille
        const ph = (a * 6) % 1;
        const bar = ss(0.0, 0.14, ph) * (1 - ss(0.5, 0.66, ph));
        al = e * (0.6 + 0.4 * bar) * (1 - 0.18 * (1 - ss(0.04, 0.1, Math.abs(c - 0.5))));
        sh = 0.8 + 0.2 * bar;
      } else { // Reifen: Winkelprofil
        const ph = (a * 4 + Math.abs(c - 0.5) * 1.5) % 1;
        const bar = ss(0.0, 0.1, ph) * (1 - ss(0.36, 0.5, ph));
        al = e * (0.55 + 0.45 * bar);
        sh = 0.82 + 0.18 * bar;
      }
      const i = (y * ATLAS_W + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = Math.round(255 * sh);
      d[i + 3] = Math.round(255 * Math.min(1, al));
    }
  }
  const t = new THREE.DataTexture(d, ATLAS_W, ATLAS_H, THREE.RGBAFormat);
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const QUALITY = {
  low: { cap: 4000, step: 2.4, life: 100 },
  medium: { cap: 9000, step: 1.8, life: 190 },
  high: { cap: 16000, step: 1.5, life: 300 },
};

export class Tracks {
  constructor(game) {
    this.game = game;
    this.terrain = game.terrain;
    const Q = QUALITY[game.settings?.quality] || QUALITY.high;
    this.cap = Q.cap; this.step = Q.step; this.life = Q.life;
    this.now = 0;
    this.ptr = 0;        // nächste zu schreibende Segmentnummer (fortlaufend, Ring über cap)
    this.flushed = 0;
    const V = this.cap * 4;
    this.pos = new Float32Array(V * 3);
    this.nrm = new Float32Array(V * 3);
    this.col = new Float32Array(V * 4);
    this.uv = new Float32Array(V * 2);
    this.birth = new Float32Array(V).fill(-1e9);
    for (let i = 0; i < V; i++) this.nrm[i * 3 + 1] = 1;
    const idx = new Uint32Array(this.cap * 6);
    for (let s = 0; s < this.cap; s++) { const b = s * 4, o = s * 6; idx.set([b, b + 2, b + 1, b + 1, b + 2, b + 3], o); }
    const g = new THREE.BufferGeometry();
    this.attrs = {
      position: new THREE.BufferAttribute(this.pos, 3), normal: new THREE.BufferAttribute(this.nrm, 3),
      color: new THREE.BufferAttribute(this.col, 4), uv: new THREE.BufferAttribute(this.uv, 2), aBirth: new THREE.BufferAttribute(this.birth, 1),
    };
    for (const k in this.attrs) { this.attrs[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this.attrs[k]); }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
    g.setDrawRange(0, 0);
    this.geo = g;
    this.atlas = makeAtlas();
    const mat = new THREE.MeshLambertMaterial({ map: this.atlas, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.uNow = { value: 0 }; this.uLife = { value: this.life };
    applyFow(mat);
    const ob = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh) => {
      ob(sh);
      sh.uniforms.uTrkNow = this.uNow; sh.uniforms.uTrkLife = this.uLife;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aBirth; uniform float uTrkNow; uniform float uTrkLife;')
        .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_COLOR_ALPHA\n vColor.a *= 1.0 - smoothstep(uTrkLife * 0.3, uTrkLife, uTrkNow - aBirth);\n#endif');
    };
    mat.customProgramCacheKey = () => 'fow2trk';
    this.mat = mat;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.receiveShadow = true; this.mesh.castShadow = false;
    this.mesh.name = 'tracks';
    this.mesh.onBeforeRender = () => this._flush(); // Upload unmittelbar vor dem Zeichnen (mehrere update()-Aufrufe je Frame sammeln sich)
    game.scene.add(this.mesh);
    this._kindCache = new Int8Array(this.terrain.gw * this.terrain.gw).fill(-1);
    this._dims = new Map(); // Einheitentyp → { tracked, half, w } oder null
    this.enabled = true;
    this.stamped = 0;
  }

  dispose() {
    this.game.scene.remove(this.mesh);
    this.geo.dispose(); this.mat.dispose(); this.atlas.dispose();
  }

  // ---- Untergrund ----
  _kind(x, z) {
    const t = this.terrain, ci = t.cellIndex(x, z);
    if (ci < 0) return K_NONE;
    let k = this._kindCache[ci];
    if (k >= 0) return k;
    k = this._classify(x, z);
    this._kindCache[ci] = k;
    return k;
  }
  _classify(x, z) {
    const t = this.terrain;
    if (t.isWater(x, z)) return K_NONE;
    let dirtRoad = false;
    for (const f of t._ft('road')) {
      const d = distToPolyline(x, z, f.pts) - (f.width || 5) * 0.5;
      if (d < 0.8) { if (f.paved !== false) return K_NONE; dirtRoad = true; }
    }
    const pal = t.palette, h = t.height(x, z);
    if (pal === 'winter' || (t.snowLine !== null && t.snowLine !== undefined && h > t.snowLine + 1)) return K_SNOW;
    if (pal === 'mud') return t.forestAt(x, z) ? K_FOREST : K_MUD;
    if (pal === 'desert' || pal === 'afghan') return dirtRoad ? K_DIRT : K_SAND;
    if (dirtRoad) return K_DIRT;
    if (t.fieldAt(x, z)) return K_FIELD;
    return t.forestAt(x, z) ? K_FOREST : K_GRASS;
  }

  // ---- Fahrwerk aus dem Modell messen (einmal je Typ) ----
  _measure(u) {
    const key = u.type.key || u.type.model || u.type.name;
    if (this._dims.has(key)) return this._dims.get(key);
    let res = null;
    try {
      const root = u.root;
      root.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
      const m = new THREE.Matrix4(), v = new THREE.Vector3();
      const xs = [], zs = [];
      root.traverse((o) => {
        if (!o.isMesh || !o.geometry?.attributes?.position || o.isInstancedMesh || o.isSkinnedMesh) return;
        const pa = o.geometry.attributes.position;
        m.multiplyMatrices(inv, o.matrixWorld);
        let lo = Infinity, hi = -Infinity; const tx = [], tz = [];
        for (let i = 0; i < pa.count; i++) {
          v.fromBufferAttribute(pa, i).applyMatrix4(m);
          lo = Math.min(lo, v.y); hi = Math.max(hi, v.y);
          if (v.y < 0.16 && v.y > -0.3 && v.x > 0.4) { tx.push(v.x); tz.push(v.z); }
        }
        if (hi - lo < 0.3) return; // flache Schattenblobs u. ä.
        for (let i = 0; i < tx.length; i++) { xs.push(tx[i]); zs.push(tz[i]); }
      });
      if (xs.length > 6) {
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let i = 0; i < xs.length; i++) { x0 = Math.min(x0, xs[i]); x1 = Math.max(x1, xs[i]); z0 = Math.min(z0, zs[i]); z1 = Math.max(z1, zs[i]); }
        const nb = Math.max(1, Math.ceil((z1 - z0) / 0.5)), occ = new Uint8Array(nb);
        for (let i = 0; i < zs.length; i++) occ[Math.min(nb - 1, Math.floor((zs[i] - z0) / 0.5))] = 1;
        let filled = 0; for (let i = 0; i < nb; i++) filled += occ[i];
        const zz = zs.slice().sort((a, b) => a - b); let gap = 0; for (let i = 1; i < zz.length; i++) gap = Math.max(gap, zz[i] - zz[i - 1]);
        const tracked = gap < 1.25 && z1 - z0 > 2.5; // Kettenauflage ohne große Lücken; Räder sitzen in Abständen
        let w = x1 - x0;
        w = tracked ? Math.min(0.95, Math.max(0.4, w)) : Math.min(0.55, Math.max(0.26, w));
        res = { tracked, half: (x0 + x1) / 2, w, dbg: [x0, x1, z0, z1, filled, nb, xs.length, gap] };
      }
    } catch (e) { res = null; }
    if (!res) { const r = u.type.radius || 3, tr = u.type.armor === 'heavy'; res = { tracked: tr, half: r * (tr ? 0.43 : 0.36), w: tr ? 0.7 : 0.34 }; }
    if (u.type.rail || u.type.air || u.type.naval || u.type.structure || !u.type.vehicle) res = null;
    this._dims.set(key, res);
    return res;
  }

  // ---- Hauptschleife (dt = Spielzeit der Frame, 0 bei Pause) ----
  update(dt) {
    if (!this.enabled) return;
    this.now += dt;
    this.uNow.value = this.now;
    if (dt <= 0) return;
    const g = this.game;
    for (const u of g.units) {
      if (!u.alive || !u.root || !u.type.vehicle || u.type.air || u.type.naval || u.type.structure || u.type.rail || u.garrison) continue;
      if (!u.root.visible) { u._trk = null; continue; }
      this._unit(u);
    }
  }

  _unit(u) {
    const p = u.pos;
    let s = u._trk;
    if (!s) {
      const dim = this._measure(u);
      if (!dim) return;
      s = u._trk = { dim, lx: p.x, lz: p.z, lh: u.heading, sgn: 0, L: null, R: null, v: 0, brk: true };
      return;
    }
    const dx = p.x - s.lx, dz = p.z - s.lz, d = Math.hypot(dx, dz);
    if (d < this.step) return;
    if (d > 8) { s.lx = p.x; s.lz = p.z; s.lh = u.heading; s.brk = true; return; } // Sprung (Teleport/Transport)
    const h = u.heading, fx = Math.sin(h), fz = Math.cos(h);
    const sgn = dx * fx + dz * fz >= 0 ? 1 : -1;
    let dh = h - s.lh; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    if (s.brk || sgn !== s.sgn || Math.abs(dh) > 0.5) {
      // Kette abreißen: neuer Anfangsstempel ohne Segment (Drehung auf der Stelle, Richtungswechsel)
      s.brk = false; s.sgn = sgn;
      this._edge(s, u, h, sgn, true);
      s.lx = p.x; s.lz = p.z; s.lh = h; s.v = 0;
      return;
    }
    const kind = this._kind(p.x, p.z);
    const e = this._edge(s, u, h, sgn, false);
    if (kind !== K_NONE && s.pe && this._kind(s.lx, s.lz) !== K_NONE) this._quads(s, e, kind, u, d);
    s.pe = e;
    s.lx = p.x; s.lz = p.z; s.lh = h;
    s.v += d;
  }

  // Seitenpunkte (links/rechts je Spur) am aktuellen Stempel
  _edge(s, u, h, sgn, init) {
    const p = u.pos, rx = Math.cos(h) * sgn, rz = -Math.sin(h) * sgn;
    const half = s.dim.half, w = s.dim.w * 1.3 * 0.5;
    const e = { x: p.x, z: p.z, rx, rz, half, w };
    if (init) s.pe = e;
    return e;
  }

  _quads(s, e1, kind, u, d) {
    const e0 = s.pe, dim = s.dim, t = this.terrain;
    const K = KIND[kind];
    let a = K.a * (dim.tracked ? 1 : 0.85);
    const wx = this.game.weather;
    if (wx && wx.type === 'rain' && (kind === K_GRASS || kind === K_FIELD || kind === K_FOREST || kind === K_DIRT)) { a = Math.max(a, 0.3 + 0.35 * (wx.intensity || 0.5)); }
    // leichte, deterministische Variation entlang der Strecke
    const hv = (Math.sin(e1.x * 12.9898 + e1.z * 78.233) * 43758.5453) % 1;
    a *= 0.88 + 0.24 * Math.abs(hv);
    const period = dim.w * (dim.tracked ? 1.3 : 2.2) * 1.3;
    const v0 = s.v / period, v1 = (s.v + d) / period;
    const u0 = dim.tracked ? 0 : 0.5, u1 = u0 + 0.5;
    for (const side of [-1, 1]) {
      const seg = this.ptr++ % this.cap, b = seg * 4;
      const pts = [[e0, 0], [e0, 1], [e1, 0], [e1, 1]]; // nah/fern × links/rechts
      for (let i = 0; i < 4; i++) {
        const E = pts[i][0], lr = pts[i][1] === 0 ? -1 : 1;
        const cx = E.x + E.rx * E.half * side, cz = E.z + E.rz * E.half * side;
        const x = cx + E.rx * E.w * lr, z = cz + E.rz * E.w * lr;
        const y = t.height(x, z) + 0.07;
        const o = (b + i) * 3;
        this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
        this.nrm[o] = 0; this.nrm[o + 1] = 1; this.nrm[o + 2] = 0;
        const c = (b + i) * 4;
        this.col[c] = K.c[0]; this.col[c + 1] = K.c[1]; this.col[c + 2] = K.c[2]; this.col[c + 3] = a;
        const uo = (b + i) * 2;
        this.uv[uo] = lr < 0 ? u0 : u1; this.uv[uo + 1] = i < 2 ? v0 : v1;
        this.birth[b + i] = this.now;
      }
      this.stamped++;
    }
    // Hangneigung: sehr steile Stellen weniger (Spur rutscht) – Normalen leicht dem Gelände anpassen
    const n = t.normal(e1.x, e1.z, _n);
    for (let k = 0; k < 2; k++) {
      const b = ((this.ptr - 1 - k) % this.cap) * 4;
      for (let i = 0; i < 4; i++) { const o = (b + i) * 3; this.nrm[o] = n.x; this.nrm[o + 1] = n.y; this.nrm[o + 2] = n.z; }
    }
  }

  // neu geschriebene Segmente zur GPU (nur der betroffene Bereich)
  _flush() {
    const n = this.ptr - this.flushed;
    if (n <= 0) return;
    const A = this.attrs, cap = this.cap;
    for (const k in A) A[k].clearUpdateRanges();
    const ranges = [];
    if (n >= cap) ranges.push([0, cap]);
    else {
      const s0 = this.flushed % cap;
      if (s0 + n <= cap) ranges.push([s0, n]); else { ranges.push([s0, cap - s0]); ranges.push([0, n - (cap - s0)]); }
    }
    for (const [s0, cnt] of ranges) for (const k in A) { const is = A[k].itemSize; A[k].addUpdateRange(s0 * 4 * is, cnt * 4 * is); }
    for (const k in A) A[k].needsUpdate = true;
    this.flushed = this.ptr;
    this.geo.setDrawRange(0, Math.min(this.ptr, this.cap) * 6); // nur beschriebene Quads zeichnen
  }

  stats() { return { segments: Math.min(this.ptr, this.cap), written: this.ptr, cap: this.cap, drawCalls: 1 }; }
}
const _n = new THREE.Vector3();

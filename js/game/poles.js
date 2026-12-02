// V5-OBJ: Telegrafenmasten entlang der Landstraßen (Leitbild Original-Sudden-Strike): Holzmasten mit Querträger und Isolatoren,
// jeder Mast leicht schief und unterschiedlich hoch, Drähte hängen zwischen den Masten durch. Reine Optik – kein Einfluss auf
// Wegfindung/Simulation; Zufall seedbasiert (eigener Generator). Panzer walzen Masten um (MapObjects._crushStep → crush()).
// Kosten: 1 instanziertes Mesh (+1 im Schattenpass auf mittel/hoch) und 1 Linien-Mesh für die Drähte (nicht auf „niedrig“).
import * as THREE from 'three';
import { applyFow } from '../engine/fow.js';
import { hrand } from './models/handmade.js';

const SPACING = 42, MAX_POLES = 180;

function poleGeometry(hi) {
  const parts = [];
  const pole = new THREE.CylinderGeometry(0.085, 0.12, 7.4, hi ? 7 : 5, 1); pole.translate(0, 3.7, 0); parts.push(pole);
  const arm = new THREE.BoxGeometry(1.7, 0.11, 0.11); arm.translate(0, 6.95, 0); parts.push(arm);
  const brace = new THREE.BoxGeometry(0.06, 0.62, 0.06); brace.rotateZ(0.75); brace.translate(0.22, 6.68, 0.06); parts.push(brace);
  if (hi) for (const x of [-0.75, -0.3, 0.3, 0.75]) { const ins = new THREE.CylinderGeometry(0.035, 0.05, 0.16, 5); ins.translate(x, 7.08, 0); parts.push(ins); }
  // zusammenführen (nicht indiziert)
  let n = 0; const flat = parts.map((g) => { const f = g.index ? g.toNonIndexed() : g; n += f.attributes.position.count; return f; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g of flat) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; g.dispose(); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.computeBoundingSphere();
  return out;
}

export class TelegraphLines {
  constructor(game) {
    this.g = game; this.poles = []; this.group = null; this.im = null; this.wires = null; this.spans = [];
  }
  build() {
    const g = this.g, T = g.terrain, q = g.settings?.quality || 'high', lo = q === 'low';
    if (!T || !T.features || /[?&]poles=0\b/.test(globalThis.location?.search || '')) return null;
    const r = hrand((T.def?.seed || 1) * 7 + 404);
    const obst = []; // Häuser/Bauwerke (x, z, Radius)
    for (const u of g.units) if (u.alive && u.pos) obst.push([u.pos.x, u.pos.z, (u.radius || 1) + (u.type.key === 'house' || u.type.cls === 'struct' || u.type.build ? 3.5 : 4)]); // auch nicht zwischen aufgestellte Einheiten
    for (const h of T.objects.houses || []) obst.push([h.x, h.z, Math.max(h.w || 6, h.d || 6) * 0.75 + 3]);
    const free = (x, z) => {
      if (Math.abs(x) > T.half - 6 || Math.abs(z) > T.half - 6) return false;
      const k = T.cellIndex(x, z); if (k < 0) return false;
      if (T.gWater?.[k] || T.gBlocked?.[k] || T.gRoad?.[k] || T.inForest(x, z) || T.isWater(x, z)) return false;
      for (const [ox, oz, rr] of obst) if ((ox - x) * (ox - x) + (oz - z) * (oz - z) < rr * rr) return false;
      return true;
    };
    const roads = T.features.filter((f) => f.type === 'road' && f.pts && f.pts.length > 1);
    // längste Straßen zuerst; Asphalt-Hauptstraßen und Landwege gleichermaßen
    const lenOf = (f) => { let L = 0; for (let i = 1; i < f.pts.length; i++) L += Math.hypot(f.pts[i][0] - f.pts[i - 1][0], f.pts[i][1] - f.pts[i - 1][1]); return L; };
    roads.sort((a, b) => lenOf(b) - lenOf(a));
    const lines = [];
    for (const f of roads.slice(0, 3)) {
      const L = lenOf(f); if (L < 140) continue;
      const side = r() < 0.5 ? -1 : 1, off = (f.width || 5) * 0.5 + 2.6 + r() * 0.8;
      let s = 8 + r() * 20, seg = 0, acc = 0, line = [];
      while (s < L - 6 && this.poles.length < MAX_POLES) {
        while (seg < f.pts.length - 2 && acc + Math.hypot(f.pts[seg + 1][0] - f.pts[seg][0], f.pts[seg + 1][1] - f.pts[seg][1]) < s) { acc += Math.hypot(f.pts[seg + 1][0] - f.pts[seg][0], f.pts[seg + 1][1] - f.pts[seg][1]); seg++; }
        const [ax, az] = f.pts[seg], [bx, bz] = f.pts[seg + 1], sl = Math.hypot(bx - ax, bz - az) || 1, t = Math.min(1, (s - acc) / sl);
        const dx = (bx - ax) / sl, dz = (bz - az) / sl, x = ax + (bx - ax) * t - dz * off * side, z = az + (bz - az) * t + dx * off * side;
        if (free(x, z)) {
          const p = { x, z, y: T.height(x, z), yaw: Math.atan2(dx, dz), lx: (r() - 0.5) * 0.07, lz: (r() - 0.5) * 0.07, h: 0.92 + r() * 0.16, fallen: false, i: this.poles.length };
          this.poles.push(p); line.push(p);
        } else if (line.length) { lines.push(line); line = []; }
        s += SPACING * (0.88 + r() * 0.24);
      }
      if (line.length) lines.push(line);
    }
    if (this.poles.length < 3) { this.poles = []; return null; }
    const grp = new THREE.Group(); grp.name = 'telegraphPoles';
    const mat = applyFow(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 }));
    const im = new THREE.InstancedMesh(poleGeometry(!lo), mat, this.poles.length);
    const col = new THREE.Color();
    for (const p of this.poles) {
      im.setMatrixAt(p.i, this._matrix(p));
      const v = 0.85 + r() * 0.3, w = r();
      col.setRGB(0.36 * v, 0.29 * v * (0.96 + w * 0.06), 0.22 * v * (0.9 + w * 0.12), THREE.SRGBColorSpace); // verwittertes, teils vergrautes Holz
      im.setColorAt(p.i, col);
    }
    im.castShadow = !lo; im.receiveShadow = true; im.frustumCulled = false; im.raycast = () => {};
    grp.add(im); this.im = im;
    // Drähte: je Feld drei durchhängende Drähte (Kettenlinie angenähert)
    if (!lo) {
      const pts = [], N = 6;
      for (const line of lines) for (let k = 0; k + 1 < line.length; k++) {
        const a = line[k], b = line[k + 1];
        if (Math.hypot(b.x - a.x, b.z - a.z) > SPACING * 1.7) continue;
        const start = pts.length / 3;
        for (const u of [-0.75, 0.3, 0.75]) {
          const A = this._tip(a, u), B = this._tip(b, u), sag = 0.35 + Math.abs(u) * 0.12;
          for (let i = 0; i < N; i++) {
            const t0 = i / N, t1 = (i + 1) / N;
            for (const t of [t0, t1]) pts.push(A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t - sag * 4 * t * (1 - t), A.z + (B.z - A.z) * t);
          }
        }
        this.spans.push({ a: a.i, b: b.i, start, count: pts.length / 3 - start });
      }
      if (pts.length) {
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        const lm = new THREE.LineBasicMaterial({ color: 0x2a2723, transparent: true, opacity: 0.7, depthWrite: false });
        this.wires = new THREE.LineSegments(geo, lm); this.wires.frustumCulled = false; this.wires.raycast = () => {};
        grp.add(this.wires);
      }
    }
    g.world.add(grp); this.group = grp;
    return grp;
  }
  _matrix(p) {
    const m = new THREE.Matrix4(), e = new THREE.Euler(p.fallen ? 1.45 : p.lx, p.yaw + (p.fallen ? p.fallDir : 0), p.fallen ? 0 : p.lz, 'YXZ');
    return m.compose(new THREE.Vector3(p.x, p.y - 0.15, p.z), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, p.h, 1));
  }
  _tip(p, u) { // Isolatorpunkt am Querträger (Weltlage, mit Neigung)
    const v = new THREE.Vector3(u, 7.12, 0).applyMatrix4(this._matrix(p));
    return v;
  }
  // Panzer walzt Masten um (Optik). Gibt die Anzahl umgestürzter Masten zurück.
  crush(x, z, r, heading = 0) {
    if (!this.im) return 0;
    let n = 0;
    for (const p of this.poles) {
      if (p.fallen || (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) > r * r) continue;
      p.fallen = true; p.fallDir = heading - p.yaw; n++;
      this.im.setMatrixAt(p.i, this._matrix(p)); this.im.instanceMatrix.needsUpdate = true;
      if (this.wires) { // anhängende Drähte ausblenden (Punkte zusammenfallen lassen)
        const a = this.wires.geometry.attributes.position;
        for (const s of this.spans) if (s.a === p.i || s.b === p.i) { for (let k = s.start; k < s.start + s.count; k++) a.setXYZ(k, 0, -1000, 0); }
        a.needsUpdate = true;
      }
    }
    return n;
  }
  dispose() { if (this.group) { this.group.parent?.remove(this.group); this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); } }
}

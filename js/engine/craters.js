// V5-EMAEL: Explosionskrater als natürliche Bodenmarke statt „kreisrundem Loch“.
// - unregelmäßiger, ausgefranster Umriss (4 seedbasierte Grundformen, Radialrauschen), kein perfekter Kreis
// - aufgeworfener Erdwall: Randring liegt höher als das Gelände und folgt dem Hang (Vertices auf terrain.surface)
// - Muldeninneres dunkelbraun mit Erdbrocken statt schwarzem Kern (keine „Lochdurchsicht“), Auswurf mit Schmutzspritzern
// - beleuchtet (MeshStandardMaterial + Nebel-des-Krieges-Shader) → passt nachts/tags zum Boden; Farben erdig, gedeckt
// Gepoolt (low 30, sonst 60) wie bisher, 1 Draw Call je Krater. Kein Sim-Zufall: Formen über mkRand, Lage-Varianz über
// Math.random (reine Optik, wie bisher in effects.addCrater).
import * as THREE from 'three';
import { applyFow } from './fow.js';

function mkRand(seed) { let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TMAX = 1.45; // äußerster Ring (Auswurf) relativ zum Kraterradius

// Kratertextur (Draufsicht, Mitte = Mulde). Radius des Bildes entspricht TMAX.
function craterCanvas() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), r = mkRand(2024), H = S / 2, k = H / TMAX;
  x.translate(H, H);
  // Auswurf: Erdspritzer und Klumpen, nach außen dünner, ausgefranst
  for (let i = 0; i < 520; i++) {
    const a = r() * Math.PI * 2, t = 0.75 + Math.pow(r(), 1.7) * 0.68, d = t * k, s = (1.2 + r() * 3.4) * (1.25 - t * 0.5);
    const al = 0.55 * (1 - sm(0.95, 1.42, t)) * (0.5 + r() * 0.5);
    x.fillStyle = r() < 0.7 ? `rgba(${72 + r() * 22 | 0},${58 + r() * 16 | 0},${40 + r() * 12 | 0},${al})` : `rgba(${118 + r() * 25 | 0},${100 + r() * 20 | 0},${72 + r() * 15 | 0},${al})`;
    x.beginPath(); x.ellipse(Math.cos(a) * d, Math.sin(a) * d, s, s * (0.5 + r() * 0.5), a, 0, Math.PI * 2); x.fill();
  }
  // Auswurfstrahlen (kurz, unregelmäßig)
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2, l0 = 0.8 * k, l1 = (1.05 + r() * 0.35) * k;
    const g = x.createLinearGradient(Math.cos(a) * l0, Math.sin(a) * l0, Math.cos(a) * l1, Math.sin(a) * l1);
    g.addColorStop(0, 'rgba(70,56,40,0.45)'); g.addColorStop(1, 'rgba(70,56,40,0)');
    x.strokeStyle = g; x.lineWidth = 2 + r() * 5; x.lineCap = 'round';
    x.beginPath(); x.moveTo(Math.cos(a) * l0, Math.sin(a) * l0); x.lineTo(Math.cos(a + (r() - 0.5) * 0.15) * l1, Math.sin(a + (r() - 0.5) * 0.15) * l1); x.stroke();
  }
  // Erdwall (Rand): helleres, aufgeworfenes Erdreich, Ring mit wechselnder Breite
  for (let i = 0; i < 90; i++) {
    const a = i / 90 * Math.PI * 2 + r() * 0.05, t = 0.82 + (r() - 0.5) * 0.18, d = t * k, s = (0.13 + r() * 0.12) * k;
    const g = x.createRadialGradient(Math.cos(a) * d, Math.sin(a) * d, 0, Math.cos(a) * d, Math.sin(a) * d, s);
    const tone = r();
    g.addColorStop(0, tone < 0.5 ? 'rgba(112,92,64,0.85)' : 'rgba(96,80,58,0.85)'); g.addColorStop(1, 'rgba(96,80,58,0)');
    x.fillStyle = g; x.fillRect(Math.cos(a) * d - s, Math.sin(a) * d - s, s * 2, s * 2);
  }
  // Mulde: dunkelbraun, zur Mitte dunkler, aber nie schwarz; leicht asymmetrisch (Lichtseite)
  const bowl = x.createRadialGradient(-0.08 * k, -0.08 * k, 0, 0, 0, 0.74 * k);
  bowl.addColorStop(0, 'rgba(44,36,27,0.97)'); bowl.addColorStop(0.55, 'rgba(56,46,34,0.95)'); bowl.addColorStop(0.85, 'rgba(78,64,46,0.8)'); bowl.addColorStop(1, 'rgba(78,64,46,0)');
  x.fillStyle = bowl; x.beginPath();
  for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, rr = (0.7 + 0.08 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7)) * k; if (i) x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else x.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  x.fill();
  // Brocken, Steine, verbrannte Grasreste in der Mulde
  for (let i = 0; i < 160; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.78 * k, s = 0.8 + r() * 2.6, v = r();
    x.fillStyle = v < 0.45 ? `rgba(30,25,19,${0.4 + r() * 0.4})` : v < 0.8 ? `rgba(98,82,60,${0.35 + r() * 0.4})` : `rgba(140,128,104,${0.3 + r() * 0.3})`;
    x.fillRect(Math.cos(a) * d, Math.sin(a) * d, s, s * (0.6 + r() * 0.6));
  }
  // ausgefranster Außenrand: Alpha mit Rauschen ausblenden
  const img = x.getImageData(0, 0, S, S), D = img.data;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const dx = (i - H) / k, dy = (j - H) / k, t = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const edge = 1.12 + 0.16 * Math.sin(a * 4 + 0.7) + 0.1 * Math.sin(a * 9 + 2.1) + 0.08 * Math.sin(a * 15);
    const f = 1 - sm(edge - 0.22, edge + 0.04, t);
    D[(j * S + i) * 4 + 3] *= f;
  }
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.putImageData(img, 0, 0);
  return c;
}

// Grundform: Polarnetz (Ringe × Segmente) mit Radialrauschen; Höhenprofil (Wall) je Vertex in userData
function baseShape(seed, nr, ns) {
  const r = mkRand(seed), ph = [r() * 6.28, r() * 6.28, r() * 6.28], am = [0.1 + r() * 0.08, 0.06 + r() * 0.05, 0.04 + r() * 0.03];
  const lobe = (a) => 1 + am[0] * Math.sin(a * 2 + ph[0]) + am[1] * Math.sin(a * 3 + ph[1]) + am[2] * Math.sin(a * 6 + ph[2]);
  const pos = [], uv = [], prof = [], idx = [];
  pos.push(0, 0, 0); uv.push(0.5, 0.5); prof.push(0);
  const ts = [];
  for (let i = 1; i <= nr; i++) ts.push(TMAX * Math.pow(i / nr, 0.85));
  for (const t of ts) for (let j = 0; j < ns; j++) {
    const a = j / ns * Math.PI * 2, jit = 1 + (r() - 0.5) * 0.12 * (t > 0.6 ? 1 : 0.4), rr = t * lobe(a) * jit;
    pos.push(Math.cos(a) * rr, 0, Math.sin(a) * rr);
    uv.push(0.5 + Math.cos(a) * t / TMAX * 0.5, 0.5 - Math.sin(a) * t / TMAX * 0.5);
    // Wall: Kuppe bei t≈0.85, nach außen flach auslaufend; Mulde bleibt auf Geländehöhe (wird nur dunkel gemalt)
    const wall = Math.exp(-Math.pow((t - 0.86) / 0.2, 2)) * (0.8 + r() * 0.4);
    prof.push(wall * (t > TMAX - 0.01 ? 0 : 1));
  }
  for (let j = 0; j < ns; j++) idx.push(0, 1 + ((j + 1) % ns), 1 + j);
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < ns; j++) {
    const a = 1 + i * ns + j, b = 1 + i * ns + (j + 1) % ns, c = 1 + (i + 1) * ns + (j + 1) % ns, d = 1 + (i + 1) * ns + j;
    idx.push(a, b, c, a, c, d);
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), prof: new Float32Array(prof), idx };
}

export class CraterDecals {
  constructor(scene, terrain, quality) {
    this.scene = scene; this.terrain = terrain;
    const lo = quality === 'low';
    this.max = lo ? 30 : 60;
    const nr = lo ? 5 : 7, ns = lo ? 16 : 22;
    this.shapes = [11, 23, 37, 51].map((s) => baseShape(s, nr, ns));
    const tex = new THREE.CanvasTexture(craterCanvas());
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    this.mat = applyFow(new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.pool = []; this.idx = 0; this.n = 0;
  }
  _mesh(shape) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(shape.pos.length), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(shape.uv, 2));
    g.setIndex(shape.idx);
    const m = new THREE.Mesh(g, this.mat);
    m.renderOrder = 1; m.receiveShadow = true; m.castShadow = false; m.frustumCulled = true;
    m.userData.shape = shape;
    this.scene.add(m);
    return m;
  }
  add(x, z, r) {
    const T = this.terrain;
    if (T.isWater && T.isWater(x, z)) return;
    const shape = this.shapes[Math.floor(Math.random() * this.shapes.length)];
    let m = this.pool[this.idx];
    if (!m || m.userData.shape !== shape) {
      if (m) { this.scene.remove(m); m.geometry.dispose(); }
      m = this._mesh(shape); this.pool[this.idx] = m;
    }
    this.idx = (this.idx + 1) % this.max;
    const rot = Math.random() * Math.PI * 2, cs = Math.cos(rot), sn = Math.sin(rot), sx = r * (0.9 + Math.random() * 0.25), sz = r * (0.9 + Math.random() * 0.25);
    const y0 = T.surface(x, z), P = m.geometry.attributes.position.array, S = shape.pos, H = r * 0.16;
    for (let i = 0; i < S.length / 3; i++) {
      const lx = S[i * 3] * sx, lz = S[i * 3 + 2] * sz, wx = x + lx * cs - lz * sn, wz = z + lx * sn + lz * cs;
      P[i * 3] = wx - x; P[i * 3 + 2] = wz - z;
      P[i * 3 + 1] = T.surface(wx, wz) - y0 + 0.04 + shape.prof[i] * H;
    }
    m.geometry.attributes.position.needsUpdate = true;
    m.geometry.computeVertexNormals();
    m.geometry.computeBoundingSphere();
    m.position.set(x, y0, z);
    m.visible = true;
  }
}

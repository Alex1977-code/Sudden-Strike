// V7-T: Tarnung für Fahrzeuge und Geschütze (Tarnnetz).
// Befehl {t:'camo', ids, value?} (value undefined = umschalten): Einheit steht still und tarnt sich (Panzer ~8 s, Pak ~5 s) →
// u.camo = true. Getarnt und stehend ist sie für den Gegner nur auf Nahdistanz zu entdecken (Faktor CAMO.see auf die Sichtweite
// des Beobachters, game.js concealOf/check); Feuern enttarnt CAMO.expose Sekunden lang (Mündungsfeuer), Fahren entfernt die Tarnung.
// Zustand (einfache Felder, Savegame = Vorspulen der Kommandos + Prüf-Snapshot 'cm'): u.camo (bool), u.camoWork (s, 0 = nicht dabei).
// Missions-API: unit.setCamo(true) bzw. Spawn-Option { camo: true } (sofort getarnt, z. B. Hinterhalt), game.camo.can(u).
// Optik: ein geteiltes Netz-Mesh je Palette (Sommer/Winter/Wüste), 1 Draw Call je getarnter Einheit, wächst während des Tarnens.
import * as THREE from 'three';

export const CAMO = {
  see: 0.35,        // Entdeckungsweite getarnt (Anteil der Sichtweite des Beobachters)
  seeCover: 0.3,    // im Wald/an Gebäuden
  air: 1.8,         // Drohnen/Luftaufklärung sehen weiter
  bino: 1.5,        // Ferngläser/Beobachter sehen weiter
  expose: 5,        // s sichtbar nach eigenem Schuss
  time: { heavy: 8, med: 7, light: 6, gun: 5 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Kann diese Einheit sich tarnen? (Fahrzeuge, Panzer, Geschütze, Panzerabwehr; keine Infanterie/Luft/See/Bauten/Züge)
export function canCamo(u) {
  const t = u?.type;
  if (!u || !u.alive || !t) return false;
  if (!t.vehicle || t.structure || t.air || t.naval || t.rail || t.kamikaze || t.cp) return false;
  if (u.abandoned || u.garrison || u.carrier || u.towedBy || u.limberT > 0) return false;
  return true;
}
export function camoNeed(u) {
  const t = u.type;
  return t.towable || t.towed ? CAMO.time.gun : t.armor === 'heavy' ? CAMO.time.heavy : t.armor === 'light' ? CAMO.time.med : CAMO.time.light;
}
// Entdeckungsfaktor für einen Beobachter (game.js concealOf/test): 1 = nicht getarnt wirksam
export function camoActive(u, time) { return !!u.camo && !u.moving && !(u.lastFired && time - u.lastFired < CAMO.expose); }

// ---------- Optik: geteiltes Netz ----------
const PAL = {
  summer: { net: [0.17, 0.22, 0.10], leaf: [[0.20, 0.32, 0.10], [0.28, 0.38, 0.12], [0.34, 0.30, 0.12], [0.14, 0.24, 0.09]] },
  winter: { net: [0.62, 0.64, 0.62], leaf: [[0.80, 0.82, 0.84], [0.50, 0.56, 0.50], [0.30, 0.38, 0.30], [0.72, 0.74, 0.76]] },
  desert: { net: [0.55, 0.46, 0.30], leaf: [[0.66, 0.56, 0.36], [0.50, 0.42, 0.26], [0.42, 0.40, 0.22], [0.72, 0.64, 0.44]] },
};
const palKey = (terrain) => { const p = terrain?.palette; return p === 'winter' || terrain?.season === 'winter' ? 'winter' : p === 'desert' || p === 'afghan' ? 'desert' : 'summer'; };
const SHARED = {};
function rnd(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; } // reine Optik, deterministisch
// V7-T (Optik v2): Netz folgt grob der Fahrzeugform (Turmbuckel, flache Wannenseiten), hängt zwischen den Auflagepunkten durch,
// glatte Normalen, ausgefranster Rand bis zum Boden; Tarntextur (Flecken + Netzmaschen + Garnierstreifen, Alpha = Durchsicht).
function noiseGrid(seed, n) { const r = rnd(seed), a = []; for (let i = 0; i < n * n; i++) a.push(r()); return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const g = (i, j) => a[((j % n + n) % n) * n + ((i % n + n) % n)]; return (g(xi, yi) * (1 - u) + g(xi + 1, yi) * u) * (1 - v) + (g(xi, yi + 1) * (1 - u) + g(xi + 1, yi + 1) * u) * v; }; }
function netTexture(pal) {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), im = x.createImageData(S, S), N1 = noiseGrid(11, 16), N2 = noiseGrid(23, 16), r = rnd(99);
  const CELL = 8, cols = pal.blot.map((q) => q.map((v) => v * 255));
  const fill = new Uint8Array((S / CELL) * (S / CELL)); for (let i = 0; i < fill.length; i++) fill[i] = r() < 0.38 ? 1 : 0; // mit Garnierstreifen zugehängte Maschen
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const u = px / S, v = py / S, o = (py * S + px) * 4;
    const n = N1(u * 5, v * 5) * 0.65 + N2(u * 13, v * 13) * 0.35;
    const k = n < 0.36 ? 0 : n < 0.55 ? 1 : n < 0.72 ? 2 : 3, col = cols[k], j = 0.88 + N2(u * 40, v * 40) * 0.24;
    // Netzmaschen: Faden am Zellrand, Loch in der Mitte (außer Garnierung)
    const cx = px % CELL, cy = py % CELL, ci = Math.floor(py / CELL) * (S / CELL) + Math.floor(px / CELL);
    const thread = cx < 2 || cy < 2 || ((px + py) % 16 < 2);
    let a = thread || fill[ci] || N2(u * 31 + 5, v * 31) > 0.78 ? 255 : 0;
    // ausgefranster Rand: Wahrscheinlichkeit zu bleiben sinkt zum Rand, unregelmäßig
    const d = Math.min(u, 1 - u, v, 1 - v), fr = 0.045 + N2(u * 9 + 3, v * 9) * 0.1;
    if (d < fr) a = N1(u * 60, v * 60) > (fr - d) / fr * 0.95 ? a : 0;
    im.data[o] = Math.min(255, col[0] * j); im.data[o + 1] = Math.min(255, col[1] * j); im.data[o + 2] = Math.min(255, col[2] * j); im.data[o + 3] = a;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2; t.needsUpdate = true; return t;
}
// Einheitsnetz: Grundfläche [-1,1]² (x quer, z längs), Firsthöhe ≤ 1, Rand auf dem Boden
function buildNet() {
  const r = rnd(7311), NX = 16, NZ = 22, pos = [], uv = [], idx = [], N = noiseGrid(5, 8);
  const hump = (x, z) => 0.5 * Math.exp(-((x * x) / 0.16 + ((z + 0.08) * (z + 0.08)) / 0.14));          // Turm
  const prof = (x, z) => {
    const ax = Math.abs(x), az = Math.abs(z);
    const body = 0.42 * (1 - Math.pow(ax, 2.2)) * Math.min(1, 1.6 * (1 - Math.pow(az, 3.5)) + 0.25);   // Wanne
    const sag = -0.07 * Math.sin(az * 9 + x * 2) * (1 - ax) * 0.8 - 0.05 * N(x * 3 + 3, z * 3 + 3);    // Durchhängen zwischen den Auflagen
    const edge = Math.min(1, Math.max(0, (Math.max(ax, az * 0.95) - 0.78) / 0.22));                   // Rand fällt zum Boden
    return Math.max(0.01, (0.06 + body + hump(x, z) + sag) * (1 - edge * edge) + 0.01);
  };
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    let x = i / NX * 2 - 1, z = j / NZ * 2 - 1;
    const rim = Math.max(Math.abs(x), Math.abs(z)), wob = 1 + (N(i * 0.9, j * 0.9) - 0.5) * 0.16 * Math.max(0, (rim - 0.6) / 0.4);
    pos.push(x * wob, prof(x, z) * (0.95 + r() * 0.1), z * wob); uv.push(i / NX, 1 - j / NZ);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const BLOT = {
  summer: [[0.13, 0.17, 0.08], [0.24, 0.31, 0.12], [0.36, 0.30, 0.15], [0.20, 0.20, 0.10]],
  winter: [[0.72, 0.74, 0.74], [0.84, 0.85, 0.86], [0.50, 0.55, 0.50], [0.62, 0.64, 0.60]],
  desert: [[0.62, 0.52, 0.34], [0.72, 0.63, 0.43], [0.50, 0.42, 0.26], [0.42, 0.38, 0.24]],
};
function netAssets(key) {
  if (!SHARED.geo) SHARED.geo = buildNet();
  if (!SHARED[key]) SHARED[key] = { geo: SHARED.geo, mat: new THREE.MeshLambertMaterial({ map: netTexture({ blot: BLOT[key] }), alphaTest: 0.5, side: THREE.DoubleSide }) };
  return SHARED[key];
}

export class Camo {
  constructor(game) { this.g = game; this.stats = { set: 0, broken: 0, exposed: 0 }; }

  // ---------- Befehl ----------
  command(p, cmd, units) {
    if (cmd.t !== 'camo') return undefined;
    const sel = units.filter((u) => canCamo(u));
    if (!sel.length) return false;
    const want = cmd.value === undefined ? !sel.every((u) => u.camo || u.camoWork > 0) : !!cmd.value;
    for (const u of sel) this.set(u, want, false);
    return true;
  }
  // an/aus; instant = sofort getarnt (Missionsskripte), sonst Arbeitsphase
  set(u, on, instant = true) {
    if (!on) { if (u.camo || u.camoWork > 0) this.stats.broken++; u.camo = false; u.camoWork = 0; return; }
    if (!canCamo(u)) return;
    if (instant) { u.camo = true; u.camoWork = 0; return; }
    if (u.camo || u.camoWork > 0) return;
    u.order = null; u.path = null; u.moving = false; u.queue = null; // zum Tarnen anhalten
    u.camoWork = 0.001;
  }

  // ---------- Takt (Simulation + Optik) ----------
  update(dt) {
    const g = this.g, client = !!g.net?.isClient;
    for (const u of g.units) {
      if (!u.alive) continue;
      if (!u.camo && !(u.camoWork > 0) && !u._camoNet) continue;
      if (!client) {
        if (u.camo || u.camoWork > 0) {
          if (!canCamo(u) || u.moving) { this.set(u, false); }
          else if (u.camoWork > 0) {
            if (!(u.lastFired && g.time - u.lastFired < 2)) u.camoWork += dt; // Schießen unterbricht die Arbeit
            if (u.camoWork >= camoNeed(u)) { u.camoWork = 0; u.camo = true; this.stats.set++; g.emit?.('camo', u); }
          }
        }
      }
      this._visual(u);
    }
  }
  _visual(u) {
    const on = u.camo || u.camoWork > 0;
    let m = u._camoNet;
    if (!on) { if (m) { u.root.remove(m); u._camoNet = null; } return; }
    const key = palKey(this.g.terrain);
    if (!m || m.userData.pal !== key) {
      if (m) u.root.remove(m);
      const A = netAssets(key);
      m = new THREE.Mesh(A.geo, A.mat);
      m.userData.pal = key; m.userData.camoNet = true; m.matrixAutoUpdate = true; m.castShadow = false; m.receiveShadow = false;
      m.raycast = () => {}; // nicht anklickbar
      // Maße aus der Hülle (ohne Drehung, ohne das Netz selbst)
      const q = u.root.quaternion.clone(), rp = u.root.position.clone();
      u.root.quaternion.identity(); u.root.position.set(0, 0, 0); u.root.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(u.root), sz = new THREE.Vector3(); b.getSize(sz);
      u.root.quaternion.copy(q); u.root.position.copy(rp); u.root.updateMatrixWorld(true);
      const H = clamp(sz.y || u.model?.height || 2.4, 1, 4.5), w = clamp(sz.x, 1.4, 6), l = clamp(sz.z, 1.6, 8);
      m.userData.dim = [w * 0.6, H * 1.05, l * 0.56];
      m.userData.baseY = b.min.y;
      u.root.add(m); u._camoNet = m;
    }
    const p = u.camo ? 1 : clamp(u.camoWork / camoNeed(u), 0.05, 1);
    const d = m.userData.dim;
    m.position.set(0, m.userData.baseY + 0.05, 0);
    m.scale.set(d[0], d[1] * (0.25 + 0.75 * p), d[2]);
    // kurz nach dem Schuss enttarnt: Netz wird flatterig-niedrig (Optik) – Sichtbarkeit regelt vision
    const exposed = u.camo && u.lastFired && g_time(this.g) - u.lastFired < CAMO.expose;
    if (exposed) m.scale.y *= 0.75;
  }
}
function g_time(g) { return g.time; }

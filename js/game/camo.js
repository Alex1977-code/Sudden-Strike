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
// Einheitsnetz: Grundfläche [-1,1]², Firsthöhe 1; Gitter + Zweig-/Blattbüschel (Vertexfarben)
function buildNet(pal) {
  const r = rnd(7311), NX = 9, NZ = 11, pos = [], col = [], idx = [];
  const prof = (x, z) => { const ex = 1 - Math.pow(Math.abs(x), 2.4), ez = 1 - Math.pow(Math.abs(z), 5); return 0.1 + 0.9 * ex * Math.max(0.35, ez); };
  const base = pal.net;
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const x = i / NX * 2 - 1, z = j / NZ * 2 - 1, y = prof(x, z) * (0.94 + r() * 0.12);
    pos.push(x, y, z); const v = 0.85 + r() * 0.3; col.push(base[0] * v, base[1] * v, base[2] * v);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  // Zweige/Blätter: kleine Dreiecke auf der Fläche, leicht abstehend
  const nL = 70;
  for (let n = 0; n < nL; n++) {
    const x = (r() * 2 - 1) * 0.95, z = (r() * 2 - 1) * 0.95, y = prof(x, z) + 0.03;
    const a = r() * 6.283, s = 0.07 + r() * 0.07, tilt = 0.04 + r() * 0.08;
    const lc = pal.leaf[Math.floor(r() * pal.leaf.length)], v = 0.85 + r() * 0.3;
    const k = pos.length / 3;
    const ca = Math.cos(a), sa = Math.sin(a);
    pos.push(x, y, z, x + ca * s, y + tilt, z + sa * s, x - sa * s * 0.5, y + tilt * 0.5, z + ca * s * 0.5);
    for (let q = 0; q < 3; q++) col.push(lc[0] * v, lc[1] * v, lc[2] * v);
    idx.push(k, k + 1, k + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function netAssets(key) {
  if (!SHARED[key]) SHARED[key] = { geo: buildNet(PAL[key]), mat: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }) };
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
      m.userData.dim = [w * 0.58, H * 0.8, l * 0.5];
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

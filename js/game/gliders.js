// V5-EMAEL: Lastensegler-Landung (DFS 230 / Airspeed Horsa) statt „Explosion, danach stehen Einheiten da“.
// Der Segler schwebt lautlos im Gleitflug ein, setzt auf, rutscht mit Staubfahne aus und bleibt liegen; erst dann steigt
// der Trupp an der Seitentür aus (kurz bewegungsunfähig, „Aussteigen“). Die Segler bleiben als Kulisse liegen.
// Nur Optik + zeitlich feste Abfolge über g.later/g.animations (Sim-Zeit, deterministisch, kein Sim-Zufall).
// Modell: ein zusammengeführtes Mesh mit Vertexfarben (1 Draw Call je Segler), gedeckte Tarnfarben.
import * as THREE from 'three';
import { mkRand } from './fortworks.js';

const PI = Math.PI;
const _cache = new Map();

function mergeParts(parts) {
  let n = 0;
  const geos = parts.map(([geo, m, col]) => { const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m); g.computeVertexNormals(); n += g.attributes.position.count; return [g, col]; });
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
  let o = 0;
  for (const [g, col] of geos) {
    const p = g.attributes.position.array, nr = g.attributes.normal.array, cnt = g.attributes.position.count;
    P.set(p, o * 3); N.set(nr, o * 3);
    for (let i = 0; i < cnt; i++) {
      const c = typeof col === 'function' ? col(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], nr[i * 3 + 1]) : col;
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

// Tarnanstrich oben (Splitter-/Fleckmuster aus Positionsrauschen), unten heller; leicht verschmutzt
function camo(top, top2, belly, seed) {
  const r = mkRand(seed), ph = [r() * 9, r() * 9];
  return (x, y, z, ny) => {
    if (ny < -0.35) return belly;
    const s = Math.sin(x * 0.55 + ph[0]) + Math.sin(z * 0.43 + x * 0.2 + ph[1]);
    const c = s > 0.3 ? top2 : top, d = 0.9 + 0.1 * Math.sin(x * 2.1 + z * 1.7);
    return [c[0] * d, c[1] * d, c[2] * d];
  };
}
function dfs230() {
  const parts = [], top = lin(0x4f5641), top2 = lin(0x3f4535), belly = lin(0x7f8885);
  const cm = camo(top, top2, belly, 230), dark = lin(0x2a2a26), glass = lin(0x3a4446);
  // Rumpf: schlanker Kastenrumpf (Stahlrohr, Stoff), zum Heck verjüngt
  parts.push([new THREE.CylinderGeometry(0.5, 0.75, 6.0, 6, 1), T(0, 1.05, 0.6, PI / 2, 0, 0, 1, 1, 1.3), cm]);
  parts.push([new THREE.CylinderGeometry(0.18, 0.5, 5.0, 6, 1), T(0, 1.2, -4.8, PI / 2, 0, 0, 1, 1, 1.25), cm]);
  parts.push([new THREE.SphereGeometry(0.75, 8, 6, 0, PI * 2, 0, PI / 2), T(0, 1.05, 3.6, PI / 2, 0, 0, 1, 1.25, 0.9), cm]);
  parts.push([new THREE.BoxGeometry(0.9, 0.35, 1.2), T(0, 1.85, 3.0, 0.15), glass]); // Kanzel
  // Hochdecker-Flügel (Spannweite ~22 m), leicht trapezförmig, Streben
  for (const s of [-1, 1]) {
    parts.push([new THREE.BoxGeometry(10.6, 0.16, 1.9), T(s * 5.6, 2.05, 0.9, 0, 0, s * -0.02, 1, 1, 1), cm]);
    parts.push([new THREE.BoxGeometry(2.0, 0.14, 1.25), T(s * 10.6, 2.0, 0.8, 0, 0, s * -0.02), cm]);
    parts.push([new THREE.CylinderGeometry(0.04, 0.04, 2.9, 4), T(s * 1.6, 1.4, 0.9, 0, 0, s * 0.95), dark]);
  }
  // Leitwerk
  parts.push([new THREE.BoxGeometry(3.6, 0.1, 1.0), T(0, 1.35, -6.6), cm]);
  parts.push([new THREE.BoxGeometry(0.1, 1.5, 1.2), T(0, 2.0, -6.8, -0.2), cm]);
  // Landekufe und Tür (dunkel)
  parts.push([new THREE.BoxGeometry(0.22, 0.2, 5.5), T(0, 0.3, 1.2, 0.04), dark]);
  for (const z of [-0.6, 2.2]) parts.push([new THREE.BoxGeometry(0.1, 0.6, 0.1), T(0, 0.55, z), dark]);
  parts.push([new THREE.BoxGeometry(0.05, 0.95, 0.75), T(-0.68, 1.05, 0.4), dark]);
  return mergeParts(parts);
}
function horsa() {
  const parts = [], top = lin(0x55553d), top2 = lin(0x655a40), belly = lin(0x262624);
  const cm = camo(top, top2, belly, 39), white = lin(0xc9c6b8), black = lin(0x1e1e1c), glass = lin(0x3a4446);
  parts.push([new THREE.CylinderGeometry(1.05, 1.05, 12, 10, 1), T(0, 1.6, 1.0, PI / 2), cm]);
  parts.push([new THREE.CylinderGeometry(0.35, 1.05, 6.5, 10, 1), T(0, 1.8, -8.2, PI / 2), cm]);
  parts.push([new THREE.SphereGeometry(1.05, 10, 7, 0, PI * 2, 0, PI / 2), T(0, 1.6, 7.0, PI / 2, 0, 0, 1, 1.3, 1), glass]);
  for (const s of [-1, 1]) {
    parts.push([new THREE.BoxGeometry(12.8, 0.22, 2.9), T(s * 7, 2.75, 1.2, 0, 0, s * -0.015), cm]);
    // Invasionsstreifen (Juni 1944)
    for (let k = 0; k < 5; k++) parts.push([new THREE.BoxGeometry(0.5, 0.24, 2.95), T(s * (3.2 + k * 0.5), 2.76, 1.2, 0, 0, s * -0.015), k % 2 ? black : white]);
  }
  for (let k = 0; k < 5; k++) parts.push([new THREE.CylinderGeometry(1.0, 1.0, 0.5, 10, 1, true), T(0, 1.75, -6.5 - k * 0.5, PI / 2, 0, 0, 0.95 - k * 0.04, 1, 0.95 - k * 0.04), k % 2 ? black : white]);
  parts.push([new THREE.BoxGeometry(6.5, 0.12, 1.6), T(0, 2.1, -10.6), cm]);
  parts.push([new THREE.BoxGeometry(0.12, 2.6, 2.0), T(0, 3.2, -10.8, -0.15), cm]);
  for (const s of [-1, 1]) { parts.push([new THREE.CylinderGeometry(0.42, 0.42, 0.22, 10), T(s * 1.5, 0.42, 1.5, 0, 0, PI / 2), black]); parts.push([new THREE.CylinderGeometry(0.06, 0.06, 1.6, 4), T(s * 1.0, 0.9, 1.5, 0, 0, s * 0.8), black]); }
  parts.push([new THREE.CylinderGeometry(0.3, 0.3, 0.18, 8), T(0, 0.3, 6.4, 0, 0, PI / 2), black]);
  parts.push([new THREE.BoxGeometry(0.06, 1.4, 1.0), T(-1.04, 1.4, 4.4), black]);
  return mergeParts(parts);
}
let _mat = null;
export function gliderMesh(kind = 'dfs230') {
  let g = _cache.get(kind);
  if (!g) _cache.set(kind, (g = kind === 'horsa' ? horsa() : dfs230()));
  if (!_mat) _mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 });
  const m = new THREE.Mesh(g, _mat); m.castShadow = true; m.receiveShadow = true;
  const root = new THREE.Group(); root.add(m); root.userData.glider = kind;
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
    let dustT = 0;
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
        if (k >= 1) place(o.x, o.z, ter.surface(o.x, o.z) + 0.05, 0, roll, yaw);
      },
    });
  });
  // Trupp steigt an der Tür (linke Seite) aus, sobald der Segler steht
  const tDone = (o.delay || 0) + tA + tS + 0.5;
  g.later(tDone, () => {
    if (!g.active) return;
    const lx = -Math.cos(h), lz = Math.sin(h); // links der Flugrichtung
    const ex = o.x + lx * (big ? 4.5 : 3.6), ez = o.z + lz * (big ? 4.5 : 3.6);
    const us = g.spawnGroup(o.units, o.side || 'UA', ex, ez, { spacing: 2.2, cols: 3, heading: h + PI / 2, ...(o.group || {}) });
    for (const u of us) { u.immobilized = true; u.holdFire = true; g.later(o.exit ?? 2.0, () => { u.immobilized = false; u.holdFire = false; }); }
    if (o.onLanded) o.onLanded(us);
  });
  return tDone;
}

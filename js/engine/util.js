// Allgemeine Hilfsfunktionen: Zufall, Rauschen, Mathe
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 2D-Value-Noise mit glatter Interpolation + fBm
export class Noise2D {
  constructor(seed = 1) {
    const rnd = mulberry32(seed);
    this.perm = new Uint8Array(512);
    this.vals = new Float32Array(256);
    const p = [];
    for (let i = 0; i < 256; i++) { p.push(i); this.vals[i] = rnd() * 2 - 1; }
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }
  _v(ix, iz) { return this.vals[this.perm[(ix & 255) + this.perm[iz & 255]]]; }
  get(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = this._v(ix, iz), b = this._v(ix + 1, iz), c = this._v(ix, iz + 1), d = this._v(ix + 1, iz + 1);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }
  fbm(x, z, oct = 4, lac = 2, gain = 0.5) {
    let s = 0, amp = 1, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) { s += amp * this.get(x * f, z * f); norm += amp; amp *= gain; f *= lac; }
    return s / norm;
  }
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
export const angleDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
// Optik-/Allgemeinzufall (nativ): Effekte, Modelle, Audio, UI. NICHT für Spielzustand verwenden – dafür srandom/srand/spick.
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// V3-R1: Simulations-Zufall (Seed-Strom, mulberry32) – für alles, was den Spielzustand beeinflusst (Treffer, Streuung, KI,
// Spawn-Versatz, Missionsskripte, Wetter-Abbruch, Satnet-Ausfälle …). Speichern/Laden und Wiederholungen (savegame.js) setzen
// den Seed und schalten den Strom nur während Laden/Simulationsschritt/Spielerkommando ein (SIM_RNG.on). Außerhalb (Menü,
// Online-Client, Editor-Vorschau, Optik-Methoden) liefert srandom() den nativen Zufall – so verschieben Optik, Caches,
// Qualitätsstufe oder Vorgeschichte der Seite den Strom nie. Zugriff in Missionen: g.rng().
export const SIM_RNG = { s: 0x2545f491, on: false, n: 0, hook: null };
const _native = Math.random;
export function srandom() {
  if (!SIM_RNG.on) return _native();
  SIM_RNG.n++;
  if (SIM_RNG.hook) SIM_RNG.hook(); // Prüfwerkzeuge (Aufrufspur)
  let a = (SIM_RNG.s = (SIM_RNG.s + 0x6d2b79f5) >>> 0);
  a = Math.imul(a ^ (a >>> 15), a | 1);
  a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
  return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
}
export const srand = (a = 0, b = 1) => a + srandom() * (b - a);
// Optik-Zufall in Sim-Dateien (Funken, Rauch, Leuchtspur-Streuung, Wrackteile …): immer nativ, auch während der Simulation –
// verbraucht weder Sim- noch Altstrom (savegame.js) und taucht in der Altstrom-Prüfung (rec.audit) nicht auf.
export const vrandom = () => _native();
export const vrand = (a = 0, b = 1) => a + _native() * (b - a);
export const spick = (arr) => arr[Math.floor(srandom() * arr.length)];
// Fisher-Yates mit Sim-Zufall (statt sort(() => Math.random() - 0.5))
export function sshuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(srandom() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; }

// Abstand Punkt zu Strecke (2D)
export function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = clamp(t, 0, 1);
  const cx = ax + t * dx, cz = az + t * dz;
  return Math.hypot(px - cx, pz - cz);
}
export function distToPolyline(px, pz, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegment(px, pz, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < best) best = d;
  }
  return best;
}
export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export const isTouchDevice = () => ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
export const isMobile = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (isTouchDevice() && Math.min(screen.width, screen.height) < 820);

export function fmtTime(s) {
  s = Math.max(0, Math.ceil(s));
  const m = Math.floor(s / 60), r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

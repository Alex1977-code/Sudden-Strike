// V5-LAND: Blattkarten-Atlas für Bäume, Büsche und Hecken (prozedural erzeugt, keine Bilddatei, keine DOM-Abhängigkeit).
// Ein RGBA-Atlas mit Alpha-Blattbüscheln (Laub grob/fein, Nadelzweig, Zweiggeflecht mit Schnee), Rinde und einer
// deckenden Fläche für massive Teile. Eigene Mipmaps mit Deckungserhalt (Alpha-Test bleibt in der Ferne dicht statt
// „auszudünnen“). Farben sind überwiegend grau (Einfärbung über Vertex-/Instanzfarbe); Schnee ist reinweiß und wird im
// Shader von der Instanzfärbung ausgenommen.
import * as THREE from 'three';
import { mulberry32 } from './util.js';

// Regionen (u0, v0, u1, v1) im Atlas; v = Zeile der Daten (DataTexture, flipY = false)
export const FREG = {
  leaf: [0.008, 0.008, 0.492, 0.492],     // grobes Laub (Eiche, Obst, Büsche, Hecken)
  needle: [0.508, 0.008, 0.992, 0.492],   // Nadelzweig (Fichte/Kiefer): u = vom Stamm zur Spitze
  fine: [0.008, 0.508, 0.492, 0.992],     // feines Laub (Birke, Pappel)
  twig: [0.508, 0.508, 0.742, 0.742],     // kahles Zweiggeflecht (Winter), Schnee oben
  snowNeedle: [0.758, 0.508, 0.992, 0.742], // Nadelzweig mit Schneeauflage
  bark: [0.508, 0.758, 0.742, 0.992],     // Rinde (deckend, Längsrillen)
  solid: [0.758, 0.758, 0.992, 0.992],    // deckend weiß (Kerne, Palmwedel, Stämme ohne Rinde)
};
export const SOLID_UV = [(FREG.solid[0] + FREG.solid[2]) / 2, (FREG.solid[1] + FREG.solid[3]) / 2];

let _cache = null;
export function foliageAtlas(size = 1024) {
  if (_cache && _cache.size === size) return _cache.tex;
  if (_cache) _cache.tex.dispose();
  const S = size, A = new Float32Array(S * S * 4); // r, g, b, a (linear 0..1, nicht vormultipliziert)
  const rnd = mulberry32(90517);
  // Pixel mit Deckung cov und Farbe c „übermalen“ (über-Operator)
  const put = (x, y, c, cov) => {
    if (x < 0 || y < 0 || x >= S || y >= S || cov <= 0) return;
    const o = (y * S + x) * 4, a0 = A[o + 3], a = cov + a0 * (1 - cov);
    if (a <= 0) return;
    for (let k = 0; k < 3; k++) A[o + k] = (c[k] * cov + A[o + k] * a0 * (1 - cov)) / a;
    A[o + 3] = a;
  };
  const reg = (r) => [Math.round(r[0] * S), Math.round(r[1] * S), Math.round(r[2] * S), Math.round(r[3] * S)];
  // Blatt: spitze Ellipse (Länge L, Breite W, Winkel an), Mittelrippe heller, Kanten weich
  const leaf = (cx, cy, L, W, an, v, tint = [1, 1, 1]) => {
    const ca = Math.cos(an), sa = Math.sin(an), R = Math.ceil(L + 1);
    for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, u = dx * ca + dy * sa, w = -dx * sa + dy * ca;
      const t = (u / L + 1) * 0.5; if (t <= 0 || t >= 1) continue;
      const sn = Math.sin(Math.PI * t), hw = W * sn * (1.25 - 0.25 * sn) * (1 - 0.25 * t);
      const e = hw - Math.abs(w); if (e <= -0.6) continue;
      const cov = Math.min(1, e + 0.6);
      const rib = Math.abs(w) < 0.6 ? 1.08 : 1, side = 0.92 + 0.16 * (w > 0 ? 1 : 0);
      const vv = Math.min(0.8, v * rib * side * (0.9 + 0.2 * t)); // ≤ 0,8: Laub nie als „Schnee“ erkannt (Shader)
      put(x, y, [vv * tint[0], vv * tint[1], vv * tint[2]], cov);
    }
  };
  // Linie (Zweig/Nadel) mit Breite, weiche Kanten
  const line = (x0, y0, x1, y1, w0, w1, c) => {
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1, R = Math.max(w0, w1) + 1;
    for (let y = Math.floor(Math.min(y0, y1) - R); y <= Math.max(y0, y1) + R; y++) for (let x = Math.floor(Math.min(x0, x1) - R); x <= Math.max(x0, x1) + R; x++) {
      let t = ((x + 0.5 - x0) * dx + (y + 0.5 - y0) * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x + 0.5 - x0 - t * dx, ey = y + 0.5 - y0 - t * dy, d = Math.sqrt(ex * ex + ey * ey), w = (w0 + (w1 - w0) * t) * 0.5;
      const cov = Math.min(1, w + 0.5 - d); if (cov > 0) put(x, y, c, cov);
    }
  };
  const blobPx = (cx, cy, r, c, soft = 0.7) => {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); const cov = Math.min(1, (r - d) / soft + 0.5); if (cov > 0) put(x, y, c, cov);
    }
  };
  // Unregelmäßige Büschel-Silhouette: Dichte nimmt zum Rand ab, mehrere Lappen
  const lobes = (n) => Array.from({ length: n }, () => [rnd() * 6.283, 0.55 + rnd() * 0.45]);
  const inCluster = (fx, fy, L) => {
    const an = Math.atan2(fy, fx), d = Math.hypot(fx, fy);
    let r = 0.62; for (const [a, k] of L) r += 0.22 * k * Math.max(0, Math.cos(an - a)) ** 3;
    return d / Math.min(0.98, r);
  };
  const S1 = S / 1024; // Pixelmaßstab relativ zur 1024er Fassung
  // --- grobes Laub ---
  const fillLeaves = (R, nLeaf, L, W, twigs, grain) => {
    const [x0, y0, x1, y1] = reg(R), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hr = (x1 - x0) / 2;
    const lb = lobes(5);
    // Zweige unter dem Laub (dunkel)
    for (let i = 0; i < twigs; i++) {
      const an = rnd() * 6.283, l = hr * (0.45 + rnd() * 0.45);
      line(cx + Math.cos(an) * hr * 0.05, cy + Math.sin(an) * hr * 0.05, cx + Math.cos(an) * l, cy + Math.sin(an) * l, 4 * S1, 1.2 * S1, [0.22, 0.19, 0.16]);
    }
    for (let i = 0; i < nLeaf; i++) {
      const rr = Math.sqrt(rnd()), an = rnd() * 6.283, fx = Math.cos(an) * rr, fy = Math.sin(an) * rr;
      const q = inCluster(fx, fy, lb); if (q > 1 || (q > 0.8 && rnd() < (q - 0.8) * 4)) continue;
      // innen dunkler (Eigenschatten), außen heller, Grünstich leicht variiert
      const v = (0.66 + 0.26 * rnd()) * (0.86 + 0.14 * (1 - q)); // V5-OBJ: Mitteltöne heller (Wald von oben nicht schwarz)
      const ht = rnd(), tint = [0.94 + 0.1 * ht, 1.0, 0.86 + 0.1 * (1 - ht)];
      leaf(cx + fx * hr, cy + fy * hr, (L * (0.7 + rnd() * 0.6)) * S1, (W * (0.7 + rnd() * 0.5)) * S1, rnd() * 6.283, Math.min(0.86, v * grain), tint);
    }
  };
  fillLeaves(FREG.leaf, 2300, 13, 6.5, 9, 1);
  fillLeaves(FREG.fine, 4200, 8, 3.6, 12, 1.04);
  // --- Nadelzweig: Achse von links (Stamm) nach rechts (Spitze), fächerförmige Seitentriebe, dichte Nadeln ---
  const needles = (R, snow) => {
    const [x0, y0, x1, y1] = reg(R), cy = (y0 + y1) / 2, len = x1 - x0, hh = (y1 - y0) / 2;
    const C_TW = [0.30, 0.24, 0.18], segs = [];
    const shoot = (ax, ay, bx, by, w, depth) => {
      line(ax, ay, bx, by, w, w * 0.4, C_TW);
      segs.push([ax, ay, bx, by, depth]);
      const l = Math.hypot(bx - ax, by - ay), n = Math.round(l / (1.6 * S1)), dir = Math.atan2(by - ay, bx - ax);
      for (let i = 0; i < n; i++) {
        const t = i / n, px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
        for (const sgn of [-1, 1]) {
          const a = dir + sgn * (0.6 + rnd() * 0.55), nl = (12 + rnd() * 9) * S1 * (1 - 0.3 * t);
          const v = 0.5 + rnd() * 0.3;
          line(px, py, px + Math.cos(a) * nl, py + Math.sin(a) * nl, 2.6 * S1, 1.1 * S1, [v * 0.92, v, v * 0.9]);
        }
      }
      if (depth > 0) {
        const k = depth > 1 ? 9 : 5;
        for (let i = 1; i <= k; i++) {
          const t = i / (k + 1) + (rnd() - 0.5) * 0.05, px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
          const sgn = i % 2 ? 1 : -1, a = dir + sgn * (0.5 + rnd() * 0.35), sl = l * (0.42 + 0.2 * rnd()) * (1 - t * 0.6);
          shoot(px, py, px + Math.cos(a) * sl, py + Math.sin(a) * sl, w * 0.62, depth - 1);
        }
      }
    };
    shoot(x0 + 4 * S1, cy, x1 - 10 * S1, cy + (rnd() - 0.5) * hh * 0.15, 7 * S1, 2);
    if (snow) {
      // Schneepolster auf den Trieben: Ketten weicher, überlappender Flecken entlang der Äste (oben dichter, unregelmäßig)
      for (const [ax, ay, bx, by, d] of segs) {
        const l = Math.hypot(bx - ax, by - ay), n = Math.round(l / (5 * S1));
        for (let i = 0; i < n; i++) {
          if (rnd() < 0.3) continue;
          const t = (i + rnd()) / n, px = ax + (bx - ax) * t + (rnd() - 0.5) * 5 * S1, py = ay + (by - ay) * t + (rnd() - 0.5) * 5 * S1;
          const r = (d === 2 ? 7 : d === 1 ? 5 : 3.5) * S1 * (0.6 + rnd() * 0.7) * (1 - 0.4 * t);
          const v = 0.86 + rnd() * 0.06; // V5-OBJ: ruhiger, grauweiß (kein Glitzern)
          blobPx(px, py, r, [v, v, v], 2.0 * S1);
        }
      }
    }
  };
  needles(FREG.needle, false);
  needles(FREG.snowNeedle, true);
  // --- Zweiggeflecht (kahle Kronenpartie): Fächer feiner Zweige von unten nach oben, Schneereste auf Gabelungen ---
  {
    const [x0, y0, x1, y1] = reg(FREG.twig), cx = (x0 + x1) / 2, hr = (x1 - x0) / 2;
    const br = (x, y, a, l, w, d) => {
      const ex = x + Math.cos(a) * l, ey = y + Math.sin(a) * l;
      const v = 0.30 + rnd() * 0.14;
      line(x, y, ex, ey, w, w * 0.6, [v * 1.06, v, v * 0.9]);
      // V5-OBJ: weniger, größere, weichere und grauere Schneereste; Zweige nicht unter 1,5 px (beruhigt das Flimmern in der Ferne)
      if (d >= 3 && rnd() < 0.06) { const r = (1.3 + rnd() * 1.2) * S1; blobPx(ex + (rnd() - 0.5) * 2, ey - r * 0.5, r, [0.81, 0.81, 0.82], 1.6 * S1); }
      if (d < 6) for (let k = 0; k < 2 + (rnd() < 0.5 ? 1 : 0); k++) br(ex, ey, a + (rnd() - 0.5) * 1.1, l * (0.66 + rnd() * 0.16), Math.max(1.5 * S1, w * 0.66), d + 1);
    };
    for (let i = 0; i < 5; i++) br(cx + (rnd() - 0.5) * hr * 0.3, y1 - 2 * S1, -Math.PI / 2 + (i - 2) * 0.34 + (rnd() - 0.5) * 0.2, hr * 0.5, 4.5 * S1, 1);
  }
  // --- Rinde: Längsrillen und Flecken (deckend) ---
  {
    const [x0, y0, x1, y1] = reg(FREG.bark);
    for (let y = y0 - 2; y < y1 + 2; y++) for (let x = x0 - 2; x < x1 + 2; x++) {
      const u = (x - x0) / (x1 - x0), v = (y - y0) / (y1 - y0);
      const f = Math.sin(u * 6.283 * 9 + Math.sin(v * 13 + u * 4) * 1.4) * 0.5 + 0.5, g = Math.sin(u * 6.283 * 23 + v * 3) * 0.5 + 0.5;
      const val = 0.72 + 0.2 * f * f - 0.14 * g * g * g + (rnd() - 0.5) * 0.06;
      put(x, y, [val, val * 0.98, val * 0.95], 1);
    }
  }
  {
    const [x0, y0, x1, y1] = reg(FREG.solid);
    for (let y = y0 - 2; y < y1 + 2; y++) for (let x = x0 - 2; x < x1 + 2; x++) put(x, y, [1, 1, 1], 1);
  }
  // transparente Texel: Farbe aus der Nachbarschaft (gegen dunkle Säume beim Filtern)
  bleed(A, S);
  // Mipmaps mit Deckungserhalt
  const levels = [];
  let cur = A, w = S;
  const cov0 = coverage(A, 0.5);
  while (w >= 1) {
    levels.push({ data: toBytes(cur), width: w, height: w });
    if (w === 1) break;
    const nw = w >> 1, nx = new Float32Array(nw * nw * 4);
    for (let y = 0; y < nw; y++) for (let x = 0; x < nw; x++) {
      let r = 0, g = 0, b = 0, a = 0, ws = 0;
      for (let k = 0; k < 4; k++) {
        const o = (((y * 2 + (k >> 1)) * w) + x * 2 + (k & 1)) * 4, aa = cur[o + 3], ww = aa + 0.02;
        r += cur[o] * ww; g += cur[o + 1] * ww; b += cur[o + 2] * ww; a += aa; ws += ww;
      }
      const o = (y * nw + x) * 4; nx[o] = r / ws; nx[o + 1] = g / ws; nx[o + 2] = b / ws; nx[o + 3] = a / 4;
    }
    // Alpha so skalieren, dass der Anteil > 0,5 dem der Grundstufe entspricht
    let lo = 0.5, hi = 4;
    for (let it = 0; it < 12; it++) { const m = (lo + hi) / 2; if (coverage(nx, 0.5 / m) < cov0) lo = m; else hi = m; }
    const k = (lo + hi) / 2;
    for (let i = 3; i < nx.length; i += 4) nx[i] = Math.min(1, nx[i] * k);
    cur = nx; w = nw;
  }
  const tex = new THREE.DataTexture(levels[0].data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.mipmaps = levels;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  tex.userData.foliage = true;
  _cache = { size, tex };
  return tex;
}
function coverage(A, th) { let n = 0; for (let i = 3; i < A.length; i += 4) if (A[i] > th) n++; return n / (A.length / 4); }
function toBytes(A) {
  const B = new Uint8Array(A.length);
  for (let i = 0; i < A.length; i++) { const v = A[i] * 255 + 0.5; B[i] = v < 0 ? 0 : v > 255 ? 255 : v; }
  return B;
}
// Farbe deckender Texel in transparente Texel übertragen (Pull-Push über eine Mittelwert-Pyramide; Alpha bleibt 0)
function bleed(A, S) {
  const lv = [];
  let w = S, cur = new Float32Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { const a = A[i * 4 + 3] > 0.02 ? 1 : 0; cur[i * 4] = A[i * 4] * a; cur[i * 4 + 1] = A[i * 4 + 1] * a; cur[i * 4 + 2] = A[i * 4 + 2] * a; cur[i * 4 + 3] = a; }
  lv.push({ w, d: cur });
  while (w > 1) {
    const nw = w >> 1, n = new Float32Array(nw * nw * 4);
    for (let y = 0; y < nw; y++) for (let x = 0; x < nw; x++) {
      const o = (y * nw + x) * 4;
      for (let k = 0; k < 4; k++) { const q = (((y * 2 + (k >> 1)) * w) + x * 2 + (k & 1)) * 4; n[o] += cur[q]; n[o + 1] += cur[q + 1]; n[o + 2] += cur[q + 2]; n[o + 3] += cur[q + 3]; }
    }
    lv.push({ w: nw, d: n }); cur = n; w = nw;
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x; if (A[i * 4 + 3] > 0.02) continue;
    for (let L = 1; L < lv.length; L++) {
      const { w: lw, d } = lv[L], o = ((y >> L) * lw + (x >> L)) * 4;
      if (d[o + 3] > 0) { A[i * 4] = d[o] / d[o + 3]; A[i * 4 + 1] = d[o + 1] / d[o + 3]; A[i * 4 + 2] = d[o + 2] / d[o + 3]; break; }
    }
  }
}

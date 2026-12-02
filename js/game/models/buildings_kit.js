// V4-BLD: Gebäude-Bauteile (reine Geometrie, gecacht) für den Gebäudeabschnitt in models.js:
//  - shellG: Außenwände eines Quaders mit echten Öffnungen (Fenster/Türen) samt Laibung, abgeschrägten Ecken,
//    Zwischenringen für Sockelschmutz und Schmutzfahnen unter den Fensterbänken (Vertexfarbe 'color', von mergeParts
//    ins Sammelmaterial übernommen). UVs weltmaßstäblich wie tiledBoxG (u entlang der Fassade, v = Höhe, je s Meter).
//  - windowG: Fenster für eine Öffnung (Blendrahmen, Flügel/Sprossen je Stil, Fensterbank, optional Faschen/Verdachung).
//  - doorG, corniceG (umlaufendes Gesims mit Profil), plinthG (Sockel mit abgeschrägter Oberkante), gutterG.
// Alle Teile ohne verdeckte Rückseiten (Dreiecksbudget), Vertexnormalen flach je Fläche.
import * as THREE from 'three';

const _cache = new Map();
const cached = (k, f) => { let g = _cache.get(k); if (!g) { g = f(); g.userData.shared = true; _cache.set(k, g); } return g; };
const r3 = (v) => Math.round(v * 1000) / 1000;

// Kleiner Geometrie-Baukasten: Vierecke mit Normalen, UVs und optional Vertexfarbe
class GB {
  constructor(withColor = false) { this.p = []; this.n = []; this.u = []; this.c = withColor ? [] : null; this.i = []; this.v = 0; }
  // a,b,c,d: [x,y,z] gegen den Uhrzeigersinn von außen gesehen; uv: [[u,v]x4]; col: [k0..k3] Helligkeitsfaktoren
  quad(a, b, c, d, uv = null, col = null) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const P = [a, b, c, d];
    for (let k = 0; k < 4; k++) {
      this.p.push(P[k][0], P[k][1], P[k][2]); this.n.push(nx, ny, nz);
      if (uv) this.u.push(uv[k][0], uv[k][1]); else this.u.push(0, 0);
      if (this.c) { const f = col ? col[k] : 1; if (Array.isArray(f)) this.c.push(f[0], f[1], f[2]); else this.c.push(f, f, f); }
    }
    const v = this.v; this.i.push(v, v + 1, v + 2, v, v + 2, v + 3); this.v += 4;
  }
  // Quader [x0,x1]×[y0,y1]×[z0,z1]; skip: Zeichenkette mit weggelassenen Seiten (x/X = -x/+x, y/Y, z/Z)
  box(x0, x1, y0, y1, z0, z1, skip = '', s = 0) {
    const uv = (a, b, c, d) => (s ? [[a / s, b / s], [c / s, b / s], [c / s, d / s], [a / s, d / s]] : null);
    if (!skip.includes('Z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], uv(x0, y0, x1, y1));
    if (!skip.includes('z')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], uv(-x1, y0, -x0, y1));
    if (!skip.includes('X')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], uv(-z1, y0, -z0, y1));
    if (!skip.includes('x')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], uv(z0, y0, z1, y1));
    if (!skip.includes('Y')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], uv(x0, z1, x1, z0));
    if (!skip.includes('y')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], uv(x0, z0, x1, z1));
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.v > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

// Fassaden des Quaders w × d (Mitte 0/0), Höhe y0..y1. Flächen wie c.faces in models.js: 0 = +z, 1 = -z, 2 = +x, 3 = -x;
// u läuft entlang der Fläche (rechts aus Sicht des Betrachters), Weltposition = Mitte + (cos ry·u, -sin ry·u).
const FACES = (w, d) => [
  { ry: 0, cx: 0, cz: d / 2, len: w }, { ry: Math.PI, cx: 0, cz: -d / 2, len: w },
  { ry: Math.PI / 2, cx: w / 2, cz: 0, len: d }, { ry: -Math.PI / 2, cx: -w / 2, cz: 0, len: d },
];
const ROWS = [0.35, 1.0, 1.8];
/**
 * Außenwand mit Öffnungen.
 * o: { w, d, y0, y1, s (UV-Maßstab), bevel (Eckfase m), depth (Laibungstiefe), holes: [{ fi, u, y0, y1, hw, streak }], top }
 * streak: Schmutzfahne unter der Öffnung (Länge m). Rückgabe: BufferGeometry mit position/normal/uv/color.
 */
export function shellG(o) {
  const { w, d, s = 4 } = o, y0 = o.y0 || 0, y1 = o.y1, bv = Math.min(o.bevel ?? 0.07, 0.25), t = o.depth ?? 0.22;
  const B = new GB(true), F = FACES(w, d);
  const STREAK = 0.74; // Helligkeit am oberen Ende der Schmutzfahne
  for (let fi = 0; fi < 4; fi++) {
    const f = F[fi], L = f.len, cs = Math.cos(f.ry), sn = Math.sin(f.ry);
    const P = (u, y, out = 0) => [f.cx + cs * u + sn * out, y, f.cz - sn * u + cs * out];
    const UV = (u, y) => [(u + L / 2) / s, y / s];
    const holes = (o.holes || []).filter((h) => h.fi === fi);
    const ul = -L / 2 + bv, ur = L / 2 - bv;
    // Rasterlinien
    const xs = new Set([ul, ur]), ys = new Set([y0, y1]);
    for (const r of ROWS) if (y0 + r < y1 - 0.2) ys.add(r3(y0 + r));
    for (const h of holes) {
      xs.add(r3(h.u - h.hw)); xs.add(r3(h.u + h.hw)); ys.add(r3(h.y0)); ys.add(r3(h.y1));
      if (h.streak) { xs.add(r3(h.u - h.hw * 0.8)); xs.add(r3(h.u)); xs.add(r3(h.u + h.hw * 0.8)); ys.add(r3(Math.max(y0, h.y0 - h.streak))); }
    }
    const X = [...xs].filter((x) => x >= ul - 1e-6 && x <= ur + 1e-6).sort((a, b) => a - b);
    const Y = [...ys].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((a, b) => a - b);
    const inHole = (u, y) => holes.some((h) => u > h.u - h.hw && u < h.u + h.hw && y > h.y0 && y < h.y1);
    // Helligkeit an (u, y): Schmutzfahne unter Öffnungen (oben dunkel, nach unten auslaufend)
    const shade = (u, y) => {
      let k = 1;
      for (const h of holes) {
        if (!h.streak || u < h.u - h.hw * 0.8 - 1e-6 || u > h.u + h.hw * 0.8 + 1e-6 || y > h.y0 + 1e-6 || y < h.y0 - h.streak - 1e-6) continue;
        const edge = Math.abs(u - h.u) > h.hw * 0.8 - 1e-3; // seitlich weich auslaufen
        const t2 = (h.y0 - y) / h.streak; k = Math.min(k, edge ? 1 : STREAK + (1 - STREAK) * t2);
      }
      return k;
    };
    for (let j = 0; j < Y.length - 1; j++) {
      const ya = Y[j], yb = Y[j + 1], ym = (ya + yb) / 2;
      let i = 0;
      while (i < X.length - 1) {
        const xm = (X[i] + X[i + 1]) / 2;
        if (inHole(xm, ym)) { i++; continue; }
        // zusammenhängende Zellen mit gleicher (neutraler) Schattierung zusammenfassen
        let k = i + 1;
        const plain = (a, b) => shade(a, ya) === 1 && shade(a, yb) === 1 && shade(b, ya) === 1 && shade(b, yb) === 1;
        if (plain(X[i], X[i + 1])) while (k < X.length - 1 && !inHole((X[k] + X[k + 1]) / 2, ym) && plain(X[k], X[k + 1])) k++;
        const xa = X[i], xb = X[k];
        B.quad(P(xa, ya), P(xb, ya), P(xb, yb), P(xa, yb), [UV(xa, ya), UV(xb, ya), UV(xb, yb), UV(xa, yb)],
          [shade(xa, ya), shade(xb, ya), shade(xb, yb), shade(xa, yb)]);
        i = k;
      }
    }
    // Laibungen (nach innen, Tiefe t)
    for (const h of holes) {
      const a = h.u - h.hw, b = h.u + h.hw, lo = h.y0, hi = h.y1, dk = 0.8;
      const uvS = (u0, yA, yB) => [[(u0 + L / 2) / s, yA / s], [(u0 + L / 2 + t) / s, yA / s], [(u0 + L / 2 + t) / s, yB / s], [(u0 + L / 2) / s, yB / s]];
      // linke Laibung (Normale +u), rechte (−u), Sturz (−y), Brüstung (+y)
      B.quad(P(a, lo, 0), P(a, lo, -t), P(a, hi, -t), P(a, hi, 0), uvS(a, lo, hi), [1, dk, dk, 1]);
      B.quad(P(b, lo, -t), P(b, lo, 0), P(b, hi, 0), P(b, hi, -t), uvS(b, lo, hi), [dk, 1, 1, dk]);
      B.quad(P(a, hi, 0), P(a, hi, -t), P(b, hi, -t), P(b, hi, 0), [UV(a, hi), UV(a, hi - t), UV(b, hi - t), UV(b, hi)], [0.9, 0.7, 0.7, 0.9]);
      if (!h.door) B.quad(P(a, lo, -t), P(a, lo, 0), P(b, lo, 0), P(b, lo, -t), [UV(a, lo - t), UV(a, lo), UV(b, lo), UV(b, lo - t)], [dk, 1, 1, dk]);
    }
  }
  // Eckfasen
  if (bv > 0.001) {
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const a = [sx * (w / 2 - bv), 0, sz * d / 2], b = [sx * w / 2, 0, sz * (d / 2 - bv)];
      const A = sx * sz > 0 ? a : b, Bp = sx * sz > 0 ? b : a;
      const u0 = (w / 2 + d / 2) / s;
      for (let j = 0; j < 1; j++) {
        const ys = [y0, ...ROWS.map((r) => y0 + r).filter((y) => y < y1 - 0.2), y1];
        for (let k = 0; k < ys.length - 1; k++) {
          const ya = ys[k], yb = ys[k + 1];
          B.quad([A[0], ya, A[2]], [Bp[0], ya, Bp[2]], [Bp[0], yb, Bp[2]], [A[0], yb, A[2]], [[u0, ya / s], [u0 + bv * 1.41 / s, ya / s], [u0 + bv * 1.41 / s, yb / s], [u0, yb / s]]);
        }
      }
    }
  }
  if (o.top !== false) { // Deckel (unter dem Dach meist verdeckt)
    const hw = w / 2, hd = d / 2;
    const pts = [[hw - bv, hd], [hw, hd - bv], [hw, -hd + bv], [hw - bv, -hd], [-hw + bv, -hd], [-hw, -hd + bv], [-hw, hd - bv], [-hw + bv, hd]];
    // als Fächer aus Vierecken (Achteck → 3 Vierecke)
    const q = (i0, i1, i2, i3) => B.quad([pts[i0][0], y1, pts[i0][1]], [pts[i1][0], y1, pts[i1][1]], [pts[i2][0], y1, pts[i2][1]], [pts[i3][0], y1, pts[i3][1]],
      [i0, i1, i2, i3].map((i) => [pts[i][0] / s, -pts[i][1] / s]));
    q(0, 1, 2, 3); q(0, 3, 4, 7); q(7, 4, 5, 6);
  }
  return B.build();
}

/**
 * Fenster für eine Öffnung ww × wh in einer Wand der Tiefe t. Ursprung = Öffnungsmitte auf der Fassadenebene, +z nach außen.
 * style: 'cross' (Kreuzstock), 'T' (Kämpfer + Pfosten unten, osteuropäisch), 'grid' (Sprossen 2×3), 'single', 'panel' (Plattenbau, 2 Flügel)
 * Rückgabe { frame, sill, trim|null, glassZ } – Rahmen/Sprossen, Fensterbank, Faschen (Putzrahmen) + Verdachung.
 */
export function windowG(ww, wh, t, style = 'cross', o = {}) {
  const k = `w${ww},${wh},${t},${style},${o.trim || 0},${o.head || 0},${o.lo ? 1 : 0}`;
  return cached(k, () => {
    const F = new GB(), x0 = -ww / 2, x1 = ww / 2, y0 = -wh / 2, y1 = wh / 2, fw = o.lo ? 0.07 : 0.06;
    const zb = -t + 0.04, zf = -t + 0.11; // Blendrahmen-Tiefe
    // Blendrahmen als Ring (Vorderseite + Innenkanten), Rückseite/Außenkanten liegen an der Laibung
    F.box(x0, x1, y1 - fw, y1, zb, zf, 'zYxX'); F.box(x0, x1, y0, y0 + fw, zb, zf, 'zyxX');
    F.box(x0, x0 + fw, y0 + fw, y1 - fw, zb, zf, 'zxyY'); F.box(x1 - fw, x1, y0 + fw, y1 - fw, zb, zf, 'zXyY');
    const zs0 = zb + 0.01, zs1 = zf - 0.005, bw = 0.045;
    const vbar = (x, ya, yb, wd = bw) => F.box(x - wd / 2, x + wd / 2, ya, yb, zs0, zs1, 'zyY');
    const hbar = (y, xa, xb, wd = bw) => F.box(xa, xb, y - wd / 2, y + wd / 2, zs0, zs1, 'zxX');
    const yi0 = y0 + fw, yi1 = y1 - fw, xi0 = x0 + fw, xi1 = x1 - fw;
    if (!o.lo) {
      if (style === 'cross') { const yt = y1 - wh * 0.3; hbar(yt, xi0, xi1, 0.07); vbar(0, yi0, yt - 0.035, 0.07); vbar(0, yt + 0.035, yi1, 0.05); }
      else if (style === 'T') { const yt = y1 - wh * 0.28; hbar(yt, xi0, xi1, 0.07); vbar(0, yi0, yt - 0.035, 0.07); vbar(ww * 0.18, yt + 0.035, yi1, 0.04); }
      else if (style === 'grid') { vbar(0, yi0, yi1, 0.06); for (const f of [1 / 3, 2 / 3]) hbar(y0 + wh * f, xi0, xi1, 0.035); for (const sx of [-1, 1]) vbar(sx * ww / 4, yi0, yi1, 0.03); }
      else if (style === 'panel') { vbar(-ww * 0.1, yi0, yi1, 0.06); hbar(y1 - wh * 0.25, xi0, -ww * 0.1 - 0.03, 0.05); }
    } else if (style !== 'single') vbar(0, yi0, yi1, 0.06);
    // Fensterbank außen (mit Überstand und Tropfkante)
    const S = new GB();
    const sb = o.lo ? 0.04 : 0.05;
    S.box(x0 - 0.05, x1 + 0.05, y0 - sb, y0 + 0.005, zb + 0.06, 0.07, 'z');
    let trim = null;
    if (o.trim) { // Faschen: Putzrahmen auf der Fassade, oben optional Verdachung (Gesims)
      const T = new GB(), tw = o.trim, tz = 0.035;
      T.box(x0 - tw, x1 + tw, y1, y1 + tw, 0, tz, 'z'); T.box(x0 - tw, x0, y0 - 0.02, y1, 0, tz, 'zyY'); T.box(x1, x1 + tw, y0 - 0.02, y1, 0, tz, 'zyY');
      if (o.head) { T.box(x0 - tw - 0.08, x1 + tw + 0.08, y1 + tw, y1 + tw + 0.09, 0, 0.13, 'z'); T.box(x0 - tw - 0.03, x1 + tw + 0.03, y1 + tw + 0.09, y1 + tw + 0.15, 0, 0.09, 'zy'); }
      trim = T.build();
    }
    const g = { frame: F.build(), sill: S.build(), trim, glassZ: zb + 0.045 };
    for (const v of Object.values(g)) if (v && v.isBufferGeometry) v.userData.shared = true;
    return Object.assign(new THREE.BufferGeometry(), { userData: { parts: g } });
  }).userData.parts;
}

/** Tür in einer Öffnung dw × dh (Unterkante y=0) einer Wand der Tiefe t: Blendrahmen, Türblatt mit Füllungen, Schwelle. */
export function doorG(dw, dh, t, style = 'panel') {
  return cached(`d${dw},${dh},${t},${style}`, () => {
    const F = new GB(), L = new GB(), x0 = -dw / 2, x1 = dw / 2, zb = -t + 0.05, zf = -t + 0.13, fw = 0.08;
    F.box(x0, x1, dh - fw, dh, zb, zf, 'zYxX'); F.box(x0, x0 + fw, 0, dh - fw, zb, zf, 'zxy'); F.box(x1 - fw, x1, 0, dh - fw, zb, zf, 'zXy');
    F.box(x0 - 0.02, x1 + 0.02, -0.02, 0.04, zb, 0.06, 'zy'); // Schwelle
    const lz0 = zb + 0.015, lz1 = zb + 0.06;
    L.box(x0 + fw, x1 - fw, 0.04, dh - fw, lz0 - 0.02, lz1, 'zxXyY');
    if (style === 'panel') {
      const iw = dw - 2 * fw, ph = (dh - fw - 0.04);
      for (const [ya, yb] of [[0.18, ph * 0.45], [ph * 0.52, ph - 0.14]]) for (const sx of [-1, 1]) {
        const xa = sx < 0 ? x0 + fw + 0.08 : 0.04, xb = sx < 0 ? -0.04 : x1 - fw - 0.08;
        if (iw > 0.7) L.box(xa, xb, ya, yb, lz1, lz1 + 0.02, 'z'); else if (sx < 0) L.box(x0 + fw + 0.08, x1 - fw - 0.08, ya, yb, lz1, lz1 + 0.02, 'z');
      }
    } else if (style === 'plank') for (let k = 1; k < 5; k++) L.box(x0 + fw + k * (dw - 2 * fw) / 5 - 0.01, x0 + fw + k * (dw - 2 * fw) / 5 + 0.01, 0.06, dh - fw - 0.02, lz1, lz1 + 0.01, 'zyY');
    L.box(x1 - fw - 0.16, x1 - fw - 0.1, dh * 0.46, dh * 0.5, lz1, lz1 + 0.06, 'z'); // Klinke
    const g = { frame: F.build(), leaf: L.build(), glassZ: zb + 0.035 };
    for (const v of Object.values(g)) if (v && v.isBufferGeometry) v.userData.shared = true;
    return Object.assign(new THREE.BufferGeometry(), { userData: { parts: g } });
  }).userData.parts;
}

/**
 * Umlaufendes Gesims um den Quader w × d auf Höhe y. prof: Liste [Überstand, Höhe] von unten nach oben (gestuftes Profil).
 * Ecken auf Gehrung (jede Stufe als umlaufender Rahmen).
 */
export function corniceG(w, d, prof = [[0.06, 0.08], [0.14, 0.1], [0.22, 0.08]], s = 4) {
  return cached(`co${w},${d},${JSON.stringify(prof)},${s}`, () => {
    const B = new GB();
    let y = 0;
    for (const [o, h] of prof) {
      const X = w / 2 + o, Z = d / 2 + o;
      B.box(-X, X, y, y + h, Z - o - 0.02, Z, 'z', s); B.box(-X, X, y, y + h, -Z, -Z + o + 0.02, 'Z', s);
      B.box(X - o - 0.02, X, y, y + h, -Z + o + 0.02, Z - o - 0.02, 'xzZ', s); B.box(-X, -X + o + 0.02, y, y + h, -Z + o + 0.02, Z - o - 0.02, 'XzZ', s);
      y += h;
    }
    return B.build();
  });
}
/** Sockel w × d, Höhe h, Vorsprung g, Oberkante abgeschrägt (Wasserschlag). */
export function plinthG(w, d, h, g = 0.08, s = 3) {
  return cached(`pl${w},${d},${h},${g},${s}`, () => {
    const B = new GB(), X = w / 2 + g, Z = d / 2 + g, hb = Math.max(0.05, h - g);
    B.box(-X, X, -0.6, hb, -Z, Z, 'yY', s); // V5-LAND: Sockel reicht 0,6 m in den Boden (kein Spalt am Hang)
    // Schräge vom Vorsprung zurück zur Wand
    const q = (a, b, c, d2) => B.quad(a, b, c, d2);
    q([-X, hb, Z], [X, hb, Z], [w / 2, h, d / 2], [-w / 2, h, d / 2]);
    q([X, hb, -Z], [-X, hb, -Z], [-w / 2, h, -d / 2], [w / 2, h, -d / 2]);
    q([X, hb, Z], [X, hb, -Z], [w / 2, h, -d / 2], [w / 2, h, d / 2]);
    q([-X, hb, -Z], [-X, hb, Z], [-w / 2, h, d / 2], [-w / 2, h, -d / 2]);
    return B.build();
  });
}
/** Halbrunde Dachrinne (Länge len entlang z) mit Wulst; Ursprung = Rinnenmitte. */
export function gutterG(len, r = 0.075) {
  return cached(`gu${len},${r}`, () => {
    const B = new GB(), n = 5;
    for (let i = 0; i < n; i++) {
      const a0 = Math.PI + i / n * Math.PI, a1 = Math.PI + (i + 1) / n * Math.PI;
      const p = (a, z) => [Math.cos(a) * r, Math.sin(a) * r, z];
      B.quad(p(a0, len / 2), p(a1, len / 2), p(a1, -len / 2), p(a0, -len / 2));
      B.quad(p(a1, len / 2), p(a0, len / 2), p(a0, -len / 2), p(a1, -len / 2)); // Innenseite
    }
    B.box(r - 0.01, r + 0.02, -0.01, 0.025, -len / 2, len / 2, 'zZx');
    return B.build();
  });
}
export const BK = { GB, shellG, windowG, doorG, corniceG, plinthG, gutterG, FACES };

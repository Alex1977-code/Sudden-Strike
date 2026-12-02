// V4-VEH-A: Fahrzeug-Baukasten „realistisch statt Klötzchen“.
// Bereitgestellt über MODEL_KIT.vk (und direkt importierbar). Alle Geometrien gecacht und geteilt (userData.shared),
// Welt-UVs (Kachel 6 m) für Tarnmuster, gefaste Kanten, Querschnitts-Wannen (shell), Drehkörper (rev: Räder, Rohre),
// Kettenband entlang der Rollen-Hülle, PBR-Lack mit prozeduralem Tarnmuster + Staub/Abnutzung + Detail-Normal-Map.
// Vorwärts = +z, rechts = +x, Boden y = 0. Qualitätsstufen: high | medium | low (Handy) | lod (Fernform, ≤ ~600 △).
// Die Normal-Map hängt an map.userData.vkNormal; das Sammelmaterial von optimize() übernimmt sie (models.js uberMat).
import * as THREE from 'three';
import { Materials as M, initMats, MODEL_KIT } from '../models.js';

// ------------------------------------------------------------------ Qualität
let Q = 'high';
export function vkSetQuality(q) { Q = q === 'low' || q === 'medium' || q === 'lod' ? q : 'high'; }
const sg = (h, m, l, f) => (Q === 'high' ? h : Q === 'medium' ? m : Q === 'low' ? l : (f ?? l));
const det = (lvl = 2) => (Q === 'high' ? 3 : Q === 'medium' ? 2 : Q === 'low' ? 1 : 0) >= lvl; // Detailstufe: 3 hoch … 0 fern
const rnd = (seed) => { let s = seed % 2147483647 || 1; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

// ------------------------------------------------------------------ Geometrie-Cache & Grundbau
const GC = new Map();
const kf = (a) => JSON.stringify(a, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v));
function cached(key, fn) { let g = GC.get(key); if (!g) { g = fn(); g.userData.shared = true; g.userData.vkKey = key.slice(0, 40); g.computeBoundingSphere(); GC.set(key, g); } return g; }

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
// Welt-UVs: dominante Normalenachse wählt die Projektion (Kachel S Meter)
function boxUV(geo, S = 6) {
  const P = geo.attributes.position, N = geo.attributes.normal, n = P.count, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = x; v = z; } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u / S + 0.37; uv[i * 2 + 1] = v / S + 0.11;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
// Dreiecksliste → flach schattierte Geometrie
function flatGeo(pos, uvS = 6, uvs = null) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  if (uvs) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2)); else boxUV(g, uvS);
  return g;
}
function pushTri(out, a, b, c) { out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); }
// Dreieck mit gewünschter Außenrichtung d (wird bei Bedarf umgedreht)
function pushTriDir(out, a, b, c, d) {
  _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _c.crossVectors(_a, _b);
  if (_c.x * d[0] + _c.y * d[1] + _c.z * d[2] < 0) pushTri(out, a, c, b); else pushTri(out, a, b, c);
}

// ------------------------------------------------------------------ Querschnitte (x,y), gegen den Uhrzeigersinn
const area2 = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
// Ecken i mit Fase cs[i] (>0) abschneiden
function chamferPoly(pts, cs) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const c = typeof cs === 'number' ? cs : cs[i] || 0;
    const p = pts[i];
    if (c <= 0) { out.push(p); continue; }
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const ca = Math.min(c, la * 0.45), cb = Math.min(c, lb * 0.45);
    out.push([p[0] + (a[0] - p[0]) / la * ca, p[1] + (a[1] - p[1]) / la * ca], [p[0] + (b[0] - p[0]) / lb * cb, p[1] + (b[1] - p[1]) / lb * cb]);
  }
  return out;
}
// Polygon um d nach innen versetzen (Gehrung, für konvexe/leicht konkave Formen)
function insetPoly(p, d) {
  const n = p.length, ccw = area2(p) > 0 ? 1 : -1, out = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
    let e1x = b[0] - a[0], e1y = b[1] - a[1], e2x = c[0] - b[0], e2y = c[1] - b[1];
    const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1; e1x /= l1; e1y /= l1; e2x /= l2; e2y /= l2;
    const n1x = -e1y * ccw, n1y = e1x * ccw, n2x = -e2y * ccw, n2y = e2x * ccw; // Innennormalen
    let mx = n1x + n2x, my = n1y + n2y; const dot = 1 + n1x * n2x + n1y * n2y;
    const k = d / Math.max(0.35, dot); mx *= k; my *= k;
    out.push([b[0] + mx, b[1] + my]);
  }
  return out;
}
const SEC = {
  // Rechteck mit Fasen oben (ct) und unten (cb)
  box(w, yb, yt, ct = 0.06, cb = 0.03) { const h = w / 2; return chamferPoly([[-h, yb], [h, yb], [h, yt], [-h, yt]], [Math.max(cb, 0.004), Math.max(cb, 0.004), Math.max(ct, 0.004), Math.max(ct, 0.004)]); },
  // Sechseck: Boden wb@yb, breiteste Stelle wm@ym, Dach wt@yt (geneigte Seiten wie BMP/BTR/Bradley)
  hex(wb, yb, wm, ym, wt, yt, ct = 0.05) { return chamferPoly([[-wb / 2, yb], [wb / 2, yb], [wm / 2, ym], [wt / 2, yt], [-wt / 2, yt], [-wm / 2, ym]], [0.01, 0.01, 0.02, ct, ct, 0.02]); },
  // Kampfpanzer-Wanne: untere Wanne wl zwischen den Ketten, Kettenabdeckungen bis W
  T(wl, yb, W, ys, yt, ct = 0.06) { return chamferPoly([[-wl / 2, yb], [wl / 2, yb], [wl / 2, ys], [W / 2, ys], [W / 2, yt], [-W / 2, yt], [-W / 2, ys], [-wl / 2, ys]], [0.03, 0.03, 0, 0.015, ct, ct, 0.015, 0]); },
  // Trapez (Aufbauten mit geneigten Seiten): Boden wb@yb, Dach wt@yt
  trap(wb, yb, wt, yt, ct = 0.05, cb = 0.02) { return chamferPoly([[-wb / 2, yb], [wb / 2, yb], [wt / 2, yt], [-wt / 2, yt]], [Math.max(cb, 0.004), Math.max(cb, 0.004), Math.max(ct, 0.004), Math.max(ct, 0.004)]); },
  // Ellipse (Rümpfe von Luftfahrzeugen), n Punkte, optional abgeflachter Boden
  ell(rx, ry, cy = 0, n = 12, flat = 0) { const o = []; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i / n * Math.PI * 2; let y = Math.sin(a) * ry; if (flat && y < -ry * (1 - flat)) y = -ry * (1 - flat); o.push([Math.cos(a) * rx, cy + y]); } return o; },
  // Superellipse (abgerundetes Rechteck)
  rrect(w, h, cy = 0, n = 16, e = 4) { const o = []; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); o.push([Math.sign(c) * Math.pow(Math.abs(c), 2 / e) * w / 2, cy + Math.sign(s) * Math.pow(Math.abs(s), 2 / e) * h / 2]); } return o; },
};

// Querschnitts-Körper: stations = [{ z, p:[[x,y]…] }] (alle p gleiche Punktzahl), Enden verschlossen.
// o.endCh: Fase an Front/Heck (zusätzliche, eingerückte Endstation) · o.smooth: weich schattiert (Rümpfe)
function gShell(stations, o = {}) {
  const key = 'sh' + (Q === 'lod' && o.endCh ? 'L' : '') + kf([stations, o]);
  return cached(key, () => {
    let st = stations.map((s) => ({ z: s.z, p: s.p.map((q) => [q[0], q[1]]) }));
    if (st[0].z > st[st.length - 1].z) st.reverse();
    if (area2(st[0].p) < 0) for (const s of st) s.p.reverse();
    const ec = Q === 'lod' ? 0 : o.endCh || 0;
    if (ec > 0) {
      const f = st[0], l = st[st.length - 1];
      st = [{ z: f.z, p: insetPoly(f.p, ec) }, { z: f.z + ec, p: f.p }, ...st.slice(1, -1), { z: l.z - ec, p: l.p }, { z: l.z, p: insetPoly(l.p, ec) }];
    }
    const n = st[0].p.length;
    const P = (s, i) => [st[s].p[i % n][0], st[s].p[i % n][1], st[s].z];
    const caps = (s, front) => {
      const v2 = st[s].p.map((q) => new THREE.Vector2(q[0], q[1]));
      const tris = THREE.ShapeUtils.triangulateShape(v2, []);
      return tris.map((t) => (THREE.ShapeUtils.area([v2[t[0]], v2[t[1]], v2[t[2]]]) > 0) === front ? t : [t[0], t[2], t[1]]);
    };
    if (o.smooth) {
      const pos = [], idx = [];
      for (let s = 0; s < st.length; s++) for (let i = 0; i < n; i++) pos.push(...P(s, i));
      for (let s = 0; s < st.length - 1; s++) for (let i = 0; i < n; i++) {
        const a = s * n + i, b = s * n + (i + 1) % n, c = (s + 1) * n + (i + 1) % n, d = (s + 1) * n + i;
        idx.push(a, b, c, a, c, d);
      }
      // Kappen: eigene Vertices (harte Kante)
      for (const [s, front] of [[0, false], [st.length - 1, true]]) {
        const base = pos.length / 3; for (let i = 0; i < n; i++) pos.push(...P(s, i));
        for (const t of caps(s, front)) idx.push(base + t[0], base + t[1], base + t[2]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
      return boxUV(g, o.uv || 6);
    }
    const out = [];
    for (let s = 0; s < st.length - 1; s++) for (let i = 0; i < n; i++) {
      const a = P(s, i), b = P(s, i + 1), c = P(s + 1, i + 1), d = P(s + 1, i);
      const deg = (u, v) => Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]) + Math.abs(u[2] - v[2]) < 1e-5;
      if (!deg(a, b) || !deg(b, c)) pushTri(out, a, b, c);
      if (!deg(a, c) && !deg(c, d)) pushTri(out, a, c, d);
    }
    for (const [s, front] of [[0, false], [st.length - 1, true]]) for (const t of caps(s, front)) pushTri(out, P(s, t[0]), P(s, t[1]), P(s, t[2]));
    return flatGeo(out, o.uv || 6);
  });
}
// Gefaste Box (Mittelpunkt im Ursprung)
// Kleine/dünne Teile ohne Fase (Fase wäre unsichtbar), mittlere mit Fase an den Längskanten, große rundum gefast.
function gBox(w, h, d, c = 0.04) {
  const mn = Math.min(w, h, d), mx = Math.max(w, h, d);
  if (c < 0.015 || mn < 0.07 || mx < 0.45 || Q === 'lod' || (Q === 'low' && mx < 1.2)) return cached(`bx${kf([w, h, d])}`, () => boxUV(new THREE.BoxGeometry(w, h, d).toNonIndexed()));
  const full = mx > 1.0 && mn > 0.25 && Q !== 'low';
  // Längsachse = längste Abmessung (Fasen laufen entlang)
  if (!full && w >= d && w >= h) return cached(`bxw${kf([w, h, d, c])}`, () => { const g = gShell([{ z: -w / 2, p: SEC.box(d, -h / 2, h / 2, c, c) }, { z: w / 2, p: SEC.box(d, -h / 2, h / 2, c, c) }]).clone(); g.rotateY(Math.PI / 2); return boxUV(g); });
  return gShell([{ z: -d / 2, p: SEC.box(w, -h / 2, h / 2, c, c) }, { z: d / 2, p: SEC.box(w, -h / 2, h / 2, c, c) }], { endCh: full ? Math.min(c, d * 0.3) : 0 });
}
// Grundriss-Prisma: Polygon in (x,z), von y0 bis y1; Dach um top skaliert (geneigte Wände), Fasen ct/cb
function gPrism(poly, y0, y1, o = {}) {
  const key = 'pr' + kf([poly, y0, y1, o]);
  return cached(key, () => {
    const { ct = 0.05, top = 1, topZ = 0, topX = 0, cb = 0.02 } = o;
    const base = poly.map((p) => [p[0], -p[1]]);
    let cx = 0, cy = 0; for (const p of base) { cx += p[0]; cy += p[1]; } cx /= base.length; cy /= base.length;
    const sc = (p, s) => p.map((q) => [cx + (q[0] - cx) * s + topX, cy + (q[1] - cy) * s - topZ]);
    const T = sc(base, top);
    const st = [{ z: y0, p: cb > 0 ? insetPoly(base, cb) : base }];
    if (cb > 0) st.push({ z: y0 + cb, p: base });
    st.push({ z: y1 - ct, p: sc(base, 1 + (top - 1) * (y1 - ct - y0) / (y1 - y0)) });
    if (ct > 0) st.push({ z: y1, p: insetPoly(T, ct) });
    const g = gShell(st, { uv: o.uv }).clone();
    g.rotateX(-Math.PI / 2);
    g.computeVertexNormals(); boxUV(g, o.uv || 6);
    return g;
  });
}
// Drehkörper: profile [[r, a], …] (a = Achskoordinate), Achse 'x' | 'y' | 'z'. Reihenfolge des Profils:
// außen entlang (von −a nach +a) und dann zur Achse hin → Normalen zeigen nach außen. knob: { band, amt, every } = Stollen/Zähne.
function gRev(profile, o = {}) {
  const segs = o.segs || 12;
  const key = 'rv' + kf([profile, o, segs]);
  return cached(key, () => {
    const axis = o.axis || 'x', a0 = o.a0 || 0, a1 = o.a1 ?? Math.PI * 2, full = !o.a1;
    const pt = (r, a, t) => { const c = Math.cos(t) * r, s = Math.sin(t) * r; return axis === 'x' ? [a, c, s] : axis === 'z' ? [c, s, a] : [s, a, c]; };
    const pos = [], idx = [];
    const ns = full ? segs : segs + 1;
    for (let j = 0; j < profile.length - 1; j++) {
      const base = pos.length / 3;
      for (const k of [j, j + 1]) for (let i = 0; i < ns; i++) {
        const t = a0 + (a1 - a0) * i / segs;
        let r = profile[k][0];
        if (o.knob && o.knob.band === j && (i % (o.knob.every || 2)) === 1) r *= 1 - o.knob.amt;
        pos.push(...pt(r, profile[k][1], t));
      }
      for (let i = 0; i < segs; i++) {
        const a = base + i, b = base + (i + 1) % ns, c = base + ns + (i + 1) % ns, d = base + ns + i;
        idx.push(a, b, c, a, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx);
    let out = g;
    if (o.flat) { out = g.toNonIndexed(); }
    out.computeVertexNormals();
    return boxUV(out, o.uv || 6);
  });
}
// Gussturm / Kuppel: elliptischer Grundriss (Front-Radius rf, Heck rb, halbe Breite rx), Höhe h, weich schattiert
function gDome(o) {
  const { rf, rb, rx, h, y0 = 0, rings = sg(5, 4, 3, 2), seg = sg(20, 16, 12, 8), flat = 0.25, skew = 0 } = o;
  const key = 'dm' + kf([o, rings, seg]);
  return cached(key, () => {
    const st = [];
    for (let k = 0; k <= rings; k++) {
      const t = k / rings; const ang = t * Math.PI / 2 * (1 - flat * 0.6);
      const s = Math.cos(ang), y = y0 + Math.sin(ang) / Math.sin(Math.PI / 2 * (1 - flat * 0.6)) * h;
      const pts = [];
      for (let i = 0; i < seg; i++) {
        const a = i / seg * Math.PI * 2, cz = Math.cos(a);
        pts.push([Math.sin(a) * rx * s, (cz > 0 ? cz * rf : cz * rb) * s + skew * t]);
      }
      st.push({ z: y, p: pts.map((p) => [p[0], -p[1]]) });
    }
    const g = gShell(st, { smooth: true }).clone();
    g.rotateX(-Math.PI / 2); g.computeVertexNormals(); boxUV(g);
    return g;
  });
}
// Kettenband entlang der konvexen Hülle der Rollen (circles: [[z, y, r]…] inkl. Kettendicke), Breite w, Dicke t
function gTrack(circles, w, t = 0.07, tile = 0.64) {
  const key = 'tk' + kf([circles, w, t, tile, Q]);
  return cached(key, () => {
    const pts = [];
    const ns = sg(12, 12, 10, 5); // V4-FIX: hoch 14 → 12, Fernform 6 → 5 (Dreiecksbudget Kampfpanzer)
    for (const [z, y, r] of circles) for (let i = 0; i < ns; i++) { const a = i / ns * Math.PI * 2; pts.push([z + Math.cos(a) * r, y + Math.sin(a) * r]); }
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    const loop = lo.slice(0, -1).concat(up.slice(0, -1)); // CCW in (z,y)
    let cz = 0, cy = 0; for (const p of loop) { cz += p[0]; cy += p[1]; } cz /= loop.length; cy /= loop.length;
    const n = loop.length, inner = insetPoly(loop, t);
    const len = []; let L = 0; for (let i = 0; i <= n; i++) { len.push(L); const a = loop[i % n], b = loop[(i + 1) % n]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    const reps = Math.max(1, Math.round(L / tile)), vs = (i) => len[i] / L * reps;
    const pos = [], uv = [];
    const quad = (A, B, C, D, ua, ub, uc, ud, dir) => {
      _a.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); _b.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]); _c.crossVectors(_a, _b);
      const ok = _c.x * dir[0] + _c.y * dir[1] + _c.z * dir[2] >= 0;
      const tri = (p, q, r, up, uq, ur) => { pos.push(...p, ...q, ...r); uv.push(...up, ...uq, ...ur); };
      if (ok) { tri(A, B, C, ua, ub, uc); tri(A, C, D, ua, uc, ud); } else { tri(A, C, B, ua, uc, ub); tri(A, D, C, ua, ud, uc); }
    };
    const P3 = (p, x) => [x, p[1], p[0]];
    const hw = w / 2;
    for (let i = 0; i < n; i++) {
      const a = loop[i], b = loop[(i + 1) % n], ia = inner[i], ib = inner[(i + 1) % n];
      const mz = (a[0] + b[0]) / 2 - cz, my = (a[1] + b[1]) / 2 - cy;
      const v0 = vs(i), v1 = vs(i + 1);
      quad(P3(a, -hw), P3(a, hw), P3(b, hw), P3(b, -hw), [0, v0], [1, v0], [1, v1], [0, v1], [0, my, mz]);
      if (Q !== 'lod') quad(P3(ia, -hw), P3(ia, hw), P3(ib, hw), P3(ib, -hw), [0, v0], [1, v0], [1, v1], [0, v1], [0, -my, -mz]);
      for (const sx of [-1, 1]) quad(P3(a, sx * hw), P3(ia, sx * hw), P3(ib, sx * hw), P3(b, sx * hw), [0.02, v0], [0.1, v0], [0.1, v1], [0.02, v1], [sx, 0, 0]);
    }
    return flatGeo(pos, 6, uv);
  });
}
// Bogenblech (Kotflügel über Rad): Radius r, Breite w, Winkel a0..a1 (0 = vorn waagrecht, π/2 = oben), Achse x
function gArc(r, w, a0 = 0.15, a1 = Math.PI - 0.15, t = 0.05) {
  return gRev([[r, -w / 2], [r, w / 2], [r - t, w / 2]], { a0, a1, segs: sg(8, 6, 5, 3), flat: true });
}

// ------------------------------------------------------------------ Texturen (prozedural, nahtlos kachelbar)
function vnoise(N, cells, seed) { // periodisches Wertrauschen, kubisch geglättet
  const r = rnd(seed * 7919 + cells), grid = new Float32Array(cells * cells); for (let i = 0; i < grid.length; i++) grid[i] = r();
  const out = new Float32Array(N * N), s = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) {
    const fy = y / N * cells, iy = Math.floor(fy), ty = s(fy - iy), y0 = iy % cells, y1 = (iy + 1) % cells;
    for (let x = 0; x < N; x++) {
      const fx = x / N * cells, ix = Math.floor(fx), tx = s(fx - ix), x0 = ix % cells, x1 = (ix + 1) % cells;
      const a = grid[y0 * cells + x0], b = grid[y0 * cells + x1], c = grid[y1 * cells + x0], d = grid[y1 * cells + x1];
      out[y * N + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
  }
  return out;
}
function fbm(N, cells, seed, oct = 4, gain = 0.5) {
  const out = new Float32Array(N * N); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) { const n = vnoise(N, cells << o, seed + o * 31); for (let i = 0; i < out.length; i++) out[i] += n[i] * amp; tot += amp; amp *= gain; }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
const hex2 = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const SCHEMES = {
  // Grundfarbe, Flecken [Farbe, Schwelle, Rauschseed, Zellen], Staubfarbe/-menge, Abnutzung
  ua: { base: '#4f5a36', spots: [['#5f4f36', 0.57, 3, 3], ['#26291f', 0.69, 9, 4]], dust: '#8d8366', dustA: 0.28, wear: 1 },
  ru: { base: '#4b5234', spots: [['#434a2e', 0.6, 5, 3]], dust: '#8f8466', dustA: 0.34, wear: 1 },
  flecktarn: { base: '#454f33', spots: [['#4c3f2e', 0.56, 13, 3], ['#202220', 0.68, 17, 4]], dust: '#8c8366', dustA: 0.22, wear: 0.8 },
  natoSand: { base: '#9b8b69', spots: [['#7f7053', 0.58, 21, 3], ['#ad9f7e', 0.62, 23, 4]], dust: '#bba985', dustA: 0.3, wear: 0.8 },
  sovOlive: { base: '#4d5639', spots: [['#454d33', 0.62, 27, 3]], dust: '#9a8b69', dustA: 0.42, wear: 1.3 },
  winter: { base: '#c6c9c3', spots: [['#59603f', 0.64, 31, 4], ['#9ea298', 0.55, 37, 6]], dust: '#a7a296', dustA: 0.2, wear: 1.2 },
  tan: { base: '#a08c66', spots: [['#968360', 0.6, 41, 3]], dust: '#b9a782', dustA: 0.28, wear: 0.7 },
  usGreen: { base: '#4b5137', spots: [['#3f4430', 0.6, 43, 3]], dust: '#8b8164', dustA: 0.25, wear: 0.8 },
  civil: { base: '#c9c4b5', spots: [['#b8b2a0', 0.6, 47, 3]], dust: '#a99a78', dustA: 0.4, wear: 1.6, rust: 0.5 },
  civilBlue: { base: '#4e6577', spots: [['#455a6a', 0.6, 49, 3]], dust: '#a99a78', dustA: 0.4, wear: 1.6, rust: 0.6 },
  rust: { base: '#6f6950', spots: [['#7a5a3c', 0.6, 51, 4], ['#57533e', 0.58, 53, 3]], dust: '#a08f6c', dustA: 0.45, wear: 1.8, rust: 0.8 },
  grey: { base: '#6a7077', spots: [['#60666c', 0.6, 55, 3]], dust: '#8d8774', dustA: 0.2, wear: 0.6 },
  navy: { base: '#59646c', spots: [['#4e585f', 0.6, 57, 3]], dust: '#8d8774', dustA: 0.1, wear: 0.6 },
};
const _tex = new Map();
function paintTexture(name) {
  const N = Q === 'low' || Q === 'lod' ? 256 : Q === 'medium' ? 384 : 512;
  const k = name + N; if (_tex.has(k)) return _tex.get(k);
  const S = SCHEMES[name] || SCHEMES.ru;
  const c = document.createElement('canvas'); c.width = c.height = N; const ctx = c.getContext('2d');
  const img = ctx.createImageData(N, N), d = img.data;
  const base = hex2(S.base);
  const warp = fbm(N, 4, 101 + name.length, 3);
  const layers = S.spots.map(([col, thr, seed, cells]) => ({ col: hex2(col), thr, n: fbm(N, cells, seed, 3, 0.55) }));
  const mott = fbm(N, 6, 77, 3), dust = fbm(N, 5, 91, 3), grain = vnoise(N, N / 2, 5), rustN = S.rust ? fbm(N, 8, 63, 3) : null;
  const sstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    let r = base[0], g = base[1], b = base[2];
    const wo = Math.floor((warp[i] - 0.5) * N * 0.06);
    for (const L of layers) {
      const j = ((y + wo + N) % N) * N + ((x - wo + N) % N);
      const t = sstep(L.thr - 0.012, L.thr + 0.012, L.n[j]);
      r += (L.col[0] - r) * t; g += (L.col[1] - g) * t; b += (L.col[2] - b) * t;
    }
    const m = 0.92 + mott[i] * 0.16 + (grain[i] - 0.5) * 0.05; r *= m; g *= m; b *= m;
    const dd = Math.max(0, dust[i] - 0.45) * 2 * S.dustA * 1.6; const dc = hex2(S.dust);
    r += (dc[0] - r) * dd; g += (dc[1] - g) * dd; b += (dc[2] - b) * dd;
    if (rustN) { const rr = Math.max(0, rustN[i] - 0.62) * 4 * S.rust; r += (110 - r) * rr * 0.6; g += (70 - g) * rr * 0.6; b += (40 - b) * rr * 0.6; }
    d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // Regenläufer, Ölflecken, abgeplatzter Lack
  const R = rnd(name.length * 131 + 7), K = N / 512;
  for (let i = 0; i < 40 * S.wear; i++) {
    const x = R() * N, y = R() * N, h = (30 + R() * 90) * K;
    const gr = ctx.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, `rgba(25,22,16,${0.1 + R() * 0.12})`); gr.addColorStop(1, 'rgba(25,22,16,0)');
    ctx.fillStyle = gr; ctx.fillRect(x, y, (1 + R() * 2.5) * K, h);
  }
  for (let i = 0; i < 8 * S.wear; i++) { ctx.fillStyle = `rgba(20,18,14,${0.08 + R() * 0.1})`; ctx.beginPath(); ctx.ellipse(R() * N, R() * N, (6 + R() * 18) * K, (4 + R() * 10) * K, R() * 3, 0, 6.3); ctx.fill(); }
  for (let i = 0; i < 260 * S.wear; i++) { const l = R() < 0.6; ctx.fillStyle = l ? `rgba(170,160,135,${0.2 + R() * 0.3})` : `rgba(45,40,32,${0.25 + R() * 0.3})`; ctx.fillRect(R() * N, R() * N, (1 + R() * 3) * K, (1 + R() * 2) * K); }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  tex.userData.vkNormal = detailNormal(); tex.userData.vkNormalScale = 0.55;
  _tex.set(k, tex);
  return tex;
}
// Höhenfeld → Normal-Map (Walzstahl, Dellen, Schweißnähte, Kratzer)
let _dn = null;
function detailNormal() {
  if (_dn) return _dn;
  const N = 256, h = new Float32Array(N * N);
  const f = fbm(N, 16, 211, 3), g2 = vnoise(N, 128, 7);
  for (let i = 0; i < h.length; i++) h[i] = f[i] * 0.6 + g2[i] * 0.25;
  const R = rnd(4242);
  for (let k = 0; k < 26; k++) { // Dellen
    const cx = R() * N, cy = R() * N, rr = 4 + R() * 12, dep = 0.6 + R();
    for (let y = -rr; y <= rr; y++) for (let x = -rr; x <= rr; x++) { const q = 1 - (x * x + y * y) / (rr * rr); if (q <= 0) continue; const i = ((Math.floor(cy + y) + N) % N) * N + ((Math.floor(cx + x) + N) % N); h[i] -= q * q * dep; }
  }
  for (let k = 0; k < 4; k++) { const y0 = Math.floor(R() * N); for (let x = 0; x < N; x++) for (let dy = -1; dy <= 1; dy++) h[((y0 + dy + N) % N) * N + x] += (dy === 0 ? 1.1 : 0.6) * (0.8 + 0.4 * Math.sin(x * 1.7)); }
  const c = document.createElement('canvas'); c.width = c.height = N; const ctx = c.getContext('2d'); const img = ctx.createImageData(N, N), d = img.data;
  const H = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * 2.2, dy = (H(x, y + 1) - H(x, y - 1)) * 2.2;
    const l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  _dn = new THREE.CanvasTexture(c); _dn.wrapS = _dn.wrapT = THREE.RepeatWrapping; _dn.colorSpace = THREE.NoColorSpace;
  return _dn;
}
// Kettenglieder: u quer, v längs (4 Glieder je Kachel); Albedo + Normal-Map aus derselben Höhe
let _trk = null;
function trackTextures() {
  if (_trk) return _trk;
  const W = 64, H = 128;
  const hgt = new Float32Array(W * H), col = new Float32Array(W * H);
  const R = rnd(99);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ly = y % 32, i = y * W + x;
    let hh = 0.35, cc = 0.22;
    if (ly < 3 || ly > 29) { hh = 0.05; cc = 0.06; } // Fuge zwischen den Gliedern
    else if (ly >= 10 && ly <= 20) { hh = 0.85; cc = 0.33; } // Greifsteg
    if (x < 5 || x > W - 6) { hh = ly > 6 && ly < 26 ? 0.7 : hh; cc = 0.3; } // Endverbinder
    if (x > 28 && x < 36 && ly > 4 && ly < 27) { hh = Math.max(hh, 0.6); } // Führungszahn-Bereich
    hgt[i] = hh + (R() - 0.5) * 0.06; col[i] = cc + (R() - 0.5) * 0.04;
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d'); const img = ctx.createImageData(W, H);
  const cn = document.createElement('canvas'); cn.width = W; cn.height = H; const ctn = cn.getContext('2d'); const imn = ctn.createImageData(W, H);
  const Hh = (x, y) => hgt[((y + H) % H) * W + ((x + W) % W)];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, k = i * 4, v = col[i];
    const dust = 0.5 + 0.5 * Math.sin(x * 0.3 + y * 0.11);
    img.data[k] = Math.min(255, v * 255 + 38 * dust * (1 - hgt[i])); img.data[k + 1] = Math.min(255, v * 245 + 30 * dust * (1 - hgt[i])); img.data[k + 2] = Math.min(255, v * 225 + 18 * dust * (1 - hgt[i])); img.data[k + 3] = 255;
    const dx = (Hh(x + 1, y) - Hh(x - 1, y)) * 3, dy = (Hh(x, y + 1) - Hh(x, y - 1)) * 3, l = Math.hypot(dx, dy, 1);
    imn.data[k] = (-dx / l * 0.5 + 0.5) * 255; imn.data[k + 1] = (dy / l * 0.5 + 0.5) * 255; imn.data[k + 2] = (1 / l * 0.5 + 0.5) * 255; imn.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0); ctn.putImageData(imn, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const n = new THREE.CanvasTexture(cn); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.colorSpace = THREE.NoColorSpace;
  t.userData.vkNormal = n; t.userData.vkNormalScale = 1.0;
  _trk = t; return t;
}

// ------------------------------------------------------------------ Materialien
const _pm = new Map();
let _vm = null;
function paint(scheme = 'ru') {
  initMats();
  const k = scheme + (Q === 'low' || Q === 'lod' ? 'L' : Q === 'medium' ? 'M' : '');
  // Fernform: vorhandenen Lack der Spielqualität mitbenutzen (kein zusätzliches Muster)
  let m = Q === 'lod' ? (_pm.get(scheme) || _pm.get(scheme + 'M') || _pm.get(k)) : _pm.get(k);
  if (!m) {
    const S = SCHEMES[scheme] || SCHEMES.ru;
    m = new THREE.MeshStandardMaterial({ map: paintTexture(scheme), roughness: S.rust ? 0.72 : 0.8, metalness: S.rust ? 0.2 : 0.12 });
    m.userData.vkPaint = scheme;
    _pm.set(k, m);
  }
  return m;
}
// Fraktion/Seite → Tarnschema
function schemeFor(side, faction, o = {}) {
  if (faction === 'BW') return o.green ? 'flecktarn' : 'natoSand';
  if (faction === 'SA') return 'sovOlive';
  if (faction === 'TAL' || faction === 'MUJ') return o.civil ? 'civil' : 'rust';
  if (faction === 'US') return 'tan';
  return side === 'UA' ? 'ua' : side === 'RU' ? 'ru' : 'grey';
}
function mats() {
  if (_vm) return _vm;
  initMats();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  _vm = {
    rubber: std({ color: 0x1e1d1b, roughness: 0.93, metalness: 0 }),
    tire: std({ color: 0x242320, roughness: 0.95, metalness: 0 }),
    mud: std({ color: 0x4d4334, roughness: 1, metalness: 0 }),
    steel: std({ color: 0x3a3b3a, roughness: 0.55, metalness: 0.7 }),
    wornSteel: std({ color: 0x5b5a55, roughness: 0.45, metalness: 0.75 }),
    gun: std({ color: 0x2a2c2a, roughness: 0.5, metalness: 0.6 }),
    black: std({ color: 0x141414, roughness: 0.7, metalness: 0.2 }),
    glass: std({ color: 0x1a2630, roughness: 0.06, metalness: 0.55 }),
    glassG: std({ color: 0x24341f, roughness: 0.08, metalness: 0.5 }),
    lens: std({ color: 0xfff3d0, emissive: 0x5a4a20, roughness: 0.15, metalness: 0.2 }),
    redLens: std({ color: 0x8a1010, emissive: 0x300404, roughness: 0.2 }),
    amber: std({ color: 0xd08020, emissive: 0x402000, roughness: 0.3 }),
    canvasG: std({ color: 0x5a5e44, roughness: 1 }), canvasS: std({ color: 0x8c8465, roughness: 1 }), canvasW: std({ color: 0xb9b6a6, roughness: 1 }),
    wood: std({ color: 0x6f5436, roughness: 0.9 }),
    can: std({ color: 0x45502f, roughness: 0.6, metalness: 0.3 }),
    era: std({ color: 0x3e4530, roughness: 0.75, metalness: 0.35 }),
    eraSand: std({ color: 0x9a8b69, roughness: 0.75, metalness: 0.3 }),
    cage: std({ color: 0x2c2e2c, roughness: 0.6, metalness: 0.6 }),
    white: std({ color: 0xd2d2ca, roughness: 0.5, metalness: 0.2 }),
    missile: std({ color: 0xcfd1cb, roughness: 0.45, metalness: 0.3 }),
    radar: std({ color: 0x7d8379, roughness: 0.6, metalness: 0.3 }),
  };
  return _vm;
}
let _trackMat = null;
function trackMat() { if (!_trackMat) _trackMat = new THREE.MeshStandardMaterial({ map: trackTextures(), roughness: 0.72, metalness: 0.55 }); return _trackMat; }
// Winter-Umfärbung (UA): Lack → Winterlack (Cache-Schlüssel in buildModel enthält die Saison)
function winterize(root) { root.traverse((o) => { const s = o.material && o.material.userData && o.material.userData.vkPaint; if (s && s !== 'winter' && (s === 'ua' || s === 'flecktarn')) o.material = paint('winter'); }); }

// ------------------------------------------------------------------ Platzieren
function put(p, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = shadow; m.receiveShadow = true;
  p.add(m); return m;
}
const grp = (p, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); p.add(g); return g; };
// Gefaste Box an Position (Mittelpunkt)
const pbox = (p, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, c = 0.03) => put(p, gBox(w, h, d, Math.min(c, w * 0.3, h * 0.3, d * 0.3)), mat, x, y, z, rx, ry, rz);
// Zylinder (offene Enden optional), Achse wie CylinderGeometry (y), Segmente nach Qualität
function gCyl(rt, rb, h, s = 10, open = false) { const ss = Math.max(4, Math.round(s * sg(1, 0.8, 0.65, 0.5))); return cached(`cy${kf([rt, rb, h, ss, open])}`, () => boxUV(new THREE.CylinderGeometry(rt, rb, h, ss, 1, open))); }
const pcyl = (p, rt, rb, h, mat, x, y, z, rx = 0, ry = 0, rz = 0, s = 10) => put(p, gCyl(rt, rb, h, s), mat, x, y, z, rx, ry, rz);
// Rohr entlang +z ab z (Länge len)
const tube = (p, r, len, mat, x, y, z, s = 8, r2 = r) => pcyl(p, r2, r, len, mat, x, y, z + len / 2, Math.PI / 2, 0, 0, s);
const mirrorX = (m) => { m.scale.x *= -1; return m; };

// ------------------------------------------------------------------ Baugruppen: Laufwerk (Ketten)
// tracks(g, o): beide Seiten. o: L (Länge Laufwerk), x (Kettenmitte), w (Kettenbreite), n (Laufrollen), r (Rollenradius),
//   drive: 'rear'|'front' (Treibrad), rs/ri (Treib-/Leitradradius), ys/yi (Höhe Naben), rollers (Stützrollen je Seite),
//   wheelMat (Laufrollenscheibe: Lack oder Stahl), spoked (Speichenrollen: T-72/BMP), z0 (Versatz), t (Kettendicke)
// Rückgabe: { top: Oberkante Kette, wheelTop, zf, zr, x, w }
function tracks(g, o) {
  const V = mats();
  const { L, x, w = 0.62, n = 6, r = 0.33, drive = 'rear', t = 0.07, rollers = 0, z0 = 0, spoked = false } = o;
  const rs = o.rs ?? r * 0.85, ri = o.ri ?? r * 0.85;
  const yW = r + t;                                   // Laufrollennabe
  const ys = o.ys ?? yW + r * 0.55, yi = o.yi ?? yW + r * 0.45;
  const zFront = z0 + L / 2 - ri - 0.02, zRear = z0 - L / 2 + rs + 0.02;
  const zS = drive === 'rear' ? zRear : zFront, zI = drive === 'rear' ? zFront : zRear;
  const ySp = drive === 'rear' ? ys : yi, yId = drive === 'rear' ? yi : ys;
  const rSp = drive === 'rear' ? rs : ri, rId = drive === 'rear' ? ri : rs;
  const span = o.span ?? (L - rs - ri - 0.3 - r * 0.6);
  const zc = o.zc ?? z0 + (drive === 'rear' ? 0.1 : -0.1) * 0;
  const wz = []; for (let i = 0; i < n; i++) wz.push(zc - span / 2 + (n > 1 ? i * span / (n - 1) : span / 2));
  const top = Math.max(ySp + rSp, yId + rId) + t;
  const rr = o.rr ?? r * 0.32;
  const circles = [[zS, ySp, rSp + t], [zI, yId, rId + t], ...wz.map((z) => [z, yW, r + t])];
  const rz = []; if (rollers && Q !== 'lod' && Q !== 'low') for (let i = 0; i < rollers; i++) rz.push(zc - span / 2 + span * (i + 0.5) / rollers);
  if (rz.length) for (const z of rz) circles.push([z, top - t - rr, rr + t]);
  const belt = gTrack(circles, w, t);
  const tm = trackMat(), wm = o.wheelMat || V.steel;
  const ws = o.hidden ? sg(8, 7, 6, 6) : sg(8, 8, 7, 6); // V4-FIX: hoch 9 → 8 Segmente
  // Laufrolle: Gummibandage + Scheibe + Nabe (nur Außenseite sichtbar)
  const tireG = gRev([[r, -w * 0.42], [r, w * 0.42], [r * 0.86, w * 0.42]], { segs: ws });
  const discG = gRev(o.hidden ? [[r * 0.86, w * 0.4], [r * 0.3, w * 0.5], [0, w * 0.52]] : spoked ? [[r * 0.86, w * 0.4], [r * 0.32, w * 0.42], [0, w * 0.52]] : [[r * 0.86, w * 0.4], [r * 0.38, w * 0.48], [0, w * 0.55]], { segs: ws, knob: spoked && !o.hidden ? { band: 0, amt: 0.22, every: 2 } : null });
  // Handy: Laufrolle als ein Drehkörper (Bandage + Scheibe), weniger Segmente
  const lowWheel = Q === 'low' ? gRev([[r, -w * 0.42], [r, w * 0.42], [0, w * 0.5]], { segs: 7 }) : null;
  const sprG = gRev([[rSp, -w * 0.25], [rSp, w * 0.3], [rSp * 0.4, w * 0.4], [0, w * 0.5]], { segs: sg(12, 10, 8, 6), knob: { band: 0, amt: 0.16, every: 2 }, flat: true });
  const idlG = gRev([[rId, -w * 0.3], [rId, w * 0.36], [rId * 0.45, w * 0.44], [0, w * 0.5]], { segs: ws });
  const rolG = rz.length ? gRev([[rr, -w * 0.25], [rr, w * 0.25], [0, w * 0.32]], { segs: sg(6, 5, 5, 4) }) : null;
  for (const s of [-1, 1]) {
    const X = s * x;
    put(g, belt, tm, X, 0, 0);
    const side = (geo, mat, z, y) => { const m = put(g, geo, mat, X, y, z); if (s < 0) mirrorX(m); return m; };
    if (Q === 'lod') continue;
    for (const z of wz) { if (Q !== 'low') side(tireG, V.rubber, z, yW); side(Q === 'low' ? lowWheel : discG, wm, z, yW); }
    side(sprG, V.steel, zS, ySp); side(idlG, wm, zI, yId);
    if (rolG) for (const z of rz) side(rolG, V.steel, z, top - t - rr);
  }
  return { top, wheelTop: yW + r, zf: z0 + L / 2, zr: z0 - L / 2, x, w, yW, wz, zS, zI };
}
// Seitenschürzen. kind: 'panels' (Leopard/Abrams: dicke Frontsegmente + dünne Bleche), 'plate' (durchgehend),
//   'rubber' (Gummilappen T-72/T-90), 'era' (Reaktivblöcke vorne), 'none'. Höhe y0..y1, von zr bis zf, x außen
function skirts(g, o) {
  const V = mats();
  const { kind = 'plate', x, y0, y1, zf, zr, mat, heavy = 2, th = 0.06 } = o;
  if (kind === 'none') return;
  const h = y1 - y0, ym = (y0 + y1) / 2;
  for (const s of [-1, 1]) {
    const X = s * (x + th / 2);
    if (kind === 'plate' || Q === 'lod') { pbox(g, th, h, zf - zr, mat, X, ym, (zf + zr) / 2, 0, 0, 0, 0.02); continue; }
    if (kind === 'panels') {
      const n = Math.max(4, Math.round((zf - zr) / 1.05)), seg = (zf - zr) / n;
      for (let i = 0; i < n; i++) {
        const front = i >= n - heavy, z = zr + seg * (i + 0.5);
        const t = front ? th * 2.6 : th;
        pbox(g, t, front ? h + 0.04 : h, seg - 0.03, mat, s * (x + t / 2), ym - (front ? 0.02 : 0), z, 0, 0, 0, front ? 0.04 : 0.015);
      }
      if (det(2)) pbox(g, th * 0.8, 0.12, zf - zr, V.rubber, s * (x + th / 2), y0 - 0.05, (zf + zr) / 2, 0, 0, 0, 0.01);
    } else if (kind === 'rubber') {
      const n = Math.round((zf - zr) / (Q === 'high' ? 0.75 : 1.2));
      for (let i = 0; i < n; i++) pbox(g, 0.035, h, (zf - zr) / n - 0.02, V.rubber, s * (x + 0.02), ym - (i % 2) * 0.02, zr + (zf - zr) * (i + 0.5) / n, 0, 0, s * 0.04, 0.01);
    } else if (kind === 'era') {
      const n = Math.round((zf - zr) / 0.6);
      for (let i = 0; i < n; i++) pbox(g, 0.12, h, (zf - zr) / n - 0.03, o.eraMat || V.era, s * (x + 0.06), ym, zr + (zf - zr) * (i + 0.5) / n, 0, 0, 0, 0.02);
    }
  }
}

// ------------------------------------------------------------------ Baugruppen: Räder (Radfahrzeuge)
// wheel(g, x, y, z, r, w, o): Reifen mit Stollenprofil + Felge (Seite nach sign(x)); o.style: 'mil' (Geländereifen, CTIS-Nabe),
// 'truck', 'car' (Pkw/Pickup), o.rim: Felgenmaterial
function wheel(g, x, y, z, r, w, o = {}) {
  const V = mats();
  const style = o.style || 'mil';
  // V4-END: o.both = beidseitig sichtbares Rad (Motorrad, Anhängerrad mittig): Reifenflanke und Felge auf beiden Seiten
  if (Q === 'lod') { const m = put(g, gRev([...(o.both ? [[r * 0.4, -w / 2]] : []), [r * 0.93, -w / 2], [r, 0], [r * 0.93, w / 2], [r * 0.4, w / 2]], { segs: 6, flat: true }), V.tire, x, y, z); if (x < 0) mirrorX(m); return m; }
  const segs = sg(16, 12, 10, 8);
  const lug = style === 'car' ? 0.03 : 0.07;
  const rim = style === 'car' ? 0.62 : 0.56;
  const tireG = gRev([...(o.both ? [[r * rim, -w * 0.46]] : []), [r * 0.93, -w / 2], [r, -w * 0.36], [r, w * 0.36], [r * 0.93, w / 2], [r * rim, w * 0.46]], { segs, knob: Q === 'lod' ? null : { band: o.both ? 2 : 1, amt: lug, every: 2 }, flat: Q !== 'high' });
  const rimG = gRev(style === 'car'
    ? [[r * rim, w * 0.44], [r * rim * 0.85, w * 0.36], [r * 0.2, w * 0.4], [0, w * 0.42]]
    : [[r * rim, w * 0.44], [r * rim * 0.9, w * 0.3], [r * 0.3, w * 0.32], [r * 0.22, w * 0.5], [0, w * 0.52]], { segs: sg(12, 10, 8, 6) });
  const s = Math.sign(x) || 1;
  const t = put(g, tireG, V.tire, x, y, z); const f = put(g, rimG, o.rim || V.steel, x, y, z);
  if (s < 0) { mirrorX(t); mirrorX(f); }
  if (o.both) mirrorX(put(g, rimG, o.rim || V.steel, x, y, z));
  return t;
}
// Achsreihe: axles = [z…], Spurweite 2*x
function wheels(g, o) { for (const z of o.axles) for (const s of [-1, 1]) wheel(g, s * o.x, o.r, z, o.r, o.w, o); }
// Kotflügel über einem Rad (Bogen), Seite s
function fender(g, s, x, z, r, w, mat, y = r) { if (!det(1)) return; const m = put(g, gArc(r + 0.08, w + 0.08, 0.2, Math.PI - 0.25), mat, s * x, y, z, 0, 0, 0); m.rotation.y = 0; if (s < 0) mirrorX(m); m.rotation.x = 0; return m; }

// ------------------------------------------------------------------ Baugruppen: Waffe
// gun(parent, o) → { barrel, muzzle }. o: x,y,z (Schildzapfen), len, r (Mündungsradius), r0 (Rohrwurzel), segs,
//   sleeves: [[a0, a1, dr]] (Wärmeschutzhüllen), evac: [a, len, dr] (Rauchabsauger), brake: 'none'|'baffle'|'slot'|'pepper'|'mrs',
//   mantlet: { w, h, d, mat, round } (bewegt sich mit), mat
function gun(parent, o) {
  const V = mats();
  const { x = 0, y = 0, z = 0, len = 5, r = 0.08, r0 = r * 1.4, mat = V.gun } = o;
  const barrel = grp(parent, x, y, z);
  const prof = [[r0 * 1.06, 0], [r0, 0.15]];
  const feats = [];
  for (const sl of o.sleeves || []) feats.push({ a0: sl[0], a1: sl[1], dr: sl[2] });
  if (o.evac) feats.push({ a0: o.evac[0], a1: o.evac[0] + o.evac[1], dr: o.evac[2], bulge: true });
  feats.sort((a, b) => a.a0 - b.a0);
  const rAt = (a) => r0 + (r - r0) * Math.min(1, a / len);
  for (const f of feats) {
    const ra = rAt(f.a0), rb = rAt(f.a1);
    if (f.bulge) { prof.push([ra, f.a0], [ra + f.dr * 0.8, f.a0 + 0.06], [rb + f.dr, (f.a0 + f.a1) / 2], [rb + f.dr * 0.8, f.a1 - 0.06], [rb, f.a1]); }
    else prof.push([ra, f.a0], [ra + f.dr, f.a0 + 0.02], [rb + f.dr, f.a1 - 0.02], [rb, f.a1]);
  }
  prof.push([r, len], [r * 0.55, len]);
  if (Q === 'lod') prof.splice(0, prof.length, [r0, 0], [r, len], [r * 0.5, len]);
  const segs = o.segs || (r < 0.08 ? sg(8, 8, 6, 5) : sg(10, 8, 7, 5));
  put(barrel, gRev(prof.filter((p, i, a) => i === 0 || p[1] >= a[i - 1][1] - 1e-6 || i === a.length - 1), { axis: 'z', segs }), mat, 0, 0, 0);
  if (o.mantlet && Q !== 'lod') {
    const mt = o.mantlet;
    if (mt.round) put(barrel, gRev([[mt.w / 2, -mt.d], [mt.w / 2, 0], [mt.w * 0.32, mt.d * 0.4], [r0 * 1.2, mt.d * 0.5]], { axis: 'z', segs: sg(14, 12, 10, 8) }), mt.mat || V.steel, 0, 0, mt.z || 0);
    else pbox(barrel, mt.w, mt.h, mt.d, mt.mat || V.steel, 0, mt.y || 0, (mt.z || 0) - mt.d / 2 + 0.05, 0, 0, 0, 0.05);
  }
  const b = o.brake || 'none';
  if (b !== 'none' && Q !== 'lod') {
    if (b === 'baffle') { // Doppelkammer-Mündungsbremse (Haubitzen)
      pbox(barrel, r * 3.4, r * 2.6, r * 4.2, mat, 0, 0, len - r * 2.0, 0, 0, 0, r * 0.4);
      if (det(2)) for (const sx of [-1, 1]) pbox(barrel, 0.02, r * 1.6, r * 1.1, V.black, sx * r * 1.71, 0, len - r * 2.8);
    } else if (b === 'slot') { pbox(barrel, r * 2.6, r * 2.6, r * 3, mat, 0, 0, len - r * 1.4, 0, 0, 0, r * 0.3); }
    else if (b === 'pepper') put(barrel, gRev([[r * 1.5, len - r * 4], [r * 1.5, len], [r * 0.7, len]], { axis: 'z', segs: sg(10, 8, 6, 6), knob: { band: 0, amt: 0.15, every: 2 } }), mat, 0, 0, 0);
    else if (b === 'mrs') pbox(barrel, r * 1.2, r * 1.0, r * 2.5, V.steel, 0, r * 1.2, len - r * 1.6, 0, 0, 0, 0.01);
  }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, len + 0.05); barrel.add(muzzle);
  return { barrel, muzzle };
}

// ------------------------------------------------------------------ Baugruppen: Kabine (Lkw, Pickup, MRAP)
// cab(g, o): o: W, H, L (Kabinenlänge), z (Vorderkante), y (Unterkante), mat, slope (Frontscheibe, m zurück am Dach),
//   win: { side: n (Seitenfenster je Seite), rear: bool }, mirrors, roofHatch, nose: { L, H, slope } (Motorhaube), visor
// Rückgabe: { zb: Hinterkante, top }
function cab(g, o) {
  const V = mats();
  const { W, H, L, z, y, mat, slope = 0.25, ct = 0.1, glass = V.glass } = o;
  const zb = z - L, yt = y + H;
  const beltY = y + H * (o.belt ?? 0.5); // Brüstungslinie (Unterkante Scheiben)
  const shell = [{ z: zb, p: SEC.box(W, y, yt, ct, 0.03) }, { z: z - slope, p: SEC.box(W, y, yt, ct, 0.03) }, { z: z - 0.01, p: SEC.box(W - 0.04, y, beltY + 0.02, ct * 0.6, 0.03) }, { z, p: SEC.box(W - 0.08, y, beltY, ct * 0.5, 0.03) }];
  put(g, gShell(shell, { endCh: 0.02 }), mat, 0, 0, 0);
  if (Q === 'lod') return { zb, top: yt };
  // Frontscheibe (geneigt, zweigeteilt), mit Rahmenabstand
  const wsH = Math.hypot(slope, yt - beltY) - 0.16, ang = Math.atan2(slope, yt - beltY);
  const wsW = (W - 0.36) / (o.split === false ? 1 : 2);
  const wy = (beltY + yt) / 2 + 0.01, wz = z - slope / 2 + 0.02;
  for (const k of o.split === false ? [0] : [-1, 1]) put(g, cached('pl' + kf([wsW, wsH]), () => boxUV(new THREE.PlaneGeometry(wsW, wsH))), glass, k * (wsW / 2 + 0.03), wy, wz, -ang, 0, 0, false);
  // Seitenfenster
  const nw = o.win?.side ?? 1;
  const ww = (L - slope - 0.35) / nw - 0.12, wh = (yt - beltY) - 0.2;
  for (const s of [-1, 1]) for (let i = 0; i < nw; i++) {
    const zz = z - slope - 0.2 - ww / 2 - i * (ww + 0.12);
    put(g, cached('pl' + kf([ww, wh]), () => boxUV(new THREE.PlaneGeometry(ww, wh))), glass, s * (W / 2 + 0.005), beltY + 0.06 + wh / 2, zz, 0, s * Math.PI / 2, 0, false);
  }
  if (o.win?.rear && det(2)) put(g, cached('pl' + kf([W * 0.5, wh * 0.7]), () => boxUV(new THREE.PlaneGeometry(W * 0.5, wh * 0.7))), glass, 0, beltY + 0.06 + wh * 0.4, zb - 0.005, 0, Math.PI, 0, false);
  // Türfugen
  if (det(3)) for (const s of [-1, 1]) for (const zz of [z - slope - 0.1, zb + 0.12]) pbox(g, 0.012, H * 0.85, 0.025, V.black, s * (W / 2 + 0.004), y + H * 0.45, zz, 0, 0, 0, 0.004);
  // Spiegel an Auslegern
  if (o.mirrors !== false && det(1)) for (const s of [-1, 1]) {
    tube(g, 0.018, 0.32, V.steel, s * (W / 2 + 0.02), beltY + 0.12, z - slope - 0.05, 4);
    pcyl(g, 0.016, 0.016, 0.28, V.steel, s * (W / 2 + 0.18), beltY + 0.12, z - slope + 0.12, 0, 0, Math.PI / 2, 4);
    pbox(g, 0.06, 0.34, 0.2, V.black, s * (W / 2 + 0.32), beltY + 0.22, z - slope + 0.12, 0, s * 0.3, 0, 0.02);
  }
  if (o.visor && det(2)) pbox(g, W - 0.3, 0.05, 0.3, mat, 0, yt - 0.03, z - slope + 0.12, -0.2, 0, 0, 0.01);
  if (o.roofHatch && det(2)) hatch(g, 0.3, yt, zb + L * 0.45, 0.32, mat);
  return { zb, top: yt, beltY };
}
// Motorhaube/Bug vor der Kabine (Querschnitts-Körper), Kühlergrill, Stoßstange, Scheinwerfer
function nose(g, o) {
  const V = mats();
  const { W, z, L, y, H, mat, slope = 0.15, grille = true, lights = 0.75 } = o;
  const zf = z + L;
  put(g, gShell([{ z, p: SEC.box(W, y, y + H, 0.1, 0.03) }, { z: zf - 0.06, p: SEC.box(W, y, y + H - slope, 0.09, 0.03) }, { z: zf, p: SEC.box(W - 0.08, y + 0.02, y + H - slope - 0.05, 0.06, 0.02) }]), mat, 0, 0, 0);
  if (Q === 'lod') return zf;
  if (grille && det(1)) {
    const gw = Math.min(W * 0.7, 1.4), gh = (H - slope) * 0.62;
    put(g, cached('pl' + kf([gw, gh]), () => boxUV(new THREE.PlaneGeometry(gw, gh))), V.black, 0, y + (H - slope) * 0.48, zf + 0.004, 0, 0, 0, false);
    if (det(2)) for (let i = 0; i < 5; i++) pbox(g, gw, 0.03, 0.03, V.steel, 0, y + (H - slope) * 0.48 - gh / 2 + gh * (i + 0.5) / 5, zf + 0.02, 0, 0, 0, 0.005);
  }
  for (const s of [-1, 1]) light(g, s * W * lights / 2, y + (H - slope) * 0.55, zf + 0.02, 0.09);
  pbox(g, W + 0.1, 0.2, 0.16, V.steel, 0, y - 0.02, zf + 0.06, 0, 0, 0, 0.03); // Stoßstange
  return zf;
}

// ------------------------------------------------------------------ Details
function hatch(p, x, y, z, r = 0.32, mat, open = false) {
  if (!det(1)) return null;
  const V = mats();
  const m = put(p, gRev([[r, -0.04], [r, 0.03], [r * 0.85, 0.06], [r * 0.4, 0.07], [0, 0.07]], { axis: 'y', segs: sg(12, 10, 8, 6) }), mat || V.steel, x, y, z);
  if (det(3)) pbox(p, r * 0.9, 0.03, 0.05, V.steel, x, y + 0.09, z + r * 0.3, 0, 0, 0, 0.01);
  return m;
}
// Kommandantenkuppel mit Winkelspiegeln
function cupola(p, x, y, z, r = 0.4, mat, n = 6) {
  const V = mats();
  put(p, gRev([[r * 1.05, -0.05], [r, 0.18], [r * 0.85, 0.2], [0, 0.2]], { axis: 'y', segs: sg(14, 12, 10, 6) }), mat, x, y, z);
  if (det(2)) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pbox(p, 0.12, 0.08, 0.06, V.glass, x + Math.sin(a) * r * 0.98, y + 0.11, z + Math.cos(a) * r * 0.98, 0, a, 0, 0.01); }
  hatch(p, x, y + 0.2, z, r * 0.78, mat);
}
// Winkelspiegel / Visierkopf (Glasfront nach +z, gedreht um ry)
function periscope(p, x, y, z, ry = 0, s = 1) {
  if (!det(2)) return;
  const V = mats();
  const g = grp(p, x, y, z); g.rotation.y = ry;
  pbox(g, 0.22 * s, 0.14 * s, 0.16 * s, V.steel, 0, 0.07 * s, 0, 0, 0, 0, 0.02);
  put(g, cached('pl' + kf([0.16 * s, 0.07 * s]), () => boxUV(new THREE.PlaneGeometry(0.16 * s, 0.07 * s))), V.glass, 0, 0.08 * s, 0.081 * s, 0, 0, 0, false);
}
// Visierkasten (Richtschütze/Kommandant): Kasten mit Glasfront
function sight(p, x, y, z, w = 0.45, h = 0.38, d = 0.5, mat, ry = 0) {
  const V = mats();
  const g = grp(p, x, y, z); g.rotation.y = ry;
  pbox(g, w, h, d, mat || V.steel, 0, h / 2, 0, 0, 0, 0, 0.04);
  if (det(1)) put(g, cached('pl' + kf([w * 0.7, h * 0.45]), () => boxUV(new THREE.PlaneGeometry(w * 0.7, h * 0.45))), V.glass, 0, h * 0.55, d / 2 + 0.006, 0, 0, 0, false);
  return g;
}
// Nebelwurfbecher: n Rohre in Reihe (nach +z, Neigung tilt), auf Konsole
function smoke(p, x, y, z, n = 4, ry = 0, tilt = 0.6, r = 0.055) {
  if (!det(2)) return;
  const V = mats();
  const g = grp(p, x, y, z); g.rotation.y = ry;
  pbox(g, n * r * 2.3, 0.08, 0.22, V.steel, 0, 0, 0, 0, 0, 0, 0.015);
  for (let i = 0; i < n; i++) pcyl(g, r, r, 0.34, V.gun, (i - (n - 1) / 2) * r * 2.25, 0.1 + 0.05, 0.08, Math.PI / 2 - tilt, 0, 0, 5);
}
// Kanister (Benzin/Wasser) – stehend, Front nach +z
function jerrycan(p, x, y, z, ry = 0, mat) { if (!det(2)) return; const V = mats(); pbox(p, 0.17, 0.46, 0.34, mat || V.can, x, y + 0.23, z, 0, ry, 0, 0.03); if (det(3)) pbox(p, 0.08, 0.05, 0.16, mat || V.can, x, y + 0.48, z - 0.05, 0, ry, 0, 0.01); }
// Schanzwerkzeug auf dem Deck: Spaten, Brechstange, Axt (liegend entlang z)
function tools(p, x, y, z, ry = 0) {
  if (!det(3)) return;
  const V = mats();
  const g = grp(p, x, y, z); g.rotation.y = ry;
  pbox(g, 0.05, 0.04, 1.1, V.wood, 0, 0.02, 0, 0, 0, 0, 0.01); pbox(g, 0.2, 0.02, 0.26, V.steel, 0, 0.02, 0.66, 0, 0, 0, 0.005);
  pcyl(g, 0.02, 0.02, 1.3, V.steel, 0.16, 0.02, 0, Math.PI / 2, 0, 0, 4);
  pbox(g, 0.05, 0.04, 0.8, V.wood, -0.16, 0.02, 0, 0, 0, 0, 0.01); pbox(g, 0.12, 0.03, 0.08, V.steel, -0.18, 0.02, 0.4, 0, 0, 0, 0.005);
}
// Antenne: Fuß + sich verjüngende Rute
function ant(p, x, y, z, len = 2.4, tilt = 0) {
  if (Q === 'lod') return;
  const V = mats();
  pcyl(p, 0.05, 0.06, 0.12, V.steel, x, y + 0.06, z, 0, 0, 0, 6);
  pcyl(p, 0.008, 0.02, len, V.black, x + Math.sin(tilt) * len / 2, y + 0.1 + Math.cos(tilt) * len / 2, z, 0, 0, -tilt, 3);
}
// Scheinwerfer (Gehäuse + Glas, nach +z)
function light(p, x, y, z, r = 0.1, lens) { if (!det(1)) return; const V = mats(); pcyl(p, r * 1.1, r, r * 0.9, V.steel, x, y, z - r * 0.4, Math.PI / 2, 0, 0, 8); pcyl(p, r * 0.85, r * 0.85, 0.02, lens || V.lens, x, y, z + 0.01, Math.PI / 2, 0, 0, 8); }
function tailLights(p, W, y, z) { if (!det(2)) return; const V = mats(); for (const s of [-1, 1]) { pbox(p, 0.16, 0.1, 0.04, V.redLens, s * (W / 2 - 0.15), y, z, 0, 0, 0, 0.01); pbox(p, 0.1, 0.1, 0.04, V.amber, s * (W / 2 - 0.32), y, z, 0, 0, 0, 0.01); } }
// Lüftungs-/Motorgitter: dunkle Fläche mit Lamellen (liegend, Oberseite y)
function grille(p, x, y, z, w, d, n = 6, ry = 0) {
  const V = mats();
  const g = grp(p, x, y, z); g.rotation.y = ry;
  pbox(g, w, 0.04, d, V.black, 0, 0.0, 0, 0, 0, 0, 0.01);
  if (det(2)) for (let i = 0; i < n; i++) pbox(g, w * 0.96, 0.04, 0.035, V.steel, 0, 0.03, -d / 2 + d * (i + 0.5) / n, 0.5, 0, 0, 0.005);
}
// MG auf Lafette (Schildzapfen bei 0), nach +z
function mg(p, x, y, z, len = 1.1, heavy = false, shield = false, mat) {
  const V = mats();
  const g = grp(p, x, y, z);
  pbox(g, heavy ? 0.16 : 0.1, heavy ? 0.18 : 0.12, heavy ? 0.7 : 0.5, V.gun, 0, 0.05, 0.05, 0, 0, 0, 0.02);
  tube(g, heavy ? 0.03 : 0.018, len * 0.75, V.gun, 0, 0.07, 0.3, 6);
  if (heavy && det(2)) tube(g, 0.045, 0.2, V.gun, 0, 0.07, 0.3 + len * 0.75 - 0.15, 6);
  if (det(2)) pbox(g, 0.12, 0.12, 0.2, mat || V.can, heavy ? 0.16 : 0.12, -0.02, 0.0, 0, 0, 0, 0.01); // Munitionskasten
  if (shield) pbox(g, 0.8, 0.5, 0.04, mat || V.steel, 0, 0.12, 0.38, 0, 0, 0, 0.01);
  return g;
}
// Abschleppöse/Anhängerkupplung am Heck (z = Heckfläche, nach −z)
function towHook(p, y, z, W = 1.6) {
  if (!det(1)) return;
  const V = mats();
  pbox(p, 0.22, 0.18, 0.2, V.steel, 0, y, z - 0.08, 0, 0, 0, 0.02);
  put(p, gRev([[0.09, -0.025], [0.09, 0.025], [0.05, 0.025], [0.05, -0.025]], { axis: 'y', segs: 8 }), V.steel, 0, y - 0.02, z - 0.22);
  if (det(2)) for (const s of [-1, 1]) put(p, gRev([[0.08, -0.02], [0.08, 0.02], [0.045, 0.02], [0.045, -0.02]], { axis: 'x', segs: 8 }), V.steel, s * W / 2, y + 0.05, z - 0.06);
}
// Ersatzrad (liegend/stehend)
function spare(p, x, y, z, r = 0.5, w = 0.35, ry = 0) { if (!det(1)) return; const g = grp(p, x, y, z); g.rotation.y = ry; wheel(g, 0.001, 0, 0, r, w, { style: 'mil' }); }
// Tarnnetz-/Planenrolle quer
function roll(p, x, y, z, len, r = 0.18, mat) { if (!det(1)) return; const V = mats(); pcyl(p, r, r, len, mat || V.canvasG, x, y, z, 0, 0, Math.PI / 2, 8); if (det(3)) for (const k of [-0.3, 0.3]) pcyl(p, r + 0.01, r + 0.01, 0.04, V.black, x + k * len, y, z, 0, 0, Math.PI / 2, 8); }
// Staukasten
function stow(p, x, y, z, w, h, d, mat, ry = 0) { if (!det(1)) return; pbox(p, w, h, d, mat, x, y + h / 2, z, 0, ry, 0, 0.03); }
// Reaktivpanzerung: Reihe von Kacheln auf einer Fläche (Mittelpunkt, Normale entlang lokaler +z der Gruppe)
function eraRow(p, x, y, z, n, w, h, d, rx = 0, ry = 0, mat) { if (!det(1)) return null; const V = mats(); const g = grp(p, x, y, z); g.rotation.set(rx, ry, 0); for (let i = 0; i < n; i++) pbox(g, w * 0.92, h, d, mat || V.era, (i - (n - 1) / 2) * w, 0, 0, 0, 0, 0, 0.02); return g; }
// Rotor eines Hubschraubers (dreht als Ganzes): Blattscheibe (unscharf, noWreck) + Blätter + Kopf
function rotor(p, x, y, z, R, blades = 4, o = {}) {
  initMats(); const V = mats();
  const g = grp(p, x, y, z);
  if (o.disc !== false) { const disc = put(g, cached('rd' + kf([R]), () => new THREE.CylinderGeometry(R, R, 0.03, 32, 1, true)), M.rotor, 0, 0, 0, 0, 0, 0, false); disc.userData.noWreck = true; }
  if (Q !== 'lod') {
    put(g, gRev([[0.3, -0.15], [0.3, 0.1], [0.12, 0.2], [0, 0.22]], { axis: 'y', segs: 8 }), V.steel, 0, 0, 0);
    for (let i = 0; i < blades; i++) { const a = i / blades * Math.PI * 2; const b = pbox(g, o.chord || 0.45, 0.04, R * 0.96, V.black, Math.sin(a) * R * 0.5, 0.02, Math.cos(a) * R * 0.5, 0, a, 0, 0.01); b.castShadow = false; }
  }
  return g;
}
// Luftfahrzeug-Wurzel ohne Kontaktschatten (models.js hängt Blobs nur an, wenn type nicht als Luftfahrzeug markiert)
function airGroup() { const g = new THREE.Group(); const orig = g.add.bind(g); g.add = function (...objs) { for (const o of objs) { if (o.material && o.material.map && o.material.transparent && o.geometry && o.geometry.type === 'PlaneGeometry') continue; orig(o); } return g; }; return g; }
// IFF wie bisher (UA gelb/blau)
const iff = (...a) => MODEL_KIT.iff(...a);
// Ergebnis markieren (Fernform/LOD: models.js setzt root.userData.lod = () => buildModel(…, 'lod'))
function finish(r, o = {}) { r.root.userData.vehicleKit = true; if (o.height) r.height = o.height; return r; }

export const VK = {
  // Steuerung
  setQuality: vkSetQuality, get q() { return Q; }, det, sg, rnd,
  // Materialien & Texturen
  paint, schemeFor, mats, trackMat, paintTexture, detailNormal, winterize, SCHEMES,
  // Geometrie
  SEC, chamferPoly, insetPoly, gShell, gBox, gPrism, gRev, gDome, gTrack, gArc, gCyl, boxUV, cached,
  // Platzieren
  put, grp, pbox, pcyl, tube, mirrorX,
  // Baugruppen
  tracks, skirts, wheel, wheels, fender, gun, cab, nose,
  // Details
  hatch, cupola, periscope, sight, smoke, jerrycan, tools, ant, light, tailLights, grille, mg, towHook, spare, roll, stow, eraRow, rotor, airGroup, iff, finish,
};
export default VK;

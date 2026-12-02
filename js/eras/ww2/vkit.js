// WK2-Fahrzeugbaukasten (V4-VEH-B): realistische Formen statt Quader.
// - Lackierungen der Zeit als prozedurale Texturen mit Gebrauchsspuren (Olive Drab, SCC 15, 4BO-Grün, Dunkelgelb mit
//   Olivgrün/Rotbraun, Wintertarnung, Wüstenanstrich, Zimmerit angedeutet). Schmutz/Schlamm über Farbfaktor desselben
//   Materials (gleiche Textur → keine zusätzlichen Draw Calls im Sammelmaterial).
// - Geometrie: plate() = geschweißter Panzerkörper mit schrägen Platten und Fasen (Loft aus Querschnitten),
//   cast() = gegossener, abgerundeter Körper (Superellipsoid, glatt schattiert), lathe() für Rohre, Laufrollen, Kuppeln.
// - Laufwerk: runGear() baut Kettenband (konvexe Hülle über Rollen, Gliedertextur entlang der Kette), Laufrollen mit
//   Gummibandage und Radscheibe, Treibrad mit Zähnen, Leitrad, Stützrollen; Stile für VVSS/HVSS (Sherman), Christie
//   (T-34, Cromwell), Schachtellaufwerk (Tiger/Panther), Blattfeder-Drehgestelle (Panzer IV), Drehstab (StuG, KV, IS).
// Alle Zufallswerte nur für Optik (eigener, gesäter Generator) – niemals der Simulationszufall.
import { K, THREE, add, box, cyl, once } from './kit.js';

const PI = Math.PI;
// Detailstufe aus dem gemeinsamen Baukasten (V4-VEH-A: 3 hoch, 2 mittel, 1 niedrig/Handy, 0 Fernform)
export const det = (lvl = 2) => { try { return K.vk ? K.vk.det(lvl) : true; } catch (e) { return true; } };
const segQ = (n) => (det(3) ? n : det(2) ? Math.max(6, n - 2) : Math.max(6, n - 4));
export function rng(seed) { let s = Math.abs(Math.floor(seed)) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const std = (o) => new THREE.MeshStandardMaterial(o);

// =====================================================================================================
// Texturen
// =====================================================================================================
function mkCanvas(n) { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; }
function finish(c) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
// Form an allen 9 Kachel-Positionen zeichnen (nahtlos wiederholbar)
function tiled(n, fn) { for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) fn(ox, oy); }
function blob(ctx, r, n, x, y, rad, sq = 0.65) {
  ctx.beginPath();
  const k = 9 + Math.floor(r() * 5);
  for (let i = 0; i <= k; i++) {
    const a = (i / k) * PI * 2, rr = rad * (0.62 + r() * 0.55);
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * sq;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
}
function soft(ctx, px) { try { ctx.filter = px > 0 ? `blur(${px}px)` : 'none'; } catch (e) { /* ältere Browser */ } }

// Lackschemata: base, mottle (helle/dunkle Wolken), patches (Tarnflecken [Farbe, Anteil]), soft (Spritzkante px bei 512)
const SCHEMES = {
  US: { base: '#4a4d2f', mottle: ['#5a5c3b', '#3d4027', '#55532f'], fade: 0.10 },           // Olive Drab
  UK: { base: '#4c4a32', mottle: ['#5b583c', '#3e3d29', '#504a2e'], fade: 0.10 },           // SCC 15 Olive Drab
  SU: { base: '#444b2d', mottle: ['#525a38', '#373d25', '#4b5131'], fade: 0.12 },           // 4BO-Grün
  DE: { base: '#ad9662', mottle: ['#bba673', '#9a8656', '#b09a68'], fade: 0.06,              // Dunkelgelb …
    patches: [['#4d553a', 4, 0.36], ['#66493a', 4, 0.34]], soft: 4, bands: true },            // … Olivgrün/Rotbraun gespritzt
  DEdesert: { base: '#a88b58', mottle: ['#b89c68', '#957b4c'], fade: 0.08, patches: [['#7a7a6c', 5, 0.45]], soft: 2 },
  UKdesert: { base: '#c2b08a', mottle: ['#cdbd98', '#ad9c78'], fade: 0.08, patches: [['#8a8775', 4, 0.6]], soft: 1 },
};
// Kette: Glieder entlang u (4 Glieder je Kachel), Breite entlang v
let _trackTex = null;
export function trackTex() {
  if (_trackTex) return _trackTex;
  const n = 128, [c, x] = mkCanvas(n), r = rng(77);
  x.fillStyle = '#26231f'; x.fillRect(0, 0, n, n);
  for (let i = 0; i < 4; i++) {
    const x0 = i * 32;
    x.fillStyle = '#3b3833'; x.fillRect(x0 + 2, 4, 26, n - 8);               // Gliedplatte
    x.fillStyle = '#56524b'; x.fillRect(x0 + 12, 6, 6, n - 12);               // Greifsteg (Stollen)
    x.fillStyle = '#7d776c'; x.fillRect(x0 + 13, 8, 2, n - 16);               // blank gelaufene Kante
    x.fillStyle = '#17150f'; x.fillRect(x0 + 29, 0, 3, n);                    // Bolzenfuge
    x.fillStyle = '#1e1b17'; x.fillRect(x0 + 8, n / 2 - 7, 14, 14);           // Führungszahn
    x.fillStyle = '#4a463f'; x.fillRect(x0 + 10, n / 2 - 5, 10, 10);
  }
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '95,72,45' : '60,48,34'},${0.08 + r() * 0.22})`; x.fillRect(r() * n, r() * n, 2 + r() * 7, 1 + r() * 5); }
  _trackTex = finish(c);
  return _trackTex;
}

function paintScheme(name, seed, n, opt = {}) {
  const S = SCHEMES[name], [c, x] = mkCanvas(n), r = rng(seed), k = n / 512;
  x.fillStyle = S.base; x.fillRect(0, 0, n, n);
  // großflächige Farbwolken (ungleichmäßiger Auftrag, Ausbleichen)
  soft(x, 18 * k);
  for (let i = 0; i < 26; i++) {
    x.globalAlpha = 0.18 + r() * 0.25; x.fillStyle = S.mottle[i % S.mottle.length];
    const px = r() * n, py = r() * n, rad = (40 + r() * 90) * k;
    tiled(n, (ox, oy) => { blob(x, r, n, px + ox, py + oy, rad, 0.8); x.fill(); });
  }
  soft(x, 0); x.globalAlpha = 1;
  // Tarnflecken / gespritzte Bänder
  if (S.patches) {
    soft(x, (S.soft || 2) * k);
    for (const [col, cnt, size] of S.patches) {
      x.fillStyle = col;
      for (let i = 0; i < cnt; i++) {
        const px = r() * n, py = r() * n, rad = (55 + r() * 55) * k * size * 2;
        if (S.bands) {
          // geschwungenes Band aus überlappenden Flecken
          const a = r() * PI, len = 3 + Math.floor(r() * 3);
          for (let j = 0; j < len; j++) {
            const bx = px + Math.cos(a + j * 0.3) * j * rad * 0.9, by = py + Math.sin(a + j * 0.3) * j * rad * 0.5;
            tiled(n, (ox, oy) => { blob(x, r, n, bx + ox, by + oy, rad * (0.55 + r() * 0.3), 0.55); x.fill(); });
          }
        } else tiled(n, (ox, oy) => { blob(x, r, n, px + ox, py + oy, rad, 0.7); x.fill(); });
      }
    }
    soft(x, 0);
  }
  // Wintertarnung: Kalkanstrich mit Pinselstrichen, Grundfarbe scheint an Kanten/Abrieb durch
  if (opt.winter) {
    // deckender Kalkanstrich, feine Pinselstreifen, abgeriebene Stellen mit durchscheinender Grundfarbe
    x.fillStyle = 'rgba(221,223,216,0.9)'; x.fillRect(0, 0, n, n);
    for (let i = 0; i < 260; i++) {
      x.fillStyle = r() < 0.5 ? `rgba(240,241,236,${0.25 + r() * 0.35})` : `rgba(196,200,192,${0.2 + r() * 0.3})`;
      const px = r() * n, py = r() * n, w = (40 + r() * 120) * k, h = (2 + r() * 4) * k, a = (r() - 0.5) * 0.35;
      tiled(n, (ox, oy) => { if (px + ox < -w || px + ox > n + w || py + oy < -w || py + oy > n + w) return; x.save(); x.translate(px + ox, py + oy); x.rotate(a); x.fillRect(-w / 2, -h / 2, w, h); x.restore(); });
    }
    soft(x, 2 * k);
    for (let i = 0; i < 34; i++) {
      x.fillStyle = S.base; x.globalAlpha = 0.35 + r() * 0.45;
      const px = r() * n, py = r() * n, rad = (5 + r() * 22) * k;
      tiled(n, (ox, oy) => { blob(x, r, n, px + ox, py + oy, rad, 0.5); x.fill(); });
    }
    soft(x, 0); x.globalAlpha = 1;
  }
  // Zimmerit (nur angedeutet): feine senkrechte Riefen in Reihen
  if (opt.zim) {
    for (let y = 0; y < n; y += 7 * k) {
      const off = (Math.floor(y / (7 * k)) % 2) * 2 * k;
      for (let xx = off; xx < n; xx += 4 * k) {
        x.fillStyle = 'rgba(40,32,20,0.22)'; x.fillRect(xx, y, Math.max(1, 1.2 * k), 5.5 * k);
        x.fillStyle = 'rgba(255,245,215,0.10)'; x.fillRect(xx + 1.2 * k, y, Math.max(1, k), 5.5 * k);
      }
    }
  }
  // Gebrauchsspuren: Regen-/Roststreifen, Kratzer, abgeplatzter Lack, Staub, Ölflecken
  for (let i = 0; i < 46; i++) {
    const px = r() * n, py = r() * n, len = (30 + r() * 90) * k, w = (1 + r() * 2.5) * k;
    const rust = r() < 0.35;
    const g = x.createLinearGradient(0, py, 0, py + len);
    g.addColorStop(0, rust ? `rgba(92,52,24,${0.18 + r() * 0.2})` : `rgba(22,18,12,${0.14 + r() * 0.16})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(px, py, w, len);
  }
  for (let i = 0; i < 240; i++) {
    const px = r() * n, py = r() * n, s = (1 + r() * 3.2) * k;
    x.fillStyle = r() < 0.55 ? `rgba(38,34,28,${0.35 + r() * 0.4})` : `rgba(150,138,112,${0.25 + r() * 0.3})`;
    x.beginPath(); x.ellipse(px, py, s, s * (0.5 + r() * 0.6), r() * PI, 0, PI * 2); x.fill();
  }
  for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(165,155,130,${0.12 + r() * 0.2})`; x.lineWidth = Math.max(1, 0.8 * k); x.beginPath(); const px = r() * n, py = r() * n; x.moveTo(px, py); x.lineTo(px + (r() - 0.5) * 30 * k, py + (r() - 0.5) * 8 * k); x.stroke(); }
  for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(${r() < 0.5 ? '120,105,80' : '30,26,20'},${r() * (0.06 + S.fade)})`; x.fillRect(r() * n, r() * n, (1 + r() * 4) * k, (1 + r() * 3) * k); }
  // Fugen/Plattenstöße als feine dunkle Linien (Kachelraster 3 m → Linien alle ~1,5 m)
  x.fillStyle = 'rgba(20,18,14,0.18)';
  for (const p of [0.25, 0.75]) { x.fillRect(0, p * n, n, Math.max(1, k)); x.fillRect(p * n, 0, Math.max(1, k), n); }
  return finish(c);
}

// Materialien einer Fraktion/Jahreszeit/Variante: body (Lack), mud (Lack, unten verschmutzt), dust (verstaubt),
// dark (Lack im Schatten/innen), canvas (Plane), barrel (Rohr lackiert, dunkler), tire, rubber …
export function desertNow() {
  try { const t = globalThis.__game?.terrain; return !!t && (t.palette === 'desert' || t.def?.palette === 'desert'); } catch (e) { return false; }
}
export function vm(fac, season, opt = {}) {
  const winter = season === 'winter' && (fac === 'DE' || fac === 'SU');
  const desert = !winter && opt.desert !== false && desertNow() && (fac === 'DE' || fac === 'UK');
  const zim = !!opt.zim && !winter && !desert;
  const q = opt.quality === 'low' ? 256 : 512;
  const key = `vm|${fac}|${winter ? 'w' : ''}${desert ? 'd' : ''}${zim ? 'z' : ''}|${q}`;
  return once(key, () => {
    const scheme = desert ? (fac === 'DE' ? 'DEdesert' : 'UKdesert') : fac;
    const map = paintScheme(scheme, { US: 41, UK: 47, SU: 53, DE: 59 }[fac] + (zim ? 7 : 0) + (winter ? 3 : 0), q, { winter, zim });
    const sch = SCHEMES[scheme];
    // Detail-Normal-Map des gemeinsamen Baukastens (Blechstruktur) – wirkt über das Sammelmaterial (models.js uberMat)
    try { const n = K.vk && K.vk.paint('ru')?.map?.userData?.vkNormal; if (n) { map.userData.vkNormal = n; map.userData.vkNormalScale = 0.45; } } catch (e) { /* ohne Normal-Map */ }
    const baseCol = new THREE.Color(winter ? '#d4d7d1' : sch.base);
    const canvasCol = { US: 0x6b6a48, UK: 0x76704e, SU: 0x5d6442, DE: 0x8a7c55 }[fac];
    return {
      map,
      body: std({ map, roughness: 0.78, metalness: 0.18 }),
      mud: std({ map, color: winter ? 0xb7b4aa : 0x9c8c74, roughness: 0.92, metalness: 0.08 }),
      dust: std({ map, color: winter ? 0xe8e8e4 : 0xc9bda2, roughness: 0.9, metalness: 0.1 }),
      dark: std({ map, color: 0x6f6c66, roughness: 0.85, metalness: 0.15 }),
      flat: std({ color: baseCol.clone().multiplyScalar(0.85), roughness: 0.8, metalness: 0.2 }),
      barrel: std({ color: baseCol.clone().multiplyScalar(0.62), roughness: 0.62, metalness: 0.35 }),
      canvas: std({ color: winter ? 0xc9ccc6 : canvasCol, roughness: 1 }),
      canvasDark: std({ color: new THREE.Color(winter ? 0xb2b5ae : canvasCol).multiplyScalar(0.75), roughness: 1 }),
      winter, desert,
    };
  });
}
// gemeinsame Zusatzmaterialien (einfarbig → Sammelmaterial)
export function VX() {
  return once('VX', () => ({
    rubber: std({ color: 0x1b1a18, roughness: 0.95 }),
    tire: std({ color: 0x222120, roughness: 0.92 }),
    steel: std({ color: 0x55575a, roughness: 0.45, metalness: 0.75 }),
    worn: std({ color: 0x7a7670, roughness: 0.4, metalness: 0.8 }),
    iron: std({ color: 0x2c2b29, roughness: 0.7, metalness: 0.55 }),
    track: std({ map: trackTex(), roughness: 0.75, metalness: 0.55 }),
    wood: std({ color: 0x6f5435, roughness: 0.9 }),
    woodDark: std({ color: 0x4e3b26, roughness: 0.95 }),
    rope: std({ color: 0x7d6c4f, roughness: 1 }),
    glass: std({ color: 0x2b3a46, roughness: 0.08, metalness: 0.7 }),
    lens: std({ color: 0x0c1712, roughness: 0.05, metalness: 0.9, emissive: 0x020c06 }),
    lamp: std({ color: 0xe8dcb0, roughness: 0.25, metalness: 0.3 }),
    redLamp: std({ color: 0x7a1410, roughness: 0.3 }),
    exhaust: std({ color: 0x4a3426, roughness: 0.95, metalness: 0.3 }),
    black: std({ color: 0x141414, roughness: 0.8 }),
    jerry: std({ color: 0x3f442c, roughness: 0.7, metalness: 0.3 }),
    leather: std({ color: 0x4f3b28, roughness: 0.9 }),
    brass: std({ color: 0x8a7038, roughness: 0.4, metalness: 0.8 }),
  }));
}

// =====================================================================================================
// Geometrie
// =====================================================================================================
const US = 1 / 3; // UV-Maßstab (Lackkachel = 3 m)
function flatBuilder() {
  const pos = [], nor = [], uv = [];
  const tri = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    for (const p of [a, b, c]) {
      pos.push(p[0], p[1], p[2]); nor.push(nx, ny, nz);
      if (ax >= ay && ax >= az) uv.push(p[2] * US, p[1] * US); else if (ay >= az) uv.push(p[0] * US, p[2] * US); else uv.push(p[0] * US, p[1] * US);
    }
  };
  const build = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.userData.shared = true;
    return g;
  };
  return { tri, build };
}
function capTris(B, ring, z, sign) {
  const ctr = ring.map(([x, y]) => new THREE.Vector2(x, y));
  let faces;
  try { faces = THREE.ShapeUtils.triangulateShape(ctr, []); } catch (e) { faces = []; }
  for (const [a, b, c] of faces) {
    const A = [ring[a][0], ring[a][1], z], Bp = [ring[b][0], ring[b][1], z], C = [ring[c][0], ring[c][1], z];
    const cross = (Bp[0] - A[0]) * (C[1] - A[1]) - (Bp[1] - A[1]) * (C[0] - A[0]);
    if ((cross > 0) === (sign > 0)) B.tri(A, Bp, C); else B.tri(A, C, Bp);
  }
}
// Loft aus Querschnitten: secs [{ z, p: [[x,y], …] }] – p = rechte Hälfte (x ≥ 0) von unten nach oben; wird gespiegelt
export function loftGeo(secs) {
  return once('lf|' + JSON.stringify(secs), () => {
    const S = secs.slice().sort((a, b) => b.z - a.z);
    const rings = S.map((s) => {
      const h = s.p, ring = h.map(([x, y]) => [Math.max(0, x), y]);
      for (let i = h.length - 1; i >= 0; i--) ring.push([-Math.max(0, h[i][0]), h[i][1]]);
      return ring;
    });
    const B = flatBuilder();
    for (let k = 0; k < S.length - 1; k++) {
      const A = rings[k], C = rings[k + 1], za = S[k].z, zc = S[k + 1].z, n = A.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ai = [A[i][0], A[i][1], za], aj = [A[j][0], A[j][1], za], ci = [C[i][0], C[i][1], zc], cj = [C[j][0], C[j][1], zc];
        B.tri(ai, cj, aj); B.tri(ai, ci, cj);
      }
    }
    capTris(B, rings[0], S[0].z, 1);
    capTris(B, rings[rings.length - 1], S[S.length - 1].z, -1);
    return B.build();
  });
}
function interp(pl, z) {
  if (typeof pl === 'number') return pl;
  const P = pl.slice().sort((a, b) => a[0] - b[0]);
  if (z <= P[0][0]) return P[0][1];
  if (z >= P[P.length - 1][0]) return P[P.length - 1][1];
  for (let i = 0; i < P.length - 1; i++) if (z >= P[i][0] && z <= P[i + 1][0]) { const t = (z - P[i][0]) / ((P[i + 1][0] - P[i][0]) || 1); return P[i][1] + (P[i + 1][1] - P[i][1]) * t; }
  return P[0][1];
}
const zsOf = (...pls) => [...new Set(pls.flatMap((p) => (typeof p === 'number' ? [] : p.map((q) => +q[0].toFixed(4)))))].sort((a, b) => b - a);
// Geschweißter Panzerkörper: Seitenriss oben/unten (z,y), halbe Breite w (Zahl oder Polylinie über z), Seitenneigung lean
// (x-Einzug je m Höhe) oder Oberbreite wt (Polylinie), Fasen c (oben) / cb (unten). Liefert Geometrie (flach schattiert).
export function plateGeo(o) {
  const zs = zsOf(o.top, o.bot, o.w, o.wt || 0);
  const secs = zs.map((z) => {
    const yt = interp(o.top, z), yb = interp(o.bot, z), w = interp(o.w, z), h = Math.max(0.001, yt - yb);
    const c = Math.min(o.c ?? 0.05, h * 0.3), cb = Math.min(o.cb ?? 0, h * 0.3);
    const wt = o.wt ? interp(o.wt, z) : w - (o.lean || 0) * h;
    const p = [];
    if (cb > 0) p.push([w - cb, yb], [w, yb + cb]); else p.push([w, yb]);
    if (o.mid) { const ym = yb + h * o.mid[0]; p.push([w + o.mid[1], ym]); }
    p.push([wt, yt - c], [Math.max(0, wt - c), yt]);
    return { z, p: p.map(([a, b]) => [+a.toFixed(4), +b.toFixed(4)]) };
  });
  return loftGeo(secs);
}
export const plate = (p, mat, o, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => add(p, plateGeo(o), mat, x, y, z, rx, ry, rz);
// Gefaster Quader (alle Kanten gebrochen)
export function cboxGeo(w, h, d, c = 0.04) {
  c = Math.min(c, w * 0.3, h * 0.3, d * 0.3);
  const hd = d / 2, hw = w / 2;
  return plateGeo({ top: [[hd, h - c], [hd - c, h], [-hd + c, h], [-hd, h - c]], bot: [[hd, c], [hd - c, 0], [-hd + c, 0], [-hd, c]], w: [[hd, hw - c], [hd - c, hw], [-hd + c, hw], [-hd, hw - c]], c, cb: c });
}
function cboxC(w, h, d, c) {
  return once(`cbc|${w}|${h}|${d}|${c}`, () => {
    // kleine Teile: einfacher Quader; sonst Längskanten gefast (2 Querschnitte, 8-Eck) – ~28 statt 12 Dreiecke
    if (Math.min(w, h, d) < 0.1 || c < 0.012) { const b = new THREE.BoxGeometry(w, h, d); b.userData.shared = true; return b; }
    const cc = Math.min(c, w * 0.3, h * 0.3), hw = w / 2, hh = h / 2;
    const p = [[hw - cc, -hh], [hw, -hh + cc], [hw, hh - cc], [hw - cc, hh]];
    const g = loftGeo([{ z: d / 2, p }, { z: -d / 2, p }]).clone();
    g.computeBoundingBox(); g.computeBoundingSphere(); g.userData.shared = true;
    return g;
  });
}
// cbox: zentriert in (x,y,z) wie box()
export const cbox = (p, w, h, d, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, c = 0.04) => add(p, cboxC(+w.toFixed(3), +h.toFixed(3), +d.toFixed(3), c), mat, x, y, z, rx, ry, rz);

// Gegossener, abgerundeter Körper (Turm/Wanne): Grundriss Superellipse (halbe Breite w, Bug zf, Heck zr, Exponent n),
// Höhe h, Wölbung v (2 = Kuppel, 4+ = flach mit runden Kanten), taper (Einzug nach oben), lean (Front zieht nach hinten),
// leanF/leanR (nur Bug/Heck neigen sich, z. B. gegossener Bug), flat (Oberseite flach abgeschnitten 0..1)
export function castGeo(o) {
  const { w = 1, zf = 1, zr = 1, h = 0.7, n = 2.4, v = 2.6, taper = 0.12, lean = 0, leanF = 0, leanR = 0, base = 0.06, flat = 0 } = o;
  // V4-FIX: Gussformen auf „hoch“ mit 18 % weniger Umfangssegmenten und einem Ring weniger (Dreiecksbudget Kampfpanzer)
  const hi = det(3), seg = hi ? Math.max(12, Math.round((o.seg ?? 22) * 0.82)) : (o.seg ?? 22), rings = hi ? Math.max(4, (o.rings ?? 6) - 1) : (o.rings ?? 6);
  return once('cast|' + JSON.stringify(o) + (hi ? '|h' : ''), () => {
    const cols = seg + 1, rowsY = [];
    rowsY.push({ y: -base, s: 1 });
    const top = flat > 0 ? PI / 2 * (1 - flat * 0.7) : PI / 2;
    for (let j = 0; j <= rings; j++) {
      const ph = (j / rings) * top;
      const sy = Math.pow(Math.sin(ph), 2 / v), sc = Math.pow(Math.cos(ph), 2 / v);
      const y = h * sy;
      rowsY.push({ y, s: Math.max(0, sc * (1 - taper * sy)) });
    }
    if (flat > 0) rowsY.push({ y: rowsY[rowsY.length - 1].y, s: 0 });
    const pos = [], uv = [], idx = [];
    for (let j = 0; j < rowsY.length; j++) {
      const { y, s } = rowsY[j];
      let acc = 0, px = null, pz = null;
      for (let i = 0; i < cols; i++) {
        const t = (i / seg) * PI * 2, st = Math.sin(t), ct = Math.cos(t);
        const ex = Math.sign(st) * Math.pow(Math.abs(st), 2 / n), ez = Math.sign(ct) * Math.pow(Math.abs(ct), 2 / n);
        const yy = Math.max(0, y);
        const x = ex * w * s, z = ez * (ct > 0 ? zf : zr) * s - lean * yy - (ez > 0 ? leanF * ez * yy : -leanR * ez * yy);
        if (px !== null) acc += Math.hypot(x - px, z - pz);
        px = x; pz = z;
        pos.push(x, y, z); uv.push(acc * US + j * 0.0, y * US);
      }
    }
    for (let j = 0; j < rowsY.length - 1; j++) for (let i = 0; i < seg; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
    // Boden
    const bc = pos.length / 3; pos.push(0, -base, 0); uv.push(0, 0);
    for (let i = 0; i < seg; i++) idx.push(bc, i + 1, i);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    // Wicklung prüfen (Normale der ersten Seitenfläche nach außen?)
    g.computeVertexNormals();
    const N = g.attributes.normal, P = g.attributes.position;
    const k0 = cols + Math.floor(seg / 4);
    if (N.getX(k0) * P.getX(k0) + N.getZ(k0) * P.getZ(k0) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
    // Naht glätten
    for (let j = 0; j < rowsY.length; j++) {
      const a = j * cols, b = a + seg;
      const nx = N.getX(a) + N.getX(b), ny = N.getY(a) + N.getY(b), nz = N.getZ(a) + N.getZ(b), l = Math.hypot(nx, ny, nz) || 1;
      N.setXYZ(a, nx / l, ny / l, nz / l); N.setXYZ(b, nx / l, ny / l, nz / l);
    }
    // Unterkante hart (Schürze senkrecht): Normalen der Bodenreihe horizontal
    for (let i = 0; i < cols; i++) { const nx = N.getX(i), nz = N.getZ(i), l = Math.hypot(nx, nz) || 1; N.setXYZ(i, nx / l, 0, nz / l); }
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.userData.shared = true;
    return g;
  });
}
export const cast = (p, mat, o, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => add(p, castGeo(o), mat, x, y, z, rx, ry, rz);

// Drehkörper: pts [[r, a]] entlang der Achse a; axis 'z' (Rohre) | 'x' (Räder, außen = +x) | 'y'
export function latheGeo(pts, seg = 10, axis = 'z') {
  return once(`la|${axis}|${seg}|${JSON.stringify(pts)}`, () => {
    const g = new THREE.LatheGeometry(pts.map(([r, a]) => new THREE.Vector2(Math.max(0.0001, r), a)), seg);
    if (axis === 'z') g.rotateX(PI / 2);
    else if (axis === 'x') g.rotateZ(-PI / 2);
    // UV auf Weltmaß
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.2, uv.getY(i) * US * Math.abs(pts[pts.length - 1][1] - pts[0][1]));
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.userData.shared = true;
    return g;
  });
}
// V4-FIX: auf „hoch“ feine Drehkörper (≥ 12 Segmente) mit ~16 % weniger Segmenten (Dreiecksbudget Kampfpanzer ~4 000; 10–12
// Segmente sind aus der Spielkamera rund)
const latheSeg = (seg) => (det(3) && seg >= 12 ? Math.round(seg * 0.84) : seg);
export const lathe = (p, mat, pts, seg, axis, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => add(p, latheGeo(pts, latheSeg(seg), axis), mat, x, y, z, rx, ry, rz);

// Zahnrad (Treibrad) als flache Extrusion, Achse x
function gearGeo(r, teeth, w) {
  return once(`gear|${r}|${teeth}|${w}`, () => {
    const sh = new THREE.Shape();
    const n = teeth * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2, rr = i % 2 ? r * 0.86 : r;
      const a1 = a - PI / n * 0.35, a2 = a + PI / n * 0.35;
      const p1 = [Math.cos(a1) * rr, Math.sin(a1) * rr], p2 = [Math.cos(a2) * rr, Math.sin(a2) * rr];
      i ? sh.lineTo(...p1) : sh.moveTo(...p1); sh.lineTo(...p2);
    }
    const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false });
    g.translate(0, 0, -w / 2); g.rotateY(PI / 2);
    g.computeVertexNormals(); g.userData.shared = true;
    return g;
  });
}

// =====================================================================================================
// Rohre, Mündungsbremsen
// =====================================================================================================
// Kanonenrohr als ein Drehkörper (Rohr + Absätze + Mündungsbremse): len, r (Mündung), rb (Wurzel), brake:
//  'de2' (zweikammer, Tiger/Pz IV/Pak), 'ball' (Kugel-MB Pz IV H frühe), 'su' (zweikammer flach, ZiS/IS-2/T-34-85), 'us' (M3/M1A1 Mündungsschutz),
//  'uk17' (17-pdr), 'flak' (88 mit Gewindeschutz), 'ring' (Mündungswulst), steps: [[z, r]] Absätze
export function gunGeo(o) {
  const { len, r = 0.05, rb = r * 1.35, brake = null, steps = [] } = o;
  const seg = segQ(o.seg || 8);
  const pts = [[0.0001, 0], [rb, 0]];
  for (const [z, rr] of steps) { pts.push([pts[pts.length - 1][0], z]); pts.push([rr, z + 0.02]); }
  let bl = 0;
  if (brake === 'de2' || brake === 'su' || brake === 'flak2') bl = r * (brake === 'su' ? 5.5 : 6.5);
  else if (brake === 'ball') bl = r * 4.2; else if (brake === 'uk17' || brake === 'us') bl = r * 4.2; else if (brake === 'ring') bl = r * 1.2;
  const zb = len - bl;
  pts.push([r, zb]);
  if (brake === 'de2' || brake === 'flak2') {
    const R = r * 2.1, a = zb;
    pts.push([R * 0.85, a + r * 0.2], [R, a + r * 0.6], [R, a + r * 2.4], [r * 1.25, a + r * 2.6], [r * 1.25, a + r * 3.6], [R, a + r * 3.8], [R, a + r * 6.1], [R * 0.85, a + r * 6.5]);
  } else if (brake === 'su') {
    const R = r * 2.0, a = zb;
    pts.push([R, a + r * 0.2], [R, a + r * 2.2], [r * 1.3, a + r * 2.3], [r * 1.3, a + r * 3.1], [R, a + r * 3.2], [R, a + r * 5.3], [r * 1.6, a + r * 5.5]);
  } else if (brake === 'ball') {
    const R = r * 2.0, a = zb;
    pts.push([R * 0.8, a + r * 0.4], [R, a + r * 1.2], [R, a + r * 3.0], [R * 0.8, a + r * 3.8], [r * 1.2, a + r * 4.2]);
  } else if (brake === 'uk17') {
    const R = r * 1.9, a = zb;
    pts.push([R, a + r * 0.3], [R, a + r * 4.0], [r * 1.3, a + r * 4.2]);
  } else if (brake === 'us') {
    const R = r * 1.6, a = zb;
    pts.push([R, a + r * 0.3], [R, a + r * 4.0]);
  } else if (brake === 'ring') {
    pts.push([r * 1.35, zb + r * 0.2], [r * 1.35, zb + r * 1.2]);
  } else pts.push([r, len]);
  const last = pts[pts.length - 1];
  pts.push([r * 0.7, last[1]], [r * 0.7, last[1] - 0.12]);
  return latheGeo(pts.map(([a, b]) => [+a.toFixed(4), +b.toFixed(4)]), seg, 'z');
}
// Rohr an barrel-Gruppe anhängen (eigenes Mesh, noWreck wie bisher). Liefert z der Mündung.
export function gun(barrel, mat, o, z0 = 0) {
  const m = add(barrel, gunGeo(o), mat, 0, 0, z0);
  m.userData.noWreck = true;
  return z0 + o.len;
}

// =====================================================================================================
// Räder
// =====================================================================================================
// Laufrolle/Rad mit Gummibandage: r, w, Achse x; style 'disc' | 'dish' | 'spoke' | 'steel' (ohne Gummi) | 'tire' (Lkw-Reifen)
export function roadWheel(p, F, r, w, x, y, z, s = 1, style = 'dish', seg = 12) {
  const V = VX();
  const g = new THREE.Group(); g.position.set(x, y, z); if (s < 0) g.rotation.y = PI; p.add(g);
  const hw = w / 2;
  const R = (v) => +v.toFixed(3);
  if (style === 'tire') {
    // Lkw-Reifen mit Profil-Schulter + Felge
    seg = segQ(seg);
    lathe(g, V.tire, [[R(r * 0.62), R(-hw)], [R(r * 0.92), R(-hw)], [R(r), R(-hw * 0.5)], [R(r), R(hw * 0.5)], [R(r * 0.92), R(hw)], [R(r * 0.62), R(hw)]], seg, 'x');
    lathe(g, F.dark || F.body, [[R(r * 0.63), R(hw * 0.7)], [R(r * 0.45), R(hw * 0.55)], [R(r * 0.15), R(hw * 0.9)], [0.001, R(hw * 0.95)]], Math.max(6, seg - 4), 'x');
    return g;
  }
  seg = segQ(seg);
  if (style !== 'steel') lathe(g, V.rubber, [[R(r), R(-hw)], [R(r), R(hw)], [R(r * 0.8), R(hw)]], seg, 'x');
  const ri = style === 'steel' ? r : r * 0.8;
  if (style === 'dish' || style === 'steel') {
    // V4-FIX: Schüssel mit 2 statt 3 Profilbändern (Mulde + Nabe; Dreiecksbudget Kampfpanzer, Form aus Spielkamera gleich)
    lathe(g, F.mud || F.body, style === 'steel' ? [[R(ri), R(-hw)], [R(ri), R(hw - 0.005)], [R(ri * 0.35), R(hw - 0.05)], [0.001, R(hw + 0.05)]] : [[R(ri), R(hw - 0.005)], [R(ri * 0.35), R(hw - 0.05)], [0.001, R(hw + 0.05)]], Math.max(6, seg - 2), 'x');
  } else if (style === 'spoke') {
    lathe(g, F.mud || F.body, [[R(ri), R(hw - 0.01)], [R(ri * 0.7), R(hw - 0.06)], [R(ri * 0.2), R(hw + 0.05)], [0.001, R(hw + 0.06)]], Math.max(6, seg - 2), 'x');
    // Speichenrippen angedeutet
  } else { // 'disc' flache Scheibe mit Nabe
    lathe(g, F.mud || F.body, [[R(ri), R(hw - 0.01)], [R(ri * 0.3), R(hw + 0.02)], [0.001, R(hw + 0.03)]], Math.max(6, seg - 2), 'x');
  }
  return g;
}
// Treibrad (Zähne) bzw. Leitrad
export function sprocket(p, F, r, w, x, y, z, s = 1) {
  const V = VX(), g = new THREE.Group(); g.position.set(x, y, z); if (s < 0) g.rotation.y = PI; p.add(g);
  add(g, gearGeo(+r.toFixed(3), det(3) ? 9 : 8, +(w * 0.5).toFixed(3)), V.iron, 0, 0, 0); // V4-FIX: hoch 11 → 9 Zähne
  lathe(g, F.mud || F.body, [[+(r * 0.82).toFixed(3), +(w * 0.26).toFixed(3)], [+(r * 0.45).toFixed(3), +(w * 0.4).toFixed(3)], [+(r * 0.2).toFixed(3), +(w * 0.6).toFixed(3)], [0.001, +(w * 0.62).toFixed(3)]], segQ(10), 'x');
  return g;
}

// =====================================================================================================
// Kettenlaufwerk
// =====================================================================================================
// Konvexe Hülle (2D) – monotone Kette
function hull2(pts) {
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop();
  return lo.concat(up); // gegen den Uhrzeigersinn
}
// Kettenband um Kreise circles [[z, y, r]] (Mittellinie innen), Breite w, Dicke t; sag: Durchhang des Obertrums (m)
export function trackGeo(circles, w, t = 0.08, pitch = 0.16, sag = 0) {
  return once('trk|' + JSON.stringify([circles, w, t, pitch, sag, det(3)]), () => {
    const samp = [];
    for (const [z, y, r] of circles) for (let i = 0; i < 20; i++) { const a = (i / 20) * PI * 2; samp.push([z + Math.cos(a) * r, y + Math.sin(a) * r]); }
    let H = hull2(samp);
    // gleichmäßig neu abtasten
    const per = []; let L = 0;
    for (let i = 0; i < H.length; i++) { const a = H[i], b = H[(i + 1) % H.length]; const d = Math.hypot(b[0] - a[0], b[1] - a[1]); per.push(d); L += d; }
    const N = Math.max(22, Math.min(det(3) ? 28 : 26, Math.round(L / 0.4))); // V4-FIX: hoch 34 → 28 Glieder-Stützpunkte (Dreiecksbudget)
    const pts = [];
    let seg = 0, acc = 0;
    for (let k = 0; k < N; k++) {
      const target = (k / N) * L;
      while (acc + per[seg] < target && seg < H.length - 1) { acc += per[seg]; seg++; }
      const a = H[seg], b = H[(seg + 1) % H.length], f = per[seg] ? (target - acc) / per[seg] : 0;
      pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    // Durchhang am Obertrum (zwischen den Stützpunkten): oben liegende Punkte leicht absenken
    if (sag > 0) {
      const ys = pts.map((p) => p[1]), yMax = Math.max(...ys);
      const zs = pts.filter((p) => p[1] > yMax - 0.02).map((p) => p[0]);
      const z0 = Math.min(...zs), z1 = Math.max(...zs);
      for (const p of pts) if (p[1] > yMax - 0.05 && p[0] > z0 && p[0] < z1) { const f = Math.sin(((p[0] - z0) / (z1 - z0)) * PI); p[1] -= sag * f; }
    }
    // Normalen nach außen (CCW → rechte Normale = außen)
    const nrm = pts.map((p, i) => { const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N]; const dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1; return [dy / l, -dz / l]; });
    const outer = pts.map((p, i) => [p[0] + nrm[i][0] * t, p[1] + nrm[i][1] * t]);
    const pos = [], nor = [], uv = [], idx = [];
    const hw = w / 2;
    let s = 0;
    const lens = [0]; for (let i = 1; i <= N; i++) { const a = outer[i - 1], b = outer[i % N]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); lens.push(s); }
    // Lauffläche außen (Glieder entlang u)
    const v0 = () => pos.length / 3;
    let base = v0();
    for (let i = 0; i <= N; i++) {
      const o = outer[i % N], n = nrm[i % N], u = lens[i] / (pitch * 4);
      pos.push(hw, o[1], o[0], -hw, o[1], o[0]); nor.push(0, n[1], n[0], 0, n[1], n[0]); uv.push(u, 1, u, 0);
    }
    for (let i = 0; i < N; i++) { const a = base + i * 2; idx.push(a, a + 3, a + 1, a, a + 2, a + 3); }
    // Innenseite (dunkel, gleiche Textur)
    base = v0();
    for (let i = 0; i <= N; i++) {
      const o = pts[i % N], n = nrm[i % N], u = lens[i] / (pitch * 4);
      pos.push(hw, o[1], o[0], -hw, o[1], o[0]); nor.push(0, -n[1], -n[0], 0, -n[1], -n[0]); uv.push(u, 0.45, u, 0.55);
    }
    for (let i = 0; i < N; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    // Seitenflanken
    for (const sx of [1, -1]) {
      base = v0();
      for (let i = 0; i <= N; i++) {
        const o = outer[i % N], q = pts[i % N], u = lens[i] / (pitch * 4);
        pos.push(sx * hw, o[1], o[0], sx * hw, q[1], q[0]); nor.push(sx, 0, 0, sx, 0, 0); uv.push(u, 0.02, u, 0.1);
      }
      for (let i = 0; i < N; i++) { const a = base + i * 2; if (sx > 0) idx.push(a, a + 1, a + 3, a, a + 3, a + 2); else idx.push(a, a + 3, a + 1, a, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeBoundingBox(); g.computeBoundingSphere();
    g.userData.shared = true;
    return g;
  });
}
// Laufwerk einer Fahrzeugseite s (±1). o: x (Kettenmitte), w (Kettenbreite), t, pitch,
//  wheels [[z, r]] (Laufrollen, Boden y=t), style ('dish'|'disc'|'spoke'|'steel'), interleave (Schachtel: Versatz innen),
//  spr [z, y, r] Treibrad, idl [z, y, r] Leitrad, ret [[z, y, r]] Stützrollen, bogies (fn) für Drehgestelle,
//  sag, seg (Rollen-Segmente), extra (fn)
export function runGear(g, F, s, o) {
  const V = VX();
  const { x, w, t = 0.07, pitch = 0.16 } = o;
  const circles = [];
  const wy = (r) => r + t;
  for (const [z, r] of o.wheels) circles.push([z, wy(r), r]);
  if (o.spr) circles.push(o.spr);
  if (o.idl) circles.push(o.idl);
  for (const rr of o.ret || []) circles.push(rr);
  add(g, trackGeo(circles.map((c) => c.map((v) => +v.toFixed(3))), w, t, pitch, o.sag || 0), V.track, s * x, 0, 0);
  const seg = o.seg || 10;
  const segFor = (r) => (r >= 0.36 ? seg : Math.min(seg, 8));
  const ww = o.ww || w * 0.42;
  o.wheels.forEach(([z, r], i) => {
    const inner = o.interleave && i % 2 === 1;
    const xo = inner ? x - w * 0.12 : x + w * 0.18;
    if (o.double === 'pair') { roadWheel(g, F, r, ww * 0.8, s * (x + w * 0.24), wy(r), z, s, o.style || 'dish', 8); roadWheel(g, F, r, ww * 0.8, s * (x - w * 0.2), wy(r), z, s, o.style || 'dish', 8); }
    else roadWheel(g, F, r, inner ? ww * 0.9 : ww, s * xo, wy(r), z, s, inner ? 'disc' : (o.style || 'dish'), inner ? 8 : segFor(r));
  });
  if (o.spr) sprocket(g, F, o.spr[2], w * 0.9, s * (x + 0.02), o.spr[1], o.spr[0], s);
  if (o.idl) roadWheel(g, F, o.idl[2], w * 0.5, s * (x + 0.05), o.idl[1], o.idl[0], s, o.idlStyle || 'steel', seg);
  if (det(1)) for (const [z, y, r] of o.ret || []) { cyl(g, r, r, w * 0.35, V.rubber, s * (x + 0.06), y, z, 0, 0, PI / 2, 8); cyl(g, r * 0.6, r * 0.6, w * 0.4, F.mud || F.body, s * (x + 0.07), y, z, 0, 0, PI / 2, 6); }
  if (o.bogies) o.bogies(g, s);
}
// Sherman-Drehgestell VVSS: zwei Laufrollen, Kastenträger, Spiralfedern, Stützrolle oben
export function vvss(g, F, s, x, z, r = 0.26, t = 0.07) {
  const V = VX(), y = r + t;
  cbox(g, 0.32, 0.5, 0.42, F.mud, s * (x - 0.02), y + 0.42, z, 0, 0, 0, 0.05);
  for (const dz of [-0.22, 0.22]) box(g, 0.1, 0.3, 0.1, V.iron, s * (x + 0.05), y + 0.14, z + dz, dz > 0 ? -0.6 : 0.6, 0, 0);
  for (const dz of [-0.09, 0.09]) cyl(g, 0.06, 0.06, 0.28, V.iron, s * (x + 0.08), y + 0.28, z + dz, 0, 0, 0, 6);
}
// Leichter Kotflügel / Kettenabdeckung
export function fender(g, mat, s, x, y, z, len, w, front = 0.25, back = 0.15) {
  plate(g, mat, { top: [[len / 2, 0.04 - front * 0.4], [len / 2 - front, 0.04], [-len / 2 + back, 0.04], [-len / 2, 0.04 - back * 0.4]], bot: [[len / 2, -front * 0.4], [len / 2 - front, 0], [-len / 2 + back, 0], [-len / 2, -back * 0.4]], w: w / 2, c: 0.01 }, s * x, y, z);
}

// =====================================================================================================
// Kleinteile
// =====================================================================================================
export function hatchRound(p, F, r, x, y, z, open = false) {
  const V = VX();
  lathe(p, F.body, [[r * 1.08, 0], [r * 1.08, 0.05], [r * 0.6, 0.09], [0.001, 0.1]], 10, 'y', x, y, z);
  box(p, 0.04, 0.03, r * 0.9, V.steel, x + r * 0.5, y + 0.08, z, 0, 0, 0);
}
// Kommandantenkuppel mit Winkelspiegeln
export function cupola(p, F, r, h, x, y, z, kind = 'de') {
  const V = VX();
  if (kind === 'de') {
    lathe(p, F.body, [[r, 0], [r, h * 0.8], [r * 0.95, h], [r * 0.68, h * 1.1], [0.001, h * 1.18]], 12, 'y', x, y, z);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * PI * 2 + 0.3; box(p, 0.09, 0.07, 0.03, V.lens, x + Math.sin(a) * r * 1.0, y + h * 0.55, z + Math.cos(a) * r * 1.0, 0, a, 0); }
  } else if (kind === 'us') {
    lathe(p, F.body, [[r, 0], [r * 1.02, h * 0.6], [r * 0.9, h], [r * 0.4, h * 1.1], [0.001, h * 1.12]], 12, 'y', x, y, z);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; box(p, 0.07, 0.06, 0.03, V.lens, x + Math.sin(a) * r, y + h * 0.5, z + Math.cos(a) * r, 0, a, 0); }
  } else { // su / uk
    lathe(p, F.body, [[r, 0], [r, h * 0.7], [r * 0.85, h], [0.001, h * 1.02]], 12, 'y', x, y, z);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; box(p, 0.07, 0.06, 0.03, V.lens, x + Math.sin(a) * r * 0.98, y + h * 0.6, z + Math.cos(a) * r * 0.98, 0, a, 0); }
  }
}
export function periscope(p, x, y, z, ry = 0) { if (!det(2)) return null; const V = VX(); box(p, 0.12, 0.1, 0.16, V.iron, x, y + 0.05, z, 0, ry, 0); box(p, 0.1, 0.05, 0.02, V.lens, x, y + 0.07, z + 0.08, 0, ry, 0); }
export function mg(p, x, y, z, len = 1.1, kind = 'm2', ry = 0) {
  const V = VX(), gr = new THREE.Group(); gr.position.set(x, y, z); gr.rotation.y = ry; p.add(gr);
  if (kind === 'm2') { cbox(gr, 0.12, 0.16, 0.5, V.iron, 0, 0, -0.1, 0, 0, 0, 0.02); cyl(gr, 0.04, 0.04, len * 0.75, V.iron, 0, 0.0, len * 0.45, PI / 2, 0, 0, 8); cyl(gr, 0.022, 0.022, len * 0.25, V.iron, 0, 0.0, len * 0.9, PI / 2, 0, 0, 6); box(gr, 0.05, 0.26, 0.05, V.iron, 0, -0.18, -0.05); }
  else if (kind === 'mg') { cbox(gr, 0.07, 0.1, 0.4, V.iron, 0, 0, -0.05, 0, 0, 0, 0.015); cyl(gr, 0.03, 0.03, len * 0.6, V.iron, 0, 0, len * 0.35, PI / 2, 0, 0, 6); box(gr, 0.05, 0.08, 0.12, V.iron, 0, -0.08, 0.05); }
  else { cyl(gr, 0.035, 0.035, len * 0.7, V.iron, 0, 0, len * 0.35, PI / 2, 0, 0, 6); cyl(gr, 0.12, 0.12, 0.05, V.iron, 0, 0.12, 0.0, 0, 0, 0, 10); } // dt (Tellermagazin)
  return gr;
}
export function jerrycan(p, x, y, z, ry = 0, mat) { if (!det(2)) return null; const V = VX(); cbox(p, 0.17, 0.46, 0.34, mat || V.jerry, x, y, z, 0, ry, 0, 0.025); }
export function toolbox(p, F, x, y, z, w, h, d, ry = 0) { cbox(p, w, h, d, F.body, x, y, z, 0, ry, 0, 0.02); }
// Abschleppseil (Schlaufe) längs an der Wanne
export function cable(p, x, y, z, len) { if (!det(2)) return null; const V = VX(); cyl(p, 0.025, 0.025, len, V.iron, x, y, z, PI / 2, 0, 0, 5); cyl(p, 0.025, 0.025, len * 0.95, V.iron, x, y + 0.06, z, PI / 2, 0, 0, 5); }
// Schanzwerkzeug: Spaten / Axt / Brechstange
export function tools(p, x, y, z, len = 1.2) { if (!det(2)) return null; const V = VX(); box(p, 0.04, 0.03, len, V.wood, x, y, z); box(p, 0.03, 0.18, 0.22, V.iron, x, y, z + len / 2 + 0.08); box(p, 0.03, 0.03, len * 0.9, V.iron, x, y, z - 0.08 - 0.02); }
// Ersatzkettenglieder (Platte mit Gliedertextur)
export function spareTrack(p, x, y, z, w, len, rx = 0, ry = 0, rz = 0) { if (!det(2)) return null; const V = VX(); return add(p, K.boxG(+w.toFixed(3), 0.06, +len.toFixed(3)), V.track, x, y, z, rx, ry, rz); }
// Zusammengerollte Plane / Gepäck
export function roll(p, F, x, y, z, len, r = 0.14, axis = 'x') { if (!det(1)) return null; const m = cyl(p, r, r, len, F.canvas, x, y, z, axis === 'z' ? PI / 2 : 0, 0, axis === 'x' ? PI / 2 : 0, 8); return m; }
export function headlamp(p, x, y, z, r = 0.09) { if (!det(2)) return null; const V = VX(); lathe(p, V.iron, [[0.001, -0.06], [r * 0.6, -0.06], [r, 0.02], [r, 0.05]], 8, 'z', x, y, z); add(p, K.cylG(+(r * 0.9).toFixed(3), +(r * 0.9).toFixed(3), 0.01, 8), V.lamp, x, y, z + 0.05, PI / 2, 0, 0); }
export function exhaust(p, x, y, z, len = 0.5, r = 0.09, axis = 'x') { const V = VX(); cyl(p, r, r, len, V.exhaust, x, y, z, axis === 'z' ? PI / 2 : 0, 0, axis === 'x' ? PI / 2 : 0, 8); }
export function antennaW(p, x, y, z, len = 2.2) { if (!det(2)) return null; const V = VX(); cyl(p, 0.035, 0.05, 0.12, V.iron, x, y + 0.06, z, 0, 0, 0, 6); cyl(p, 0.008, 0.016, len, V.iron, x, y + len / 2 + 0.1, z, 0, 0, 0, 3); }

// Einfache Fernform (LOD): Hüllquader von Wanne/Turm + Rohrlinie (≈ 150 Dreiecke). Wird lazy gebaut.
export function lodFrom(r, F) {
  return () => {
    const root = new THREE.Group(), bb = new THREE.Box3(), tb = new THREE.Box3(), tmp = new THREE.Box3();
    r.root.updateMatrixWorld(true);
    const inTur = (o) => { let p = o.parent; while (p) { if (p === r.turret) return true; p = p.parent; } return false; };
    r.root.traverse((o) => {
      if (!o.isMesh || o.userData.noWreck) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      (r.turret && inTur(o) ? tb : bb).union(tmp);
    });
    const inv = new THREE.Matrix4().copy(r.root.matrixWorld).invert();
    bb.applyMatrix4(inv);
    const s = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    add(root, cboxGeo(+s.x.toFixed(2), +(s.y * 0.6).toFixed(2), +s.z.toFixed(2), 0.12), F.body, c.x, bb.min.y, c.z);
    let turret = null, barrel = null;
    if (r.turret && !tb.isEmpty()) {
      tb.applyMatrix4(new THREE.Matrix4().copy(r.turret.matrixWorld).invert());
      const ts = tb.getSize(new THREE.Vector3()), tc = tb.getCenter(new THREE.Vector3());
      turret = new THREE.Group(); turret.position.copy(r.turret.position); root.add(turret);
      add(turret, cboxGeo(+ts.x.toFixed(2), +ts.y.toFixed(2), +ts.z.toFixed(2), 0.1), F.body, tc.x, tb.min.y, tc.z);
      if (r.barrel) {
        barrel = new THREE.Group(); barrel.position.copy(r.barrel.position); barrel.rotation.copy(r.barrel.rotation); turret.add(barrel);
        const L = r.muzzle && r.muzzle.parent === r.barrel ? Math.max(0.4, r.muzzle.position.z) : 2;
        cyl(barrel, 0.07, 0.07, +L.toFixed(2), F.barrel || F.flat, 0, 0, L / 2, PI / 2, 0, 0, 5);
      }
    }
    return { root, turret, barrel };
  };
}

// Hoheitszeichen mit Kreis (US-Stern im Ring) – flach auf Fläche face
export function ringMark(p, mat, r, face, x, y, z, w = 0.12) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  if (face === 'top') g.rotation.x = -PI / 2; else if (face === '+x') g.rotation.y = PI / 2; else if (face === '-x') g.rotation.y = -PI / 2; else if (face === '-z') g.rotation.y = PI;
  p.add(g);
  const geo = once(`ring|${r}|${w}`, () => { const q = new THREE.RingGeometry(r * (1 - w), r, 18, 1); q.userData.shared = true; return q; });
  add(g, geo, mat, 0, 0, 0.012, 0, 0, 0, false);
  return g;
}

// Kotflügel-Bogen (offener Zylinderabschnitt um die x-Achse), Radius r, Breite w, Winkel a0..a1 (0 = vorn, π/2 = oben)
export function arcGeo(r, w, a0 = 0.15, a1 = PI - 0.15, seg = 8, th = 0.03) {
  return once(`arc|${r}|${w}|${a0}|${a1}|${seg}|${th}`, () => {
    const B = flatBuilder(), hw = w / 2;
    const P = (a, rr) => [Math.cos(a) * rr, Math.sin(a) * rr];
    for (let i = 0; i < seg; i++) {
      const a = a0 + (a1 - a0) * (i / seg), b = a0 + (a1 - a0) * ((i + 1) / seg);
      const [za, ya] = P(a, r + th), [zb, yb] = P(b, r + th), [za2, ya2] = P(a, r), [zb2, yb2] = P(b, r);
      B.tri([hw, ya, za], [-hw, yb, zb], [-hw, ya, za]); B.tri([hw, ya, za], [hw, yb, zb], [-hw, yb, zb]); // außen
      B.tri([hw, ya2, za2], [-hw, ya2, za2], [-hw, yb2, zb2]); B.tri([hw, ya2, za2], [-hw, yb2, zb2], [hw, yb2, zb2]); // innen
      for (const sx of [hw, -hw]) { const q = sx > 0; const A = [sx, ya, za], Bb = [sx, yb, zb], C = [sx, yb2, zb2], D = [sx, ya2, za2]; if (q) { B.tri(A, C, Bb); B.tri(A, D, C); } else { B.tri(A, Bb, C); B.tri(A, C, D); } }
    }
    return B.build();
  });
}
export const arc = (p, mat, r, w, x, y, z, a0, a1, seg, th) => add(p, arcGeo(+r.toFixed(3), +w.toFixed(3), a0, a1, seg, th), mat, x, y, z);
// Planen-Aufbau (Lkw-Spriegel): Breite w, Höhe der Seitenwand h1, Scheitelhöhe h2, Länge len – Boden bei y=0
export function tiltGeo(w, h1, h2, len) {
  const hw = w / 2, d = h2 - h1;
  const p = [[hw, 0], [hw, h1], [hw * 0.92, h1 + d * 0.45], [hw * 0.72, h1 + d * 0.8], [hw * 0.4, h1 + d * 0.97], [0, h2]];
  return loftGeo([{ z: len / 2, p }, { z: len * 0.17, p: p.map(([x, y], i) => [x, i > 1 ? y - 0.025 : y]) }, { z: -len * 0.17, p: p.map(([x, y], i) => [x, i > 1 ? y - 0.025 : y]) }, { z: -len / 2, p }]);
}

// Abschluss jedes WK2-Fahrzeugmodells: als Baukasten-Fahrzeug markieren (buildModel hängt dann root.userData.lod an und
// nimmt die Qualitätsstufe in den Merge-Cache-Schlüssel auf). Bei quality 'lod' wird die Fernform geliefert:
// Hüllquader von Wanne/Turm + Rohrlinie, gleiche Knoten (turret/barrel/muzzle), ≈ 100–150 Dreiecke.
export function finishV(r, F, ctx) {
  if (ctx && ctx.quality === 'lod') {
    const s = lodFrom(r, F)();
    const muzzle = new THREE.Object3D();
    if (r.muzzle) muzzle.position.copy(r.muzzle.position);
    if (s.barrel && r.muzzle && r.muzzle.parent === r.barrel) s.barrel.add(muzzle); else s.root.add(muzzle);
    s.root.userData.vehicleKit = true;
    return { root: s.root, turret: s.turret || (r.turret ? (() => { const t = new THREE.Group(); t.position.copy(r.turret.position); s.root.add(t); return t; })() : null), barrel: s.barrel, muzzle, height: r.height };
  }
  r.root.userData.vehicleKit = true;
  return r;
}

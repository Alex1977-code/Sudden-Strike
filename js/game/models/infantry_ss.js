// V5-T5: Infanterie-Stil „wie das Original Sudden Strike“ (?inf=ss bzw. Standard; alter V4-Stil per ?inf=v4).
// Kleine, schlanke, realistisch proportionierte Soldaten (≈ 7,6 Kopflängen, schmale abfallende Schultern, kleine Hände/Köpfe),
// klare Silhouette je Epoche/Fraktion über Helmform + Uniformschnitt (Feldbluse mit Schößen, Reithose/Schaftstiefel, Gamaschen,
// Mantelrolle, Koppel/Koppeltragegestell), gedeckte, erdige, leicht schmutzige Farben, Stoffdetails (Taschen, Knöpfe, Kragen,
// Falten, Schmutz) als handgemalte Textur je Fraktion, eingebackene Verschattung (Vertex-AO: Füße/Unterseiten/Innenseiten dunkler)
// und ein dezenter dunkler Silhouettenrand im Shader (Fresnel) – Einheiten lesen sich dunkel und klar vor Gras und Schnee.
//
// Technik/Schnittstellen: unverändert gegenüber V4-INF (gleiches 15-Knochen-Skelett, gleicher Rig, gleiche Waffen/Mündung,
// userData-Namen, Fernform/LOD, Posen-Zwischenspeicher, 1 Draw Call je Soldat). Dieses Modul baut nur Geometrie, Atlas und
// Material. Es importiert nichts aus infantry.js (keine Zyklen) – die Helfer werden per makeSS(H) übergeben.
// Kein Simulations-Zufall: Optik-Zufall nur über mkRand(seed).

export function makeSS(H) {
  const { THREE, Builder, tube, lathe, ellipsoid, boxGeo, mat, mtx, Parts, BONE, J, PATTERNS, noiseFill, blobs, mkRand, hashStr, clamp, weaponDef, buildWeapon, buildProp, getKit } = H;
  const PI = Math.PI;
  const { HIP_X, HIP_Y, KNEE_Y, ANKLE_Y, SH_X, SH_Y, SH_Z, EL_Y, WR_Y, PALM_Y } = J;
  const { pelvis: BP, chest: BC, head: BH, thighL: BTL, shinL: BSL, footL: BFL, thighR: BTR, shinR: BSR, footR: BFR, armL: BAL, foreL: BFAL, armR: BAR, foreR: BFAR, weapon: BW_, prop: BPR } = BONE;
  const W1 = (b) => [b, 1, 0, 0];
  const W2 = (a, b, t) => [a, 1 - t, b, t];

  // ====================================================================================
  // Builder mit eigenen UV-Abbildungen (Rumpf zylindrisch gespiegelt, Glieder je Glied) und Vertex-AO
  // ====================================================================================
  class SB extends Builder {
    constructor() { super(); this.T = []; this.tag = 'body'; }
    add(geo, matrix, m, bones, uvMode = 'box', uvSpace = null) {
      const v0 = this.nv;
      const own = typeof uvMode === 'object';
      super.add(geo, matrix, m, bones, own ? 'box' : uvMode, uvSpace);
      for (let i = v0; i < this.nv; i++) this.T.push(this.tag);
      if (own) {
        const fx = (m.f % 2) * 0.5, fy = Math.floor(m.f / 2) * 0.5;
        for (let i = v0; i < this.nv; i++) {
          const x = this.P[i * 3], y = this.P[i * 3 + 1], z = this.P[i * 3 + 2];
          let u, v;
          if (uvMode.t === 'torso') { u = Math.abs(Math.atan2(x, z)) / PI; v = (y - 0.78) / 0.8; }
          else if (uvMode.t === 'leg') { u = 0.02 + Math.abs(Math.atan2(x - uvMode.cx, z)) / PI * 0.45; v = y / 1.6; }
          else { u = 0.53 + Math.abs(Math.atan2(x - uvMode.cx, z - SH_Z)) / PI * 0.45; v = y / 1.6; }
          this.U[i * 2] = fx + 0.012 + clamp(u, 0, 1) * 0.476; this.U[i * 2 + 1] = fy + 0.012 + clamp(v, 0, 1) * 0.476;
        }
      }
      return this;
    }
    // Eingebackene Verschattung: unten/innen/Unterseiten dunkler, Oberseiten (Schultern, Helm) leicht heller
    bakeAO(opt) {
      const P = this.P, N = this.N, C = this.C, SI = this.SI, T = this.T;
      for (let i = 0; i < this.nv; i++) {
        const tag = T[i];
        if (tag === 'weapon' || tag === 'prop') { const l = (C[i * 3] + C[i * 3 + 1] + C[i * 3 + 2]) / 3; for (let k = 0; k < 3; k++) C[i * 3 + k] = (C[i * 3 + k] * 0.6 + l * 0.4) * 0.72; continue; }
        if (tag === 'iff') continue;
        const b = SI[i * 4];
        const x = P[i * 3], y = P[i * 3 + 1], nx = N[i * 3], ny = N[i * 3 + 1];
        let a = 0.6 + 0.4 * clamp(y / 1.5, 0, 1);
        if (tag === 'helmet') a = 0.92;
        a *= ny < 0 ? 1 + 0.42 * ny : 1 + 0.1 * ny;
        const leg = b === BTL || b === BTR || b === BSL || b === BSR;
        const arm = b === BAL || b === BAR || b === BFAL || b === BFAR;
        if (leg && y < 0.97 && x * nx < 0) a *= 0.8;
        if (arm && (x - Math.sign(x) * SH_X) * nx < 0) a *= 0.84;
        if (tag === 'face' && y > opt.brim) a *= 0.62;
        if (tag === 'body' && b === BC && y > 1.0 && y < 1.07) a *= 0.9; // unter dem Koppel
        C[i * 3] *= a; C[i * 3 + 1] *= a; C[i * 3 + 2] *= a;
      }
    }
  }
  const addT = (b, rings, seg, m, o = {}, uv = 'box') => { const t = tube(rings, seg, o); b.add(t.geo, new THREE.Matrix4(), m, (_, i) => t.w[i], uv); };

  // ====================================================================================
  // Fraktionen (gedeckt/erdig, Leitbild Sudden Strike). tunic: Schnitt/Bemalung des Rumpfes, trouStyle: Hose
  // ====================================================================================
  const L = {
    UA: { pat: 'multicam', helmPat: 'multicam', helmet: 'modern', tunic: 'mod', trouStyle: 'cargo', vest: 'plate', vestCol: 0x5e5a44, pouchCol: 0x66604a, pack: 'assault', packCol: 0x5c5843, boots: 'low', bootCol: 0x3e3428, gloves: 0x34332b, skin: 0xb88c70, iff: 'ua', furn: 0x23231f, rifle: 'ar', goggles: true },
    RU: { pat: 'emr', helmPat: 'emr', helmet: 'modern', tunic: 'mod', trouStyle: 'cargo', vest: 'plate', vestCol: 0x4a4e38, pouchCol: 0x464a34, pack: 'assault', packCol: 0x464a38, boots: 'low', bootCol: 0x211f1c, gloves: 0x27271f, skin: 0xb68a6e, furn: 0x1e1e1c, rifle: 'ak74' },
    BW: { pat: 'tropentarn', helmPat: 'flecktarn', helmet: 'modern', tunic: 'mod', trouStyle: 'cargo', vest: 'plate', vestCol: 0x8a7d5c, pouchCol: 0x8f8160, pack: 'assault', packCol: 0x7c7154, boots: 'low', bootCol: 0x6a563e, gloves: 0x5d5545, skin: 0xbd967c, furn: 0x2a2a26, rifle: 'g36', goggles: true },
    BWP: { pat: 'flecktarn', helmPat: 'flecktarn', helmet: 'beret', beretCol: 0x6a1c25, tunic: 'mod', trouStyle: 'cargo', vest: 'plate', vestCol: 0x4c503a, pouchCol: 0x52563f, pack: 'assault', packCol: 0x4a4e39, boots: 'low', bootCol: 0x23201d, gloves: 0x2a2824, skin: 0xbd967c, furn: 0x2a2a26, rifle: 'g36' },
    SA: { uni: 0x8f875f, trou: 0x878058, tunic: 'sa', trouStyle: 'plain', helmet: 'ssh68', helmCol: 0x434d33, star: true, vest: 'lifchik', vestCol: 0x5f5a3d, pouchCol: 0x5b563b, pack: 'ruck', packCol: 0x5c583e, boots: 'high', bootCol: 0x26211d, skin: 0xbc937a, furn: 0x6b4a2c, rifle: 'ak74w' },
    SAV: { uni: 0x8f875f, trou: 0x878058, tunic: 'sa', trouStyle: 'plain', helmet: 'beret', beretCol: 0x35618f, vest: 'lifchik', vestCol: 0x5f5a3d, pouchCol: 0x5b563b, pack: 'ruck', packCol: 0x5c583e, boots: 'high', bootCol: 0x26211d, skin: 0xbc937a, furn: 0x6b4a2c, rifle: 'ak74w', stripes: true },
    TAL: { civ: true, tunic: 'civ', trouStyle: 'baggy', helmet: 'turban', vest: 'chestrig', vestCol: 0x4d4c3a, pouchCol: 0x52513d, pack: 'none', boots: 'sandal', bootCol: 0x3e3123, skin: 0xa07658, beard: true, furn: 0x6b4a2c, rifle: 'akm' },
    MUJ: { civ: true, tunic: 'civ', trouStyle: 'baggy', helmet: 'pakol', vest: 'bandolier', vestCol: 0x54442e, pouchCol: 0x5e5038, pack: 'none', boots: 'sandal', bootCol: 0x3e3123, skin: 0xa07658, beard: true, patu: true, furn: 0x6b4a2c, rifle: 'akm' },
    US: { uni: 0x6f6a4a, trou: 0x58553b, tunic: 'us', trouStyle: 'plain', helmet: 'm1', helmCol: 0x4a4d33, vest: 'ww2us', webCol: 0x857b58, pouchCol: 0x7f7553, pack: 'ww2', packCol: 0x6d6649, boots: 'low', bootCol: 0x4a3626, gaiters: 0x8c8262, skin: 0xbf947a, furn: 0x6f5334, rifle: 'garand' },
    UK: { uni: 0x6b5d40, trou: 0x67593d, tunic: 'uk', trouStyle: 'plain', helmet: 'brodie', helmCol: 0x4f5034, vest: 'ww2uk', webCol: 0x8d8865, pouchCol: 0x88835f, pack: 'ww2', packCol: 0x7e7957, boots: 'low', bootCol: 0x211d1a, gaiters: 0x8a8562, skin: 0xc29a80, furn: 0x6f5334, rifle: 'enfield' },
    SU: { uni: 0x7b7350, trou: 0x6b6547, tunic: 'su', trouStyle: 'breeches', helmet: 'ssh40', helmCol: 0x46513a, vest: 'ww2su', webCol: 0x5c4630, beltCol: 0x5a4330, pouchCol: 0x5f5640, pack: 'roll', packCol: 0x6a6450, boots: 'high', bootCol: 0x2a2320, skin: 0xc09880, furn: 0x6b4a2c, rifle: 'mosin' },
    DE: { uni: 0x585d4f, trou: 0x52564b, collar: 0x3c4436, tunic: 'de', trouStyle: 'breeches', helmet: 'm35', helmCol: 0x474b44, vest: 'ww2de', webCol: 0x1f1c19, beltCol: 0x1f1c19, pouchCol: 0x2a2520, pack: 'ww2de', packCol: 0x57543f, boots: 'high', bootCol: 0x1b1816, skin: 0xc29a80, furn: 0x6f5334, rifle: 'k98' },
    PRIS: { uni: 0x6c7077, trou: 0x63676d, tunic: 'pris', trouStyle: 'plain', helmet: 'cap', helmCol: 0x4a4e55, vest: 'none', pack: 'none', boots: 'low', bootCol: 0x2b2723, skin: 0xb69a86, furn: 0x6f5334, rifle: 'none' },
  };
  // Winter: weiße Tarnüberzüge, aber grau-weiß (nicht grell), dunkle Ausrüstung/Stiefel/Waffen bleiben als Kontur sichtbar
  const WINTER = {
    // Gegenwart: Schneetarn-Oberteil/Helmbezug, Hose im Grundmuster (wie im Feld üblich; hält die Beine dunkel und lesbar)
    UA: { pat: 'alpine', helmPat: 'alpine', trouPat: 'multicam', vestCol: 0x4e4c3c, packCol: 0x6f6d62 }, RU: { pat: 'snowpix', helmPat: 'snowpix', trouPat: 'emr', vestCol: 0x444836 },
    BW: { pat: 'schnee', helmPat: 'schnee', trouPat: 'flecktarn' }, BWP: { pat: 'schnee', trouPat: 'flecktarn' },
    SA: { uni: 0xb4b6ad, winterSuit: true }, SAV: { uni: 0xb4b6ad, winterSuit: true },
    // WK2: Schneehemd/-umhang über der Uniform (Hose bleibt feldgrau/oliv/khaki), Rote Armee Maskhalat komplett, Helm gekalkt bzw. grün
    US: { uni: 0xb6b8af, helmCol: 0xa9aba2, winterSuit: true }, UK: { uni: 0xb6b8af, helmCol: 0xa6a89f, winterSuit: true },
    SU: { uni: 0xb8bab1, trou: 0xaeb0a7, winterSuit: true, packCol: 0x5f5a48 }, DE: { uni: 0xb5b7ae, helmCol: 0xa6a8a0, winterSuit: true, helmWash: true, collar: null },
  };
  const CIV_SHIRT = [0xa89c80, 0x6f7364, 0x55503f, 0x7f6f52, 0x8c917c, 0x8e8062, 0x625f4a, 0xb2aa94];
  const CIV_TROU = [0x988d73, 0x63604f, 0x7c735d, 0x524c40];
  const TURBAN = [0xbdb8a6, 0x64645b, 0x2a2826, 0x9e9479];
  const PAKOL = [0x7a684c, 0x625846, 0x8a7a5e];
  const PATU = [0x7e6d52, 0x625a48, 0x92836a];

  // ====================================================================================
  // Atlas (256², 2×2 Felder): 0 Rumpf (zylindrisch gespiegelt: links Brustmitte, rechts Rückenmitte), 1 Helm/Ausrüstung,
  // 2 Glieder (links Beine, rechts Arme; v = y/1,6), 3 Gesicht
  // ====================================================================================
  const _atlas = new Map();
  const SNOWPAT = new Set(['alpine', 'snowpix', 'schnee']);
  const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const shade = (c, k) => c.map((v) => clamp(v * k, 0, 255));
  const FR = (f) => [(f % 2) * 128, f < 2 ? 128 : 0];
  // Feldkoordinaten: u 0..1, v 0..1 (unten) -> Canvas
  const PX = (x0, u) => x0 + 3 + u * 122, PY = (y0, v) => y0 + 125 - v * 122;
  function wobbleLine(x, pts, w, col, rand) {
    x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath();
    pts.forEach(([px, py], i) => { const jx = (rand() - 0.5) * 0.8, jy = (rand() - 0.5) * 0.8; i ? x.lineTo(px + jx, py + jy) : x.moveTo(px + jx, py + jy); });
    x.stroke();
  }
  function folds(x, x0, y0, rand, n, u0, u1, v0, v1, len, ang, a = 0.22) {
    for (let i = 0; i < n; i++) {
      const cx = PX(x0, u0 + rand() * (u1 - u0)), cy = PY(y0, v0 + rand() * (v1 - v0));
      const an = ang + (rand() - 0.5) * 0.7, l = len * (0.6 + rand() * 0.8), dx = Math.cos(an) * l, dy = Math.sin(an) * l, bend = (rand() - 0.5) * l * 0.5;
      x.lineCap = 'round';
      x.strokeStyle = `rgba(20,16,10,${a * (0.6 + rand() * 0.6)})`; x.lineWidth = 1.2 + rand() * 1.2;
      x.beginPath(); x.moveTo(cx, cy); x.quadraticCurveTo(cx + dx / 2 - dy * 0.2 + bend, cy + dy / 2 + dx * 0.2, cx + dx, cy + dy); x.stroke();
      x.strokeStyle = `rgba(255,250,235,${a * 0.45})`; x.lineWidth = 1;
      x.beginPath(); x.moveTo(cx, cy - 1.4); x.quadraticCurveTo(cx + dx / 2 - dy * 0.2 + bend, cy + dy / 2 + dx * 0.2 - 1.4, cx + dx, cy + dy - 1.4); x.stroke();
    }
  }
  function dirt(x, x0, y0, rand, n, v0, v1, a, u0 = 0, u1 = 1) {
    for (let i = 0; i < n; i++) {
      const cx = PX(x0, u0 + rand() * (u1 - u0)), cy = PY(y0, v0 + rand() * (v1 - v0)), r = 2 + rand() * 6;
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, `rgba(74,58,38,${a})`); g.addColorStop(1, 'rgba(74,58,38,0)');
      x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  }
  function base(x, x0, y0, col, pat, rand, amp = 16, u0 = 0, u1 = 1) {
    x.save(); x.beginPath(); x.rect(PX(x0, u0) - 3, y0, (u1 - u0) * 122 + 6, 128); x.clip();
    if (pat && PATTERNS[pat]) {
      // Muster auf eigener Leinwand malen (Musterfunktionen nutzen putImageData, das die Clip-Region ignoriert), dann abgetönt einsetzen
      const tc = document.createElement('canvas'); tc.width = tc.height = 128; const tx = tc.getContext('2d');
      PATTERNS[pat](tx, 0, 0, rand);
      tx.globalCompositeOperation = 'multiply'; tx.fillStyle = SNOWPAT.has(pat) ? 'rgb(188,188,182)' : 'rgb(214,206,186)'; tx.fillRect(0, 0, 128, 128);
      x.drawImage(tc, x0, y0);
    } else { // Rauschen nur im Teilbereich (putImageData ignoriert die Clip-Region)
      const xa = Math.max(x0, Math.floor(PX(x0, u0) - 3)), xb = Math.min(x0 + 128, Math.ceil(PX(x0, u1) + 3)), w = xb - xa, c = rgb(col);
      const img = x.createImageData(w, 128);
      for (let i = 0; i < w * 128; i++) { const n = (rand() - 0.5) * amp + ((i % w) % 3 === 0 ? -amp * 0.12 : 0); img.data[i * 4] = clamp(c[0] + n, 0, 255); img.data[i * 4 + 1] = clamp(c[1] + n, 0, 255); img.data[i * 4 + 2] = clamp(c[2] + n * 0.9, 0, 255); img.data[i * 4 + 3] = 255; }
      x.putImageData(img, xa, y0);
    }
    x.restore();
  }
  // Grobe Webstruktur + leichte Scheckigkeit (handgemalt, nicht glatt)
  function cloth(x, x0, y0, rand) {
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,250,235'},${0.03 + rand() * 0.05})`; const r = 3 + rand() * 9; x.beginPath(); x.ellipse(x0 + rand() * 128, y0 + rand() * 128, r, r * (0.4 + rand() * 0.6), rand() * PI, 0, PI * 2); x.fill(); }
  }
  function paintTorso(x, sp, rand) {
    const [x0, y0] = FR(0);
    const uc = rgb(sp.uni || 0xbbbbbb);
    base(x, x0, y0, sp.civ ? 0xe0dcd2 : sp.uni, sp.pat, rand, 14);
    cloth(x, x0, y0, rand);
    const Y = (y) => (y - 0.78) / 0.8; // Körperhöhe -> v
    const P = (u, y) => [PX(x0, u), PY(y0, Y(y))];
    const dk = css(shade(sp.civ ? [210, 205, 195] : uc, 0.62), 0.9), dk2 = css(shade(sp.civ ? [210, 205, 195] : uc, 0.5), 1);
    const t = sp.tunic;
    // Falten: unter den Achseln diagonal, Bauch/Rücken quer über dem Koppel, Schöße senkrecht
    folds(x, x0, y0, rand, 10, 0.32, 0.68, Y(1.28), Y(1.42), 7, -2.3);
    folds(x, x0, y0, rand, 12, 0.0, 1.0, Y(1.06), Y(1.16), 8, 0.1, 0.2);
    folds(x, x0, y0, rand, 8, 0.0, 1.0, Y(0.82), Y(0.97), 7, 1.5, 0.18);
    if (t === 'de' || t === 'sa' || t === 'uk' || t === 'su' || t === 'us') {
      // Brusttaschen (gespiegelt: beidseits), Patte
      const pk = (u0, u1, ya, yb, fl = true) => {
        const [ax, ay] = P(u0, yb), [bx, by] = P(u1, ya);
        x.fillStyle = css(shade(uc, 0.92)); x.fillRect(ax, ay, bx - ax, by - ay);
        x.strokeStyle = dk; x.lineWidth = 1; x.strokeRect(ax + 0.5, ay + 0.5, bx - ax - 1, by - ay - 1);
        if (fl) { x.fillStyle = dk; x.fillRect(ax, ay + 3, bx - ax, 1.2); x.fillStyle = 'rgba(30,26,20,0.9)'; x.fillRect((ax + bx) / 2 - 0.8, ay + 4.5, 1.6, 1.6); }
        if (t === 'de') { x.fillStyle = dk; x.fillRect((ax + bx) / 2 - 0.5, ay + 4, 1, by - ay - 5); } // Kellerfalte
      };
      if (t !== 'su') pk(0.07, 0.2, 1.28, 1.4); else pk(0.06, 0.18, 1.3, 1.4);
      if (t === 'de' || t === 'sa') pk(0.1, 0.26, 0.86, 0.98);
      if (t === 'us') { wobbleLine(x, [P(0.12, 0.98), P(0.2, 0.88)], 1.3, dk2, rand); }
      // Knopfleiste / Reißverschluss vorn (Brustmitte = linker Feldrand)
      x.fillStyle = 'rgba(28,24,18,0.9)';
      const top = t === 'su' ? 1.48 : 1.46, bot = t === 'su' ? 1.3 : 0.86;
      for (let y = bot + 0.04; y < top; y += 0.085) { const [bx, by] = P(0.0, y); x.fillRect(bx - 3, by - 1, 3, 2.2); }
      x.fillStyle = dk; x.fillRect(PX(x0, 0) - 3, PY(y0, Y(top)), 2, PY(y0, Y(bot)) - PY(y0, Y(top)));
      // Kragen
      const cc = sp.collar ? rgb(sp.collar) : shade(uc, 0.78);
      x.fillStyle = css(cc); x.fillRect(x0, PY(y0, Y(1.58)), 128, PY(y0, Y(1.5)) - PY(y0, Y(1.58)));
    } else if (t === 'mod') {
      wobbleLine(x, [P(0.015, 0.9), P(0.015, 1.55)], 1.3, dk2, rand); // Reißverschluss
      x.fillStyle = css(shade(uc, 0.8), 0.6); x.fillRect(x0, PY(y0, Y(1.58)), 128, PY(y0, Y(1.51)) - PY(y0, Y(1.58)));
    } else if (t === 'civ') {
      folds(x, x0, y0, rand, 16, 0.0, 1.0, Y(0.8), Y(1.4), 14, 1.57, 0.2); // lange senkrechte Falten (Hemdrock)
      x.fillStyle = 'rgba(40,30,22,0.7)'; x.fillRect(PX(x0, 0) - 3, PY(y0, Y(1.56)), 4, PY(y0, Y(1.38)) - PY(y0, Y(1.56)));
    } else if (t === 'pris') {
      for (let i = 0; i < 5; i++) { x.fillStyle = css(shade(uc, 0.75 + rand() * 0.4), 0.7); x.fillRect(x0 + rand() * 120, y0 + rand() * 120, 6 + rand() * 8, 5 + rand() * 8); } // Flicken
    }
    // Koppeltragegestell / Hosenträger (gemalt): vorn senkrecht von der Schulter zum Koppel, hinten Y bzw. X
    if (sp.web) {
      const wc = css(rgb(sp.web)), wd = css(shade(rgb(sp.web), 0.6));
      const front = [P(0.3, 1.58), P(0.22, 1.4), P(0.14, 1.05)], back = t === 'de' ? [P(0.7, 1.58), P(0.86, 1.38), P(1.02, 1.28)] : [P(0.7, 1.58), P(0.86, 1.3), P(1.02, 1.1)];
      for (const pts of [front, back]) { wobbleLine(x, pts, 3.6, wd, rand); wobbleLine(x, pts, 2.4, wc, rand); }
      if (t === 'de') { wobbleLine(x, [P(1.02, 1.28), P(1.02, 1.03)], 5, wd, rand); wobbleLine(x, [P(1.02, 1.28), P(1.02, 1.03)], 3.6, wc, rand); }
      if (t === 'uk') { const [ax, ay] = P(0.06, 1.3), [bx, by] = P(0.2, 1.14); x.fillStyle = wd; x.fillRect(ax, ay, bx - ax, by - ay); x.fillStyle = wc; x.fillRect(ax + 1, ay + 1, bx - ax - 2, by - ay - 2); } // Bren-Taschen
    }
    // Schmutz unten, Abrieb an den Schultern
    dirt(x, x0, y0, rand, 14, 0.0, 0.3, 0.22);
    const g = x.createLinearGradient(0, PY(y0, 1), 0, PY(y0, 0.75)); g.addColorStop(0, 'rgba(255,248,230,0.10)'); g.addColorStop(1, 'rgba(255,248,230,0)');
    x.fillStyle = g; x.fillRect(x0, y0, 128, PY(y0, 0.75) - y0);
  }
  function paintLimbs(x, sp, rand) {
    const [x0, y0] = FR(2);
    const V = (y) => y / 1.6;
    base(x, x0, y0, sp.civ ? 0xdcd8cc : sp.trou, sp.trouPat || sp.pat, rand, 14, 0, 0.49);
    base(x, x0, y0, sp.civ ? 0xe0dcd2 : sp.uni, sp.pat, rand, 14, 0.51, 1);
    cloth(x, x0, y0, rand);
    // Beine (u 0..0.47: vorn -> hinten): Kniefalten hinten, Knie vorn abgewetzt/schmutzig, Bausch über den Stiefeln, Gesäß-/Schrittfalten
    folds(x, x0, y0, rand, 10, 0.25, 0.47, V(0.42), V(0.58), 6, 0.2, 0.28);
    folds(x, x0, y0, rand, 10, 0.02, 0.47, V(0.2), V(0.34), 7, 0.05, 0.25);
    folds(x, x0, y0, rand, 8, 0.02, 0.47, V(0.72), V(0.92), 9, 1.2, 0.16);
    dirt(x, x0, y0, rand, 10, V(0.44), V(0.56), 0.3, 0.02, 0.15);
    dirt(x, x0, y0, rand, 16, V(0.0), V(0.3), 0.28, 0.02, 0.47);
    if (sp.trouStyle === 'cargo') { const ax = PX(x0, 0.2), bx = PX(x0, 0.3), ay = PY(y0, V(0.78)), by = PY(y0, V(0.64)); x.fillStyle = 'rgba(30,26,18,0.35)'; x.strokeStyle = 'rgba(25,20,14,0.55)'; x.strokeRect(ax, ay, bx - ax, by - ay); x.fillRect(ax, ay + 2, bx - ax, 1.2); }
    if (sp.trouStyle === 'baggy') folds(x, x0, y0, rand, 14, 0.02, 0.47, V(0.25), V(0.9), 12, 1.45, 0.2);
    // Arme (u 0.53..1): Ellbogenfalten, Ärmelaufschlag
    folds(x, x0, y0, rand, 10, 0.55, 1.0, V(1.1), V(1.2), 6, 0.3, 0.26);
    folds(x, x0, y0, rand, 6, 0.55, 1.0, V(1.3), V(1.45), 7, 1.0, 0.16);
    x.fillStyle = 'rgba(20,16,10,0.3)'; x.fillRect(PX(x0, 0.53), PY(y0, V(0.92)), 122 * 0.47, 2);
    dirt(x, x0, y0, rand, 6, V(0.88), V(1.05), 0.2, 0.53, 1);
  }
  function paintGear(x, sp, rand) {
    const [x0, y0] = FR(1);
    if (sp.helmPat) { base(x, x0, y0, 0, sp.helmPat, rand); folds(x, x0, y0, rand, 14, 0, 1, 0, 1, 6, 0.5, 0.2); }
    else { noiseFill(x, x0, y0, [214, 212, 204], 18, rand); cloth(x, x0, y0, rand); }
    // Kratzer, Schmutz, Abrieb
    for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(${rand() < 0.6 ? '30,26,20' : '250,245,230'},${0.12 + rand() * 0.18})`; x.lineWidth = 0.8; const cx = x0 + rand() * 128, cy = y0 + rand() * 128; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + (rand() - 0.5) * 6, cy + rand() * 4); x.stroke(); }
    dirt(x, x0, y0, rand, 12, 0, 1, 0.22);
    if (sp.helmWash) { for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(60,62,56,${0.15 + rand() * 0.25})`; x.fillRect(x0 + rand() * 128, y0 + rand() * 128, 1 + rand() * 3, 3 + rand() * 7); } } // abgeplatzte Kalkfarbe
  }
  function paintFace(x, sp, rand) {
    const [x0, y0] = FR(3);
    noiseFill(x, x0, y0, [226, 220, 214], 12, rand);
    const cx = x0 + 64, Y = (v) => y0 + 128 - v * 128;
    // Gesicht nur angedeutet: Augenpartie als Schattenband, Brauen, Nasen-/Mundschatten, Bartschatten
    x.fillStyle = 'rgba(70,50,40,0.45)'; x.fillRect(cx - 20, Y(0.6), 40, 9);
    x.fillStyle = 'rgba(30,22,18,0.65)'; for (const s of [-1, 1]) x.fillRect(cx + s * 9 - 3, Y(0.555), 6, 3);
    x.fillStyle = 'rgba(90,60,48,0.35)'; x.fillRect(cx - 1.5, Y(0.5), 3, 9);
    x.fillStyle = 'rgba(80,46,40,0.45)'; x.fillRect(cx - 6, Y(0.3), 12, 2);
    if (sp.beard) { x.fillStyle = 'rgba(34,27,22,0.95)'; x.beginPath(); x.ellipse(cx, Y(0.18), 26, 17, 0, 0, PI * 2); x.fill(); x.fillRect(cx - 9, Y(0.37), 18, 3); }
    else { x.fillStyle = 'rgba(60,52,44,0.22)'; x.beginPath(); x.ellipse(cx, Y(0.22), 20, 11, 0, 0, PI * 2); x.fill(); }
    x.fillStyle = 'rgba(52,40,30,0.95)'; x.fillRect(x0, Y(1.0), 128, 128 * 0.24); x.fillRect(x0, y0, 30, 128); x.fillRect(x0 + 98, y0, 30, 128);
    dirt(x, x0, y0, rand, 6, 0.0, 1.0, 0.18);
  }
  function atlas(key, sp) {
    let t = _atlas.get(key);
    if (t) return t;
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d');
    const rand = mkRand(hashStr(key) || 11);
    paintTorso(x, sp, rand); paintGear(x, sp, rand); paintLimbs(x, sp, rand); paintFace(x, sp, rand);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
    t.userData.shared = true;
    _atlas.set(key, t);
    return t;
  }

  // ====================================================================================
  // Material: Sammelmaterial (Vertex-Farben/Rauheit) + dezenter dunkler Silhouettenrand (Fresnel) – kein zusätzlicher Draw Call
  // ====================================================================================
  const _mats = new Map();
  function material(tex) {
    let m = _mats.get(tex.uuid);
    if (m) return m;
    const KIT = getKit();
    const baseM = KIT.uberMat(tex, false);
    m = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 });
    m.onBeforeCompile = (s, r) => {
      baseM.onBeforeCompile(s, r);
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `{
          float ssNV = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
          float ssRim = pow(1.0 - ssNV, 2.2);
          outgoingLight *= 1.0 - 0.55 * ssRim;
        }
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'uberss';
    m.userData.uber = true;
    _mats.set(tex.uuid, m);
    return m;
  }

  // ====================================================================================
  // Körper (Nah- und Fernform)
  // ====================================================================================
  function buildBody(b, s, lo, jit) {
    const lk = s.look;
    b.tag = 'body';
    const torsoUV = { t: 'torso' };
    const skirtW = (p) => { if (p.y > 0.95) return [BP, 1, 0, 0]; const k = clamp((0.95 - p.y) / 0.25, 0, 1) * 0.65 * clamp(Math.abs(p.x) / 0.1, 0, 1); return [BP, 1 - k, p.x < 0 ? BTL : BTR, k]; };
    if (lo) {
      const tr = [[0.84, 0.156, 0.11], [1.42, 0.165, 0.105], [1.555, 0, 0]];
      const t = tube(tr.map(([y, rx, rz]) => ({ p: [0, y, 0], r: [rx, rz] })), 5, { ref: [1, 0, 0], phase: PI / 2 });
      b.add(t.geo, new THREE.Matrix4(), s.uniM, (p) => (p.y < 0.95 ? skirtW(p) : p.y > 1.2 ? [BC, 1, 0, 0] : [BP, 0.5, BC, 0.5]), torsoUV);
    } else {
      // Feldbluse/Jacke: Schöße unter dem Koppel, schmale Taille, Brust, abfallende Schultern
      const long = lk.tunic === 'civ' ? 0.6 : lk.tunic === 'uk' ? 0.9 : lk.tunic === 'pris' ? 0.84 : 0.8;
      const hemR = lk.tunic === 'civ' ? 0.2 : lk.tunic === 'de' || lk.tunic === 'su' ? 0.172 : 0.165;
      const tr = [[long, hemR, hemR * 0.72, 0], [Math.max(long + 0.06, 0.91), 0.16, 0.112, 0], [1.02, 0.147, 0.102, 0.005],
        [1.22, 0.158, 0.109, 0.012], [1.37, 0.166, 0.11, 0.008], [1.455, 0.152, 0.098, -0.004], [1.53, 0.075, 0.062, -0.01], [1.555, 0, 0, -0.012]];
      const w = (p) => (p.y < 0.96 ? skirtW(p) : p.y < 1.04 ? [BP, 1, 0, 0] : p.y < 1.14 ? [BP, 0.5, BC, 0.5] : [BC, 1, 0, 0]);
      const t = tube(tr.map(([y, rx, rz, zo]) => ({ p: [0, y, zo], r: [rx * (1 + (jit() - 0.5) * 0.04), rz * (1 + (jit() - 0.5) * 0.04)] })), 7, { ref: [1, 0, 0], phase: PI / 2 });
      b.add(t.geo, new THREE.Matrix4(), s.uniM, w, torsoUV);
      addT(b, [{ p: [0, 1.51, -0.012], r: 0.048, w: W1(BC) }, { p: [0, 1.6, -0.004], r: [0.044, 0.05], w: W2(BC, BH, 0.8) }], 5, s.skinM);
    }
    // ---- Beine ----
    const breeches = lk.trouStyle === 'breeches' && lk.boots === 'high';
    for (const sd of [-1, 1]) {
      const T = sd < 0 ? BTL : BTR, S = sd < 0 ? BSL : BSR, F = sd < 0 ? BFL : BFR, x = sd * HIP_X;
      const legUV = { t: 'leg', cx: x };
      const bootM = s.bootM;
      const high = lk.boots === 'high';
      if (lo) {
        addT(b, [{ p: [x, 0.96, 0], r: 0.078, w: W2(BP, T, 0.6) }, { p: [x, KNEE_Y, 0.008], r: 0.058, w: W2(T, S, 0.5) }], 3, s.trouM, { phase: PI / 2 }, legUV);
        addT(b, [{ p: [x, KNEE_Y, 0.008], r: 0.058, w: W2(T, S, 0.5) }, { p: [x, 0.05, 0.03], r: [0.05, 0.07], w: W2(S, F, 0.5) }], 3, high ? bootM : lk.boots === 'sandal' ? s.trouM : s.gaitM || s.trouM, { phase: PI / 2 }, legUV);
        continue;
      }
      const bag = lk.trouStyle === 'baggy' ? 1.18 : 1;
      const rings = [[0.97, 0.084, W2(BP, T, 0.5)], [0.8, breeches ? 0.094 : 0.08 * bag, W1(T)], [0.6, breeches ? 0.072 : 0.066 * bag, W2(T, S, 0.1)], [KNEE_Y, 0.058 * bag, W2(T, S, 0.5)],
        [high ? 0.32 : 0.16, high ? 0.05 : 0.052 * bag, W1(S)]];
      const lr = rings.map(([y, r, w]) => ({ p: [x + sd * (y > 0.9 ? 0 : 0.004) + (breeches && y > 0.7 && y < 0.9 ? sd * 0.012 : 0), y, y < 0.6 ? 0.008 : 0], r: [r * (1 + (jit() - 0.5) * 0.06), r * 1.06], w }));
      addT(b, lr, 6, s.trouM, { ref: [1, 0, 0] }, legUV);
      // Schuhwerk
      if (lk.boots === 'sandal') {
        addT(b, [{ p: [x, 0.035, -0.075], r: 0 }, { p: [x, 0.045, -0.04], r: [0.04, 0.042] }, { p: [x, 0.04, 0.1], r: [0.042, 0.03] }, { p: [x, 0.025, 0.19], r: 0 }].map((r) => ({ ...r, w: W1(F) })), 4, s.skinM);
        addT(b, [{ p: [x, 0.08, 0.0], r: [0.046, 0.05], w: W1(S) }, { p: [x, 0.2, 0.004], r: [0.052, 0.056], w: W1(S) }], 5, s.trouM, { capStart: true }, legUV); // Hosenbein-Ende
        b.add(boxGeo(0.09, 0.014, 0.27), mtx(x, 0.007, 0.06), s.bootM, W1(F));
      } else {
        if (high) addT(b, [{ p: [x, 0.07, -0.01], r: [0.052, 0.058], w: W2(F, S, 0.3) }, { p: [x, 0.24, 0.0], r: [0.05, 0.054], w: W1(S) }, { p: [x, 0.42, 0.006], r: [0.06, 0.063], w: W2(S, T, 0.05) }], 5, bootM);
        else addT(b, [{ p: [x, 0.06, -0.012], r: [0.05, 0.056], w: W2(F, S, 0.3) }, { p: [x, 0.16, 0.0], r: [0.05, 0.054], w: W1(S) }], 5, bootM, { capEnd: !lk.gaiters && lk.trouStyle !== 'cargo' });
        addT(b, [{ p: [x, 0.04, -0.085], r: 0 }, { p: [x, 0.05, -0.04], r: [0.046, 0.05] }, { p: [x, 0.044, 0.11], r: [0.045, 0.042] }, { p: [x, 0.022, 0.205], r: 0 }].map((r) => ({ ...r, w: W1(F) })), 4, bootM);
        if (lk.gaiters) addT(b, [{ p: [x, 0.09, 0.006], r: [0.056, 0.061], w: W1(S) }, { p: [x, 0.29, 0.008], r: [0.058, 0.062], w: W1(S) }], 6, s.gaitM);
        else if (lk.trouStyle === 'cargo') addT(b, [{ p: [x, 0.14, 0.004], r: [0.058, 0.062], w: W1(S) }, { p: [x, 0.22, 0.006], r: [0.062, 0.066], w: W1(S) }], 6, s.trouM, {}, legUV); // Hosenbausch
      }
    }
    // ---- Arme + Hände ----
    for (const sd of [-1, 1]) {
      const A = sd < 0 ? BAL : BAR, F = sd < 0 ? BFAL : BFAR, x = sd * SH_X;
      const armUV = { t: 'arm', cx: x };
      if (lo) {
        addT(b, [{ p: [x - sd * 0.01, SH_Y + 0.035, SH_Z], r: 0.05, w: W1(A) }, { p: [x, EL_Y, SH_Z], r: 0.043, w: W2(A, F, 0.5) }, { p: [x, PALM_Y + 0.01, SH_Z], r: 0.032, w: W1(F) }], 3, s.uniM, { phase: PI / 2 }, armUV);
        continue;
      }
      const rings = [[SH_Y + 0.05, 0, W1(A)], [SH_Y + 0.012, 0.054, W1(A)], [EL_Y, 0.045, W2(A, F, 0.5)], [WR_Y + 0.05, 0.039, W1(F)], [WR_Y + 0.005, 0.041, W1(F)]];
      addT(b, rings.map(([y, r, w]) => ({ p: [x + (y > SH_Y ? -sd * 0.012 : 0), y, SH_Z], r: [r * (1 + (jit() - 0.5) * 0.06), r * 1.05], w })), 5, s.uniM, {}, armUV);
      b.add(ellipsoid(0.028, 0.054, 0.042, 4, 2), mtx(x, PALM_Y + 0.02, SH_Z + 0.006), s.gloveM || s.skinM, W1(F));
    }
    // ---- Kopf ----
    const hz = 0.012;
    b.tag = 'face';
    if (lo) b.add(ellipsoid(0.078, 0.112, 0.094, 4, 2), mtx(0, 1.695, hz), s.faceM, W1(BH), 'face');
    else {
      const hp = [[1.588, 0, 0, 0.05], [1.61, 0.048, 0.062, 0.034], [1.665, 0.071, 0.092, 0.014], [1.75, 0.076, 0.096, 0.002], [1.818, 0, 0, 0]];
      const t = tube(hp.map(([y, rx, rz, zo]) => ({ p: [0, y, hz + zo], r: [rx, rz], w: W1(BH) })), 6, { ref: [1, 0, 0], phase: PI / 2 });
      b.add(t.geo, new THREE.Matrix4(), s.faceM, BH, 'face');
      b.add(new THREE.TetrahedronGeometry(0.016, 0), mtx(0, 1.69, hz + 0.098, -0.5, PI / 4, 0, 0.8, 1.6, 0.9), s.skinM, BH);
    }
    b.tag = 'body';
  }

  // ====================================================================================
  // Kopfbedeckungen – die Silhouette je Fraktion
  // ====================================================================================
  function buildHeadgear(b, s, lo) {
    const lk = s.look, kind = s.helmet;
    b.tag = 'helmet';
    const H = new Parts(b, BH);
    const seg = lo ? 5 : 7, hz = 0.012;
    const helmM = s.helmM;
    const prof = (p, keep) => H.lathe(lo ? (keep ? keep.map((i) => p[i]) : [p[0], p[Math.floor(p.length / 2)], p[p.length - 1]]) : p, seg, helmM, 0, 0, hz);
    const bent = (p, f) => { const t = lathe(p, seg); const P = t.geo.attributes.position; for (let i = 0; i < P.count; i++) f(P, i); t.geo.computeVertexNormals(); b.add(t.geo, mtx(0, 0, hz), helmM, BH); };
    switch (kind) {
      case 'modern': { // hoch geschnittener Gefechtshelm mit Bezug, Ohren frei, NVG-Halterung
        const p = [[1.67, 0.114, 0.13], [1.72, 0.12, 0.136], [1.79, 0.11, 0.126], [1.84, 0.072, 0.084], [1.862, 0, 0]];
        bent(lo ? [p[0], p[2], p[4]] : p, (P, i) => { const y = P.getY(i), z = P.getZ(i); if (y < 1.73 && z > 0) P.setY(i, y + z * 0.7); });
        if (!lo) { if (lk.goggles) H.tube([{ p: [-0.1, 1.775, hz + 0.07], r: 0.011 }, { p: [0, 1.795, hz + 0.13], r: 0.015 }, { p: [0.1, 1.775, hz + 0.07], r: 0.011 }], 4, s.darkM); }
        break;
      }
      case 'm1': // US M1: runder tiefer Topf, gerade umlaufende Krempe
        prof([[1.69, 0.15, 0.162], [1.703, 0.142, 0.154], [1.715, 0.126, 0.138], [1.78, 0.122, 0.134], [1.835, 0.094, 0.104], [1.872, 0, 0]], [0, 3, 5]);
        if (!lo) H.box(0.01, 0.08, 0.01, s.webM, 0.115, 1.65, hz + 0.03, 0, 0, 0.3);
        break;
      case 'brodie': // britischer Brodie: flache Schüssel, breite flache Krempe
        prof([[1.758, 0.205, 0.218], [1.768, 0.2, 0.213], [1.776, 0.118, 0.128], [1.815, 0.11, 0.12], [1.85, 0.068, 0.074], [1.862, 0, 0]], [0, 2, 5]);
        break;
      case 'm35': { // Stahlhelm M35 (ohne Abzeichen): Kuppel, kurzer Schirm, ausgestellter Nackenschirm
        const p = [[1.655, 0.148, 0.16], [1.675, 0.137, 0.15], [1.715, 0.125, 0.138], [1.78, 0.122, 0.134], [1.835, 0.092, 0.102], [1.868, 0, 0]];
        bent(lo ? [p[0], p[3], p[5]] : p, (P, i) => { const y = P.getY(i), z = P.getZ(i); if (y < 1.7 && z > 0.02) P.setY(i, y + Math.min(0.085, z * 0.6)); });
        break;
      }
      case 'ssh40': case 'ssh68': // sowjetischer Stahlhelm: hohe runde Kuppel, kurz ausgestellter Rand
        prof([[1.692, 0.138, 0.15], [1.705, 0.131, 0.143], [1.745, 0.124, 0.136], [1.8, 0.11, 0.122], [1.845, 0.072, 0.08], [1.872, 0, 0]], [0, 3, 5]);
        if (lk.star && !lo) b.add(new THREE.CircleGeometry(0.026, 5), mtx(0, 1.775, hz + 0.134, -0.25, 0, PI / 2), s.starM, BH);
        break;
      case 'para':
        prof([[1.665, 0.12, 0.132], [1.725, 0.125, 0.138], [1.795, 0.11, 0.123], [1.845, 0.07, 0.078], [1.866, 0, 0]], [0, 2, 4]);
        break;
      case 'pilotka': // Feldmütze (Schiffchen)
        H.tube([{ p: [0, 1.79, hz - 0.12], r: 0 }, { p: [0, 1.795, hz - 0.09], r: [0.06, 0.042] }, { p: [0, 1.806, hz], r: [0.074, 0.048] }, { p: [0, 1.8, hz + 0.09], r: [0.06, 0.042] }, { p: [0, 1.79, hz + 0.12], r: 0 }], lo ? 4 : 6, helmM, { ref: [1, 0, 0] });
        break;
      case 'cap': case 'peaked': {
        const big = kind === 'peaked';
        prof([[1.75, 0.09, 0.106], [1.8, 0.098, 0.116], [1.835, big ? 0.128 : 0.096, big ? 0.14 : 0.11], [1.85, big ? 0.128 : 0.088, big ? 0.14 : 0.098], [1.856, 0, 0]], [0, 2, 4]);
        if (!lo) H.tube([{ p: [0, 1.785, hz + 0.105], r: [big ? 0.1 : 0.07, 0.01] }, { p: [0, 1.772, hz + 0.16], r: [big ? 0.082 : 0.06, 0.006] }], 5, big ? s.darkM : helmM, { ref: [1, 0, 0], capStart: true, capEnd: true });
        break;
      }
      case 'patrol':
        prof([[1.74, 0.088, 0.106], [1.8, 0.094, 0.112], [1.84, 0.08, 0.096], [1.852, 0, 0]], [0, 1, 3]);
        if (!lo) H.tube([{ p: [0, 1.765, hz + 0.1], r: [0.07, 0.008] }, { p: [0, 1.76, hz + 0.16], r: [0.06, 0.006] }], 5, helmM, { ref: [1, 0, 0], capStart: true, capEnd: true });
        break;
      case 'boonie': case 'panama':
        prof([[1.722, 0.172, 0.182], [1.738, 0.15, 0.16], [1.752, 0.096, 0.112], [1.81, 0.094, 0.11], [1.85, 0, 0]], [0, 3, 4]);
        break;
      case 'beret':
        b.add(ellipsoid(0.112, 0.034, 0.118, lo ? 5 : 8, lo ? 2 : 3), mtx(0.02, 1.81, hz - 0.005, 0, 0, -0.22), s.beretM, BH);
        break;
      case 'ushanka':
        prof([[1.7, 0.118, 0.128], [1.76, 0.126, 0.136], [1.84, 0.114, 0.124], [1.88, 0, 0]], [0, 2, 3]);
        if (!lo) for (const sd of [-1, 1]) H.box(0.03, 0.1, 0.11, helmM, sd * 0.112, 1.69, hz - 0.01, 0, 0, sd * 0.1);
        break;
      case 'tanker':
        prof([[1.64, 0.098, 0.11], [1.7, 0.104, 0.118], [1.77, 0.1, 0.114], [1.83, 0.072, 0.084], [1.857, 0, 0]], [0, 2, 4]);
        break;
      case 'turban': // gewickeltes Tuch (neutral, ohne Symbole)
        prof([[1.74, 0.104, 0.12], [1.775, 0.132, 0.145], [1.83, 0.136, 0.148], [1.885, 0.078, 0.088], [1.9, 0, 0]], [0, 2, 4]);
        if (!lo) H.box(0.055, 0.18, 0.018, helmM, 0.03, 1.67, hz - 0.13, 0.15, 0, 0.05);
        break;
      case 'pakol':
        prof([[1.765, 0.11, 0.12], [1.79, 0.126, 0.138], [1.835, 0.13, 0.142], [1.865, 0.122, 0.134], [1.878, 0, 0]], [0, 2, 4]);
        break;
      default: break;
    }
    b.tag = 'body';
  }

  // ====================================================================================
  // Ausrüstung (Koppel, Taschen, Gepäck, Kennzeichnung, Rollen)
  // ====================================================================================
  function buildGear(b, s, lo) {
    const lk = s.look, C = new Parts(b, BC), Pv = new Parts(b, BP), r = s.role, v = lk.vest;
    b.tag = 'gear';
    if (lo) {
      // Fernform: nur Gepäck-Silhouette (Rückseite), Kennzeichnung über eine kleine Binde
      const big = r.engineer || r.radio || r.ew || r.spool || r.medic || lk.pack === 'ruck' || lk.pack === 'assault' || lk.pack === 'ww2' || lk.pack === 'ww2de';
      if (big || lk.pack === 'roll') { const g = boxGeo(0.28, 0.3, 0.12); b.add(g, mtx(0, 1.27, -0.17), lk.pack === 'roll' && !big ? s.packM : r.medic ? s.medPackM : s.packM, W1(BC)); }
      b.tag = 'iff';
      const band = (sd, m) => b.add(tube([{ p: [sd * SH_X, SH_Y - 0.09, SH_Z], r: 0.06 }, { p: [sd * SH_X, SH_Y - 0.16, SH_Z], r: 0.058 }], 3).geo, new THREE.Matrix4(), m, sd < 0 ? BAL : BAR);
      if (lk.iff === 'ua') band(1, mat(0xd8b41c, 0.7));
      else if (s.iffRU) band(1, mat(0xd2d2cc, 0.7));
      else if (r.medic) band(-1, mat(0xe4e4de, 0.7));
      b.tag = 'body';
      return;
    }
    if (v === 'plate') {
      addT(b, [{ p: [0, 1.08, 0.012], r: [0.178, 0.124], w: W1(BC) }, { p: [0, 1.27, 0.016], r: [0.188, 0.13], w: W1(BC) }, { p: [0, 1.43, 0.008], r: [0.182, 0.118], w: W1(BC) }], 7, s.vestM);
      C.box(0.24, 0.1, 0.05, s.pouchM, 0, 1.16, 0.14);
      if (lk.radio !== false) C.box(0.06, 0.13, 0.04, s.darkM, -0.12, 1.32, -0.13).cyl(0.004, 0.006, 0.32, s.darkM, -0.14, 1.56, -0.14, 0.1, 0, 0.1, 3);
    } else if (v === 'lifchik' || v === 'chestrig') {
      C.box(0.32, 0.19, 0.055, s.vestM, 0, 1.23, 0.12, -0.06);
      for (let i = -1; i <= 1; i++) C.box(0.08, 0.12, 0.035, s.pouchM, i * 0.095, 1.2, 0.155, -0.06);
    } else if (v === 'bandolier') {
      C.tube([{ p: [-0.16, 1.47, -0.02], r: [0.028, 0.018] }, { p: [-0.02, 1.32, 0.125], r: [0.028, 0.018] }, { p: [0.14, 1.08, 0.115], r: [0.028, 0.018] }, { p: [0.16, 0.98, 0.0], r: [0.028, 0.018] }], 4, s.vestM);
    } else if (v && v.startsWith('ww2')) {
      // Koppel (Leder/Gurtband) knapp über der Bluse
      addT(b, [{ p: [0, 0.985, 0.004], r: [0.157, 0.111], w: W1(BP) }, { p: [0, 1.035, 0.006], r: [0.155, 0.109], w: W1(BP) }], 8, s.beltM);
      if (v === 'ww2de') { // Patronentaschen (je 3 Fächer), Brotbeutel+Feldflasche, Spaten, Gasmaskenbüchse
        for (const sd of [-1, 1]) Pv.box(0.11, 0.06, 0.034, s.beltM, sd * 0.085, 1.0, 0.112, 0, sd * 0.3, 0);
        Pv.box(0.15, 0.13, 0.05, s.packM, 0.13, 0.93, -0.08, 0, 0.5, 0);
        Pv.box(0.1, 0.16, 0.03, s.darkM, -0.13, 0.92, -0.09, 0, -0.5, 0.1);
        Pv.cyl(0.048, 0.048, 0.24, s.canM, 0.02, 0.93, -0.15, 0, 0, 0.15, 6);
      } else if (v === 'ww2us') { for (const sd of [-1, 1]) Pv.box(0.12, 0.06, 0.03, s.pouchM, sd * 0.1, 1.0, 0.104, 0, sd * 0.3, 0); Pv.cyl(0.04, 0.04, 0.12, s.canM, 0.15, 0.95, -0.07, 0, 0, 0, 5); }
      else if (v === 'ww2uk') { Pv.cyl(0.04, 0.04, 0.12, s.canM, -0.15, 0.95, -0.07, 0, 0, 0, 5); }
      else if (v === 'ww2su') { for (const sd of [-1, 1]) Pv.box(0.075, 0.065, 0.035, s.pouchM, sd * 0.095, 1.01, 0.112, 0, sd * 0.25, 0); Pv.box(0.14, 0.12, 0.05, s.pouchM, -0.13, 0.94, -0.07, 0, -0.5, 0); }
    }
    // Rücken
    const pk = (r.engineer || r.radio || r.ew || r.spool || r.medic || r.ied) ? 'none' : lk.pack; // Rollen-Gepäck ersetzt den Rucksack
    if (pk === 'assault') C.box(0.28, 0.3, 0.11, s.packM, 0, 1.28, -0.17);
    else if (pk === 'ruck') { C.box(0.3, 0.34, 0.15, s.packM, 0, 1.25, -0.19); C.box(0.26, 0.1, 0.05, s.packM, 0, 1.15, -0.28); }
    else if (pk === 'ww2') { C.box(0.26, 0.22, 0.09, s.packM, 0, 1.33, -0.16); C.cyl(0.035, 0.035, 0.26, s.blanketM, 0, 1.47, -0.15, 0, 0, PI / 2, 5); }
    else if (pk === 'ww2de') { C.box(0.22, 0.16, 0.07, s.packM, 0, 1.33, -0.15); C.tube([{ p: [-0.13, 1.45, -0.13], r: 0.028 }, { p: [0, 1.49, -0.15], r: 0.03 }, { p: [0.13, 1.45, -0.13], r: 0.028 }], 5, s.blanketM, { capStart: true, capEnd: true }); }
    else if (pk === 'roll') { // Mantelrolle über die linke Schulter (sowjetisch) + Brotbeutel
      const U = new THREE.Vector3(-0.42, 1, 0).normalize().multiplyScalar(0.33), R = [];
      for (let i = 0; i <= 8; i++) { const a = (i / 8) * PI * 2 + 0.3; R.push({ p: [U.x * Math.cos(a), 1.2 + U.y * Math.cos(a), 0.158 * Math.sin(a)], r: 0.042 }); }
      b.add(tube(R, 4, {}).geo, new THREE.Matrix4(), s.blanketM, BC);
    }
    // Kennzeichnung (Armbinden)
    b.tag = 'iff';
    const band = (sd, col) => b.add(tube([{ p: [sd * SH_X, SH_Y - 0.09, SH_Z], r: 0.058 }, { p: [sd * SH_X, SH_Y - 0.165, SH_Z], r: 0.056 }], 5).geo, new THREE.Matrix4(), mat(col, 0.7, 0, 0, 2), sd < 0 ? BAL : BAR);
    if (lk.iff === 'ua') { band(1, 0xd8b41c); band(-1, 0x2c5fa8); }
    if (s.iffRU) { band(1, 0xd2d2cc); band(-1, 0xd2d2cc); }
    if (r.medic) band(-1, 0xe4e4de); // neutrale weiße Armbinde (ohne Symbol)
    b.tag = 'gear';
    // Rollen
    if (r.medic) { for (const sd of [-1, 1]) Pv.box(0.09, 0.12, 0.08, s.medPackM, sd * 0.18, 0.97, 0.02); C.box(0.28, 0.28, 0.12, s.medPackM, 0, 1.28, -0.19); }
    if (r.engineer) { C.box(0.3, 0.34, 0.15, s.packM, 0, 1.24, -0.21); C.cyl(0.014, 0.014, 0.6, s.woodM, 0.12, 1.25, -0.3, 0, 0, 0.12, 4); C.box(0.14, 0.17, 0.02, s.darkM, 0.16, 0.93, -0.3, 0, 0, 0.12); }
    if (r.detector) { C.cyl(0.011, 0.011, 1.05, s.darkM, -0.15, 1.2, -0.29, 0, 0, -0.2, 4); C.cyl(0.095, 0.095, 0.02, s.darkM, -0.03, 0.67, -0.3, 0, 0, -0.2, 8); }
    if (r.officer) { Pv.box(0.15, 0.11, 0.03, s.beltM, -0.16, 0.94, 0.07, 0, 0.4, 0); Pv.box(0.05, 0.1, 0.065, s.beltM, 0.165, 0.97, 0.04); }
    if (r.radio) C.box(0.23, 0.28, 0.11, s.darkM, 0, 1.3, -0.19).cyl(0.005, 0.007, 1.05, s.darkM, 0.08, 1.92, -0.21, 0.05, 0, 0.05, 3);
    if (r.ew) { C.box(0.28, 0.4, 0.15, s.darkM, 0, 1.31, -0.21); C.cyl(0.006, 0.008, 0.75, s.darkM, -0.09, 1.8, -0.23, 0.1, 0, 0.1, 3).cyl(0.006, 0.008, 0.6, s.darkM, 0.09, 1.74, -0.23, 0.05, 0, -0.15, 3); C.box(0.38, 0.05, 0.022, mat(0xc87020, 0.7, 0, 0, 2), 0, 1.44, 0.13); }
    if (r.spool) { C.box(0.3, 0.34, 0.16, s.packM, 0, 1.28, -0.21); C.cyl(0.11, 0.11, 0.13, mat(0xb8742a, 0.6, 0.1, 0, 2), 0, 1.32, -0.33, PI / 2, 0, 0, 8); }
    if (r.mortar) C.cyl(0.16, 0.16, 0.03, s.darkM, 0, 1.25, -0.23, PI / 2, 0, 0, 6);
    if (r.ied) { C.box(0.28, 0.24, 0.13, mat(0x7c6c50, 0.95, 0, 0.6, 1), 0, 1.24, -0.19); C.cyl(0.045, 0.045, 0.11, s.darkM, 0.1, 1.05, -0.27, PI / 2, 0, 0, 6); }
    if (r.slungRifle) { const k = new Parts(b, BC, mtx(0.05, 1.25, -0.19, 0, 0, 0.6)); k.box(0.035, 0.06, 0.72, s.darkM, 0, 0, 0, PI / 2 - 0.05, 0, 0); }
    if (lk.patu) C.tube([{ p: [-0.19, 1.42, -0.06], r: [0.048, 0.032] }, { p: [-0.06, 1.5, -0.02], r: [0.058, 0.038] }, { p: [0.1, 1.48, 0.02], r: [0.058, 0.038] }, { p: [0.21, 1.25, 0.04], r: [0.048, 0.032] }], 4, s.patuM, { capStart: true, capEnd: true });
    b.tag = 'body';
  }

  // ====================================================================================
  // Ausprägung -> Geometrie + Atlas + Material
  // ====================================================================================
  const _protos = new Map();
  function makeProto(o) {
    const key = JSON.stringify(o);
    let pr = _protos.get(key);
    if (pr) return pr;
    const lk = Object.assign({}, L[o.look] || L.UA, o.lookOver || {});
    const h = hashStr(key);
    const role = o.role || {};
    let uni = lk.uni, trou = lk.trou || lk.uni, headCol = lk.helmCol;
    if (lk.civ) { uni = CIV_SHIRT[(o.variant ?? h) % CIV_SHIRT.length]; trou = CIV_TROU[((o.variant ?? h) >> 3) % CIV_TROU.length]; }
    const helmet = o.helmet || lk.helmet;
    if (helmet === 'turban') headCol = TURBAN[((o.variant ?? h) >> 5) % TURBAN.length];
    else if (helmet === 'pakol') headCol = PAKOL[((o.variant ?? h) >> 5) % PAKOL.length];
    else if (helmet === 'panama' || helmet === 'boonie' || helmet === 'patrol') headCol = lk.pat ? 0xffffff : (lk.uni || 0x6e6a52);
    else if (helmet === 'peaked') headCol = lk.winterSuit ? 0x55594c : (o.capCol || lk.capCol || lk.uni || 0x55583e);
    else if (helmet === 'tanker') headCol = o.look === 'RU' || o.look === 'SA' || o.look === 'SU' ? 0x3f3f32 : 0x4f4a38;
    else if (helmet === 'pilotka') headCol = lk.winterSuit ? 0x6b6549 : lk.uni;
    else if (helmet === 'ushanka') headCol = 0x50493d;
    const patTex = !!lk.pat;
    const capTex = (helmet === 'modern' || ((helmet === 'panama' || helmet === 'boonie' || helmet === 'patrol') && lk.helmPat));
    const sp = { uni, trou, pat: lk.pat, trouPat: lk.trouPat, helmPat: capTex ? lk.helmPat : null, tunic: lk.tunic, trouStyle: lk.trouStyle, civ: !!lk.civ, collar: lk.collar, beard: lk.beard, helmWash: lk.helmWash && helmet === 'm35',
      web: lk.webCol && !lk.winterSuit ? lk.webCol : lk.webCol && lk.winterSuit ? (o.look === 'DE' ? 0x1f1c19 : lk.webCol) : null };
    const atlasKey = `ss|${o.look}|${JSON.stringify(sp)}`;
    const tex = atlas(atlasKey, sp);
    const metalHelm = ['m1', 'brodie', 'm35', 'ssh40', 'ssh68', 'para'].includes(helmet);
    const s = {
      look: lk, role, helmet,
      uniM: mat(lk.civ ? uni : 0xffffff, 0.95, 0, 1, 0), trouM: mat(lk.civ ? trou : 0xffffff, 0.95, 0, 1, 2),
      skinM: mat(lk.skin, 0.72, 0, 0, 2), faceM: mat(lk.skin, 0.7, 0, 1, 3),
      bootM: mat(lk.bootCol, 0.7, 0.05, 0.35, 1), gloveM: lk.gloves ? mat(lk.gloves, 0.85, 0, 0.5, 1) : null,
      gaitM: lk.gaiters ? mat(lk.winterSuit ? 0x9c9a8e : lk.gaiters, 0.95, 0, 0.7, 1) : null,
      helmM: capTex ? mat(0xffffff, 0.9, 0, 1, 1) : mat(headCol || 0x4d5240, metalHelm ? 0.58 : 0.95, metalHelm ? 0.18 : 0, 0.55, 1),
      beretM: mat(o.beretCol || lk.beretCol || 0x6a1c25, 0.95, 0, 0.6, 1),
      vestM: mat(lk.vestCol || 0x55553f, 0.9, 0, 0.7, 1), pouchM: mat(lk.pouchCol || 0x55553f, 0.9, 0, 0.7, 1),
      webM: mat(lk.webCol || lk.vestCol || 0x7f765a, 0.9, 0, 0.6, 1), beltM: mat(lk.beltCol || lk.webCol || 0x5f5240, 0.75, 0, 0.5, 1),
      packM: mat(lk.packCol || 0x55553f, 0.92, 0, 0.7, 1), blanketM: mat(lk.winterSuit ? 0x5d5a4c : 0x5f594a, 0.97, 0, 0.8, 1),
      darkM: mat(0x22231f, 0.6, 0.2, 0, 1), woodM: mat(0x6a5034, 0.85, 0, 0, 1), canM: mat(o.look === 'DE' ? 0x40453c : 0x4f523a, 0.6, 0.25, 0.4, 1),
      medPackM: mat(0xc8c4b6, 0.9, 0, 0.6, 1), starM: mat(0x9c1a1c, 0.6, 0, 0, 1), patuM: mat(PATU[h % PATU.length], 0.95, 0, 0.8, 1),
      iffRU: !!o.iffRU,
    };
    const wd = weaponDef(o.weapon || lk.rifle, s);
    // Trageweise wie im Original: Gewehr/MPi schräg vor dem Körper (rechte Hand an der Hüfte, Mündung vor der linken Schulter)
    if (wd.style === 'rifle') {
      const dir = new THREE.Vector3(-0.45, 0.78, 0.22).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), want = new THREE.Vector3(0, 0, 1).addScaledVector(dir, -dir.z).normalize();
      const roll = Math.atan2(new THREE.Vector3().crossVectors(up, want).dot(dir), up.dot(want));
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll));
      wd.ready = { q, p: new THREE.Vector3(0.12, 1.02, 0.17) };
    }
    const build = (lo) => {
      const b = new SB();
      const jit = mkRand((h % 100000) + 17);
      const parts = {}; let t0 = 0; const mark = (k) => { parts[k] = b.tris - t0; t0 = b.tris; };
      buildBody(b, s, lo, jit); mark('body');
      buildHeadgear(b, s, lo); mark('head');
      buildGear(b, s, lo); mark('gear');
      b.tag = 'weapon'; buildWeapon(b, wd, lo); mark('weapon');
      b.tag = 'prop';
      if (role.binoc && !lo) { const G = new Parts(b, BPR), bm = mat(0x24262a, 0.5, 0.3); for (const sd of [-1, 1]) G.zc(0.027, 0.13, bm, sd * 0.035, 0, -0.05, 5); } // Fernglas (schlanker als V4)
      mark('prop');
      b.bakeAO({ brim: ['m35', 'm1', 'brodie', 'ssh40', 'ssh68', 'modern', 'boonie', 'panama', 'peaked'].includes(helmet) ? 1.71 : 1.76 });
      const g = b.build(); g.userData.parts = parts; return g;
    };
    pr = { near: build(false), far: build(true), tex, wd, key, scale: (o.scale || 1.45) * 0.96, mat: material(tex) };
    _protos.set(key, pr);
    return pr;
  }
  return { makeProto, WINTER, L };
}

// Atmosphäre (V4-FOG): Höhen-/Distanznebel, Nebelfarbe aus Licht/Tageszeit, Bodennebel-Schwaden
//
// 1. Globaler Nebel-Shader (ersetzt die three.js-Chunks fog_*; gilt für alle eingebauten Materialien mit fog = true,
//    keine zusätzlichen Draw Calls):
//      - Dunst: exponentiell mit der Distanz (linear + quadratisch → Nahbereich klar, Horizont voll im Dunst)
//      - Bodennebel: Höhennebel, Dichte ∝ exp(-(y - y0) / H), analytisch entlang des Sichtstrahls integriert → dichter in
//        Senken und über Wasser, dünnt nach oben aus; die Kamera schaut von oben durch klare Luft auf die Schicht.
//        Driftendes Rauschen erzeugt Schwaden mit Lücken; Obergrenze im Nahbereich, damit Einheiten lesbar bleiben.
//      - Vorwärtsstreuung zur Sonne (warmer Schein bei tiefer Sonne)
//    Parameter in HF: einfache Objekte {x,y,z,w} – cloneUniforms() übernimmt sie per Referenz, damit wirken Änderungen
//    sofort in allen Materialien (kein Uniform-Abgleich je Material nötig).
// 2. Atmosphere (je Renderer): leitet pro Bild die Nebelfarbe aus Sonne/Himmelslicht ab (Morgengrauen warm, Mittag
//    bläulich-grau, Nacht dunkelblau – nie reinweiß), setzt Dunst/Bodennebel-Parameter, Horizontfarbe des Himmels.
// 3. FogBanks: an das Gelände geschmiegte, halbtransparente Nebelschwaden (eine Gittermatte mit 1–2 Lagen als
//    InstancedMesh = 1 Draw Call), Rausch-Textur mit Lücken, treibt langsam im Wind; nur bei Bodennebel sichtbar.
//
// Steuerung: renderer.atmo.ground (0..1 Bodennebel-Stärke), renderer.atmo.y0 (Bezugshöhe Talboden), scene.fog.density
// (Dunst, wie bisher aus mission.env.fogDensity / Wetter). Spielwirkung (Sichtweite) bleibt davon unberührt.
import * as THREE from 'three';
import { fowUniforms } from './fow.js';

export const HF = {
  p0: { x: 0, y: 10, z: 0, w: 0 },          // Bodennebel-Dichte je m (bei y0), Schichtdicke H (m), Bezugshöhe y0, Zeit (s)
  p1: { x: 0.0008, y: 0.0019, z: 0.85, w: 0.6 }, // Dunst linear, Dunst quadratisch, Schwaden-Anteil, Obergrenze Bodennebel nah
  p2: { x: 0, y: 1, z: 0, w: 0 },           // Sonnenrichtung (xyz), Wind-Drift-Winkel (w, rad)
  p3: { x: 0, y: 0, z: 0, w: 0 },           // Streulichtfarbe zur Sonne (linear, rgb), Bodennebel-Aufhellung (w)
};

const FOG_PARS_VERTEX = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vHFogW;
#endif`;
const FOG_VERTEX = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vHFogW = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix);
#endif`;
const FOG_PARS_FRAGMENT = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vHFogW;
  uniform vec4 uHF0, uHF1, uHF2, uHF3;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  float hfHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float hfNoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hfHash(i), hfHash(i + vec2(1.0, 0.0)), u.x), mix(hfHash(i + vec2(0.0, 1.0)), hfHash(i + vec2(1.0, 1.0)), u.x), u.y); }
#endif`;
const FOG_FRAGMENT = `
#ifdef USE_FOG
  {
    vec3 hfC = fogColor;
    vec3 hfR = vHFogW - cameraPosition;
    float hfL = length(hfR);
    // Dunst (Distanz)
    float hfTH = uHF1.x * hfL + uHF1.y * uHF1.y * hfL * hfL;
    // Bodennebel (Höhe): Mittelwert von exp(-max(y,0)/H) entlang des Strahls (unter y0 volle Dichte)
    float hfG = 0.0;
    if (uHF0.x > 0.0) {
      float H = max(uHF0.y, 1.0);
      float ya = cameraPosition.y - uHF0.z, yb = vHFogW.y - uHF0.z;
      float lo = min(ya, yb), hi = max(ya, yb), dy = hi - lo;
      float lo0 = max(lo, 0.0), hi0 = max(hi, 0.0);
      float avg = dy > 0.05 ? (clamp(-lo, 0.0, dy) + H * (exp(-lo0 / H) - exp(-hi0 / H))) / dy : exp(-lo0 / H);
      // Schwaden: zwei driftende Rauschlagen → Lücken und dichtere Bänke
      vec2 wd = vec2(cos(uHF2.w), sin(uHF2.w));
      vec2 q = vHFogW.xz * 0.0105 - wd * uHF0.w * 0.012;
      float n = hfNoise(q) * 0.62 + hfNoise(q * 2.7 + vec2(5.2, 1.3) - wd.yx * uHF0.w * 0.01) * 0.38;
      float pf = mix(1.0, smoothstep(0.24, 0.8, n) * 1.85 + 0.06, uHF1.z);
      float tG = uHF0.x * hfL * avg * pf;
      hfG = min(1.0 - exp(-tG), mix(uHF1.w, 1.0, smoothstep(240.0, 760.0, hfL)));
      hfC *= 1.0 + uHF3.w * (pf - 1.0) * 0.12;
    }
    float fogFactor = 1.0 - (1.0 - hfG) * exp(-hfTH);
    // Vorwärtsstreuung zur Sonne
    float mu = max(dot(hfR / max(hfL, 1e-3), uHF2.xyz), 0.0);
    hfC += uHF3.rgb * (mu * mu * mu);
  #ifdef FOW_GRADE
    if (uFowEnabled > 0.5) hfC *= mix(0.62, 1.0, fowK);
  #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, hfC, fogFactor);
  }
#endif`;

// Einmalig beim Import: Chunks ersetzen, Uniforms in alle ShaderLib-Einträge mit Nebel einhängen (vor dem ersten Kompilieren)
const HF_UNIFORMS = { uHF0: { value: HF.p0 }, uHF1: { value: HF.p1 }, uHF2: { value: HF.p2 }, uHF3: { value: HF.p3 } };
(function install() {
  if (THREE.ShaderChunk.__hfog) return;
  THREE.ShaderChunk.fog_pars_vertex = FOG_PARS_VERTEX;
  THREE.ShaderChunk.fog_vertex = FOG_VERTEX;
  THREE.ShaderChunk.fog_pars_fragment = FOG_PARS_FRAGMENT;
  THREE.ShaderChunk.fog_fragment = FOG_FRAGMENT;
  for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k].uniforms; if (u && u.fogColor) Object.assign(u, HF_UNIFORMS); }
  Object.assign(THREE.UniformsLib.fog, HF_UNIFORMS);
  THREE.ShaderChunk.__hfog = true;
})();

const _a = new THREE.Color(), _b = new THREE.Color(), _v = new THREE.Vector3();
const AIR_TINT = new THREE.Color(1.0, 0.995, 0.975); // V5-T9: Tagesdunst neutral-leicht warm (Sudden Strike) statt bläulich
const AIR_TINT_WINTER = new THREE.Color(0.97, 0.99, 1.02); // V5-T9: Winterdunst neutral-graublau (Schnee grau-weiß, Schatten blaugrau)

export class Atmosphere {
  constructor(gr) {
    this.gr = gr;
    this.ground = 0;      // Bodennebel 0..1 (Wetter)
    this.y0 = 0;          // Bezugshöhe (Talboden)
    this.t = 0;
    this.windAng = 0.4;
    this.color = new THREE.Color(0.12, 0.13, 0.15); // Nebelfarbe (linear)
    this.banks = null;
  }
  reset() { this.ground = 0; if (this.banks) this.banks.mesh.visible = false; this.banks = null; }

  update(dt) {
    const gr = this.gr, fog = gr.scene.fog;
    this.t = (this.t + (dt || 0)) % 20000;
    HF.p0.w = this.t;
    if (!fog) return;
    // Nebelfarbe = gestreutes Himmels- + Sonnenlicht (wie eine helle, matte Fläche unter diffusem Licht);
    // dadurch folgt sie automatisch Tageszeit, Bewölkung, Mond und Blitzen und bleibt im Helligkeitsbereich des Geländes.
    const h = gr.hemi, s = gr.sun;
    _a.copy(h.color).multiplyScalar(h.intensity * 1.05);
    _b.copy(s.color).multiplyScalar(s.intensity * 0.2);
    _a.add(_b).multiplyScalar(0.26);
    const day = gr.night ? 0 : THREE.MathUtils.clamp(s.intensity / 2, 0, 1);
    _b.setRGB(1, 1, 1).lerp(gr.season === 'winter' ? AIR_TINT_WINTER : AIR_TINT, day);
    _a.multiply(_b);
    this.color.copy(_a);
    fog.color.copy(_a);
    if (!gr.sky.visible && gr.scene.background && gr.scene.background.isColor) gr.scene.background.copy(_a).multiplyScalar(0.8);
    // Dunst: mission.env.fogDensity (bisher FogExp2) → linear + quadratisch (Nahbereich klarer, Horizont voll)
    const D = fog.density || 0;
    HF.p1.x = D * 0.25; HF.p1.y = D * 0.6;
    // Bodennebel
    const g = THREE.MathUtils.clamp(this.ground, 0, 1.2);
    HF.p0.x = g > 0.005 ? 0.04 * g : 0;
    HF.p0.y = 6 + 10 * g;
    HF.p0.z = this.y0;
    HF.p1.w = 0.5 + 0.12 * g;
    HF.p2.w = this.windAng;
    HF.p3.w = g;
    // Streulicht zur Sonne (nur bei sichtbarer Sonne)
    const sp = gr.sky.material.uniforms.sunPosition?.value;
    if (sp && gr.sky.visible) { _v.copy(sp).normalize(); HF.p2.x = _v.x; HF.p2.y = _v.y; HF.p2.z = _v.z; }
    else { HF.p2.x = gr.sunDir.x; HF.p2.y = gr.sunDir.y; HF.p2.z = gr.sunDir.z; }
    _b.copy(s.color).multiplyScalar(s.intensity * 0.022 * day * (0.4 + 0.6 * THREE.MathUtils.clamp(1 - HF.p2.y * 2, 0, 1)));
    HF.p3.x = _b.r; HF.p3.y = _b.g; HF.p3.z = _b.b;
    // Himmel: Horizont geht in die Nebelfarbe über (keine weiße Scheibe unter/am Horizont)
    const su = gr.sky.material.uniforms;
    if (su.uFogCol) { su.uFogCol.value.copy(_a); su.uHorizon.value = THREE.MathUtils.clamp(0.55 + D * 60 + g * 0.3, 0.55, 0.95); }
    if (this.banks) this.banks.update(dt, this);
  }
}

// ---------------------------------------------------------------- Nebelschwaden
let _noiseTex = null;
// Kachelbare Rausch-Textur (Value-Noise, 4 Oktaven), einmalig erzeugt und geteilt
function noiseTexture() {
  if (_noiseTex) return _noiseTex;
  const N = 128, data = new Uint8Array(N * N * 4);
  let s = 1234567;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296); // Optik-Zufall, eigener Strom
  const oct = [];
  for (const g of [8, 16, 32, 64]) { const a = new Float32Array(g * g); for (let i = 0; i < a.length; i++) a[i] = rnd(); oct.push([g, a]); }
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0, amp = 0.5, tot = 0;
    for (const [g, a] of oct) {
      const fx = x * g / N, fy = y * g / N, ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy);
      const i0 = ix % g, i1 = (ix + 1) % g, j0 = iy % g, j1 = (iy + 1) % g;
      const top = a[j0 * g + i0] + (a[j0 * g + i1] - a[j0 * g + i0]) * tx, bot = a[j1 * g + i0] + (a[j1 * g + i1] - a[j1 * g + i0]) * tx;
      v += (top + (bot - top) * ty) * amp; tot += amp; amp *= 0.5;
    }
    const b = Math.round((v / tot) * 255), k = (y * N + x) * 4;
    data[k] = data[k + 1] = data[k + 2] = b; data[k + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  t.userData.shared = true;
  return (_noiseTex = t);
}

const BANK_VS = `
  uniform vec4 uC;      // Mitte x, z, Kantenlänge, -
  uniform vec4 uHMap;   // Höhe min, Spanne, Kartengröße, -
  uniform sampler2D uHTex;
  varying vec3 vW; varying vec2 vL; varying float vLay;
  void main(){
    float off = 3.5, lay = 0.0;
    #ifdef USE_INSTANCING
      off = instanceMatrix[3].y; lay = instanceMatrix[3].x;
    #endif
    vec2 xz = uC.xy + position.xz * uC.z;
    vec2 huv = clamp((xz + uHMap.z * 0.5) / uHMap.z, 0.0, 1.0);
    float h = uHMap.x + texture2D(uHTex, huv).r * uHMap.y;
    vW = vec3(xz.x, h + off, xz.y); vL = position.xz; vLay = lay;
    gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
  }`;
const BANK_FS = `
  uniform sampler2D uNoise; uniform vec4 uP; uniform vec3 uCol; uniform vec2 uWind;
  uniform sampler2D uFowTex; uniform float uFowSize; uniform float uFowEnabled;
  varying vec3 vW; varying vec2 vL; varying float vLay;
  void main(){
    vec2 p = vW.xz, dr = uWind * uP.x;
    float n1 = texture2D(uNoise, (p - dr) * 0.0042 + vLay * 0.37).r;
    float n2 = texture2D(uNoise, (p - dr * 1.5) * 0.012 + vec2(0.31, 0.71) * vLay).r;
    float n3 = texture2D(uNoise, (p - dr * 2.2) * 0.033).r;
    float d = n1 * 0.6 + n2 * 0.3 + n3 * 0.1;
    float a = smoothstep(0.47, 0.76, d);
    float edge = 1.0 - smoothstep(0.3, 0.5, max(abs(vL.x), abs(vL.y)));
    float L = distance(vW, cameraPosition);
    float nearF = mix(0.3, 1.0, smoothstep(40.0, 170.0, L));
    float od = max(abs(p.x), abs(p.y)) - uFowSize * 0.5;
    float inMap = 1.0 - smoothstep(0.0, 50.0, od);
    float alpha = uP.y * a * edge * nearF * (vLay > 0.5 ? 0.55 : 1.0) * mix(0.5, 1.0, inMap);
    vec3 col = uCol * (0.9 + 0.22 * n2 + 0.08 * vLay);
    if (uFowEnabled > 0.5) {
      float fv = texture2D(uFowTex, clamp((p + uFowSize * 0.5) / uFowSize, 0.0, 1.0)).r * inMap;
      col *= mix(0.6, 1.0, fv);
    }
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }`;

export class FogBanks {
  constructor(terrain, quality = 'high') {
    const low = quality === 'low';
    this.T = terrain;
    this.G = low ? 24 : 40;
    // Höhentextur (8 Bit über die Spanne), 3×3-Maximum → die Matte liegt nie unter dem Gelände
    const R = 128, size = terrain.size, half = terrain.half;
    const hs = new Float32Array(R * R);
    let mn = Infinity, mx = -Infinity;
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const x = -half + (i / (R - 1)) * size, z = -half + (j / (R - 1)) * size;
      const v = terrain.surface ? terrain.surface(x, z) : terrain.height(x, z);
      hs[j * R + i] = v; if (v < mn) mn = v; if (v > mx) mx = v;
    }
    const range = Math.max(1, mx - mn), data = new Uint8Array(R * R * 4);
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      let m = -Infinity;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = Math.min(R - 1, Math.max(0, i + di)), jj = Math.min(R - 1, Math.max(0, j + dj));
        if (hs[jj * R + ii] > m) m = hs[jj * R + ii];
      }
      const b = Math.min(255, Math.ceil(((m - mn) / range) * 255)), k = (j * R + i) * 4;
      data[k] = data[k + 1] = data[k + 2] = b; data[k + 3] = 255;
    }
    this.hTex = new THREE.DataTexture(data, R, R, THREE.RGBAFormat);
    this.hTex.magFilter = THREE.LinearFilter; this.hTex.minFilter = THREE.LinearFilter;
    this.hTex.needsUpdate = true;
    this.U = {
      uC: { value: new THREE.Vector4(0, 0, 400, 0) },
      uHMap: { value: new THREE.Vector4(mn, range, size, 0) },
      uHTex: { value: this.hTex },
      uNoise: { value: noiseTexture() },
      uP: { value: new THREE.Vector4(0, 0, 0, 0) },
      uCol: { value: new THREE.Color() },
      uWind: { value: new THREE.Vector2(0.8, 0.3) },
      uFowTex: fowUniforms.uFowTex, uFowSize: fowUniforms.uFowSize, uFowEnabled: fowUniforms.uFowEnabled,
    };
    const geo = new THREE.PlaneGeometry(1, 1, this.G, this.G).rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: BANK_VS, fragmentShader: BANK_FS, transparent: true, depthWrite: false, fog: false });
    const layers = low ? 1 : 2;
    const mesh = new THREE.InstancedMesh(geo, mat, layers);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < layers; i++) { m4.makeTranslation(i, i === 0 ? 3.2 : 8.5, 0); mesh.setMatrixAt(i, m4); }
    mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.visible = false; mesh.name = 'fogBanks';
    geo.addEventListener('dispose', () => { this.hTex.dispose(); mat.dispose(); });
    this.mesh = mesh;
  }
  setWind(x, z) { const l = Math.hypot(x, z) || 1; this.U.uWind.value.set((x / l) * 1.6, (z / l) * 1.6); }
  update(dt, atmo) {
    const g = atmo.ground, M = this.mesh;
    M.visible = g > 0.04;
    if (!M.visible) return;
    const cam = atmo.gr.camera, U = this.U;
    // Mitte: Schnittpunkt der Blickachse mit der Talboden-Ebene (Kamera-Ziel), auf Gitterzellen gerastert (kein „Schwimmen“)
    cam.getWorldDirection(_v);
    const dy = Math.min(-0.15, _v.y), t = (atmo.y0 - cam.position.y) / dy;
    const camH = Math.max(20, cam.position.y - atmo.y0);
    const S = Math.min(900, Math.max(260, Math.ceil(camH * 5 / 40) * 40));
    const cell = S / this.G;
    const cx = cam.position.x + _v.x * t, cz = cam.position.z + _v.z * t;
    U.uC.value.set(Math.round(cx / cell) * cell, Math.round(cz / cell) * cell, S, 0);
    U.uP.value.set(atmo.t, Math.min(0.3, 0.05 + 0.3 * g), 0, 0); // V5-END: Schwaden dünner (vorher min(0,38; 0,12 + 0,3·g)) – kein Grau-/Braunschleier
    U.uCol.value.copy(atmo.color).multiplyScalar(1.25);
  }
}

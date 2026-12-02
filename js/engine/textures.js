// V4-BLD: Bildtexturen (CC0-PBR von ambientCG, assets/textures/, Lizenz siehe assets/textures/LICENSE.md).
//
// pbrSet(name, fallbackCanvas, opts) liefert sofort ein Texturpaar { map, normalMap, roughnessMap } – zunächst mit der
// vorhandenen prozeduralen Textur (bzw. einer daraus berechneten Normalen-Map) als Bild. Sobald das JPG geladen ist,
// wird nur die Bildquelle getauscht (texture.source = neue Source) und der UV-Maßstab auf die reale Kachelgröße gesetzt.
// Dadurch bleiben Texturobjekte (uuid), Materialien und Shader-Varianten unverändert – das Zusammenführen der Häuser
// (optimize/HouseBatch: je Material/Textur ein Mesh) funktioniert vor und nach dem Laden gleich.
//
// Qualitätsstufen: low (Handy) = nur Farbe 512 px, Anisotropie 2; medium = Farbe + Normal (+ Rauheit) 512 px, Aniso 4;
// high/ultra = 1024 px, Aniso 8 (wird von three.js auf das Gerätemaximum begrenzt). Mipmaps: Standard (trilinear).
// Artifact-Einzeldatei: tools/build-artifact.mjs legt window.__TEX_DATA = { 'name_kind_512': 'data:image/jpeg;base64,…' }
// an (nur 512 px); dann werden keine Dateien geladen. Fehlt ein Bild, bleibt die prozedurale Textur (Fallback).
import * as THREE from 'three';

// Kachelgröße des Fotos in Metern (Breite, Höhe des Bildes), typischer UV-Maßstab der Geometrie (tiledBoxG s),
// Rauheitskarte vorhanden, Stärke der Normalen
export const TEX_SETS = {
  plaster: { phys: [2.0, 2.0], s: 4, normal: 0.9 },
  plaster_old: { phys: [2.2, 2.2], s: 4, normal: 1.0 },
  brick: { phys: [1.8, 0.9], s: 2, normal: 1.0, aspect: 2 },
  brick_yellow: { phys: [1.3, 1.3], s: 2, normal: 1.0 },
  stone: { phys: [2.0, 1.0], s: 3, normal: 1.1, aspect: 2 },
  panel: { phys: [3.0, 3.0], s: 3, normal: 1.0 },
  mud: { phys: [2.4, 2.4], s: 3, normal: 1.7 },
  corr: { phys: [1.6, 1.6], s: 2, rough: true, normal: 1.0 },
  // V4-FIX: Dachdeckungen mit kräftigerer Normal-Map (Ziegel-/Schieferreihen aus der Spielkamera plastischer; vorher 1,0)
  tile: { phys: [2.9, 2.9], s: 3.2, rough: true, normal: 2.2 },
  slate: { phys: [1.8, 1.8], s: 3.2, rough: true, normal: 1.9 },
  shingle: { phys: [1.4, 1.4], s: 2.4, normal: 1.7 },
  plank: { phys: [2.2, 2.2], s: 2.5, normal: 1.0 },
  bitu: { phys: [1.85, 1.85], s: 4, normal: 0.8 },
};
const ANISO = { low: 2, medium: 4, high: 8, ultra: 8 };

let _quality = 'high';
/** Qualitätsstufe für neu angelegte Texturen (game.load setzt sie vor dem Bau der Karte). */
export function setTextureQuality(q) { if (q && q !== _quality) { _quality = q; } }
export function textureQuality() { return _quality; }
const embedded = () => typeof window !== 'undefined' && !!window.__TEX_DATA;
const sizeFor = (q) => (!embedded() && (q === 'high' || q === 'ultra') ? 1024 : 512);
const wantNormals = (q) => q !== 'low';

function srcUrl(name, kind, size) {
  const D = typeof window !== 'undefined' ? window.__TEX_DATA : null;
  if (D) return D[`${name}_${kind}_512`] || null; // Einzeldatei: nur 512 px eingebettet
  try { return new URL(`assets/textures/${name}_${kind}_${size}.jpg`, document.baseURI).href; } catch (e) { return null; }
}

const _imgCache = new Map(); // url → Promise<HTMLImageElement>
function loadImage(url) {
  let p = _imgCache.get(url);
  if (!p) {
    p = new Promise((res, rej) => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('Textur nicht ladbar: ' + url.slice(0, 80)));
      im.src = url;
    });
    _imgCache.set(url, p);
  }
  return p;
}

// Normalen-Map aus der Helligkeit einer (prozeduralen) Textur (Sobel), für Fallback und rein prozedurale Sätze
export function normalFromCanvas(src, strength = 2.0) {
  const w = src.width, h = src.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(src, 0, 0);
  const d = x.getImageData(0, 0, w, h), a = d.data, L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = (a[i * 4] * 0.3 + a[i * 4 + 1] * 0.59 + a[i * 4 + 2] * 0.11) / 255;
  const at = (ix, iy) => L[((iy + h) % h) * w + ((ix + w) % w)];
  for (let iy = 0; iy < h; iy++) for (let ix = 0; ix < w; ix++) {
    const gx = (at(ix + 1, iy - 1) + 2 * at(ix + 1, iy) + at(ix + 1, iy + 1)) - (at(ix - 1, iy - 1) + 2 * at(ix - 1, iy) + at(ix - 1, iy + 1));
    const gy = (at(ix - 1, iy + 1) + 2 * at(ix, iy + 1) + at(ix + 1, iy + 1)) - (at(ix - 1, iy - 1) + 2 * at(ix, iy - 1) + at(ix + 1, iy - 1));
    let nx = -gx * strength, ny = gy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const k = (iy * w + ix) * 4; a[k] = (nx * 0.5 + 0.5) * 255; a[k + 1] = (ny * 0.5 + 0.5) * 255; a[k + 2] = (nz * 0.5 + 0.5) * 255; a[k + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  return c;
}

function baseTex(image, srgb, q) {
  const t = new THREE.Texture(image);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = ANISO[q] || 4;
  t.needsUpdate = true;
  return t;
}
let _white = null;
function white1() { if (!_white) { const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 4, 4); _white = c; } return _white; }

// Platzhalter in der Zielgröße des Fotos (gleiche Abmessungen → three.js aktualisiert das GPU-Bild an Ort und Stelle,
// ohne neue Source; Texturobjekt, Cache-Schlüssel und Freigabe bleiben gültig)
function sized(src, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(src, 0, 0, w, h);
  return c;
}
// Bild einsetzen (gleiche Größe wie der Platzhalter) und Maßstab setzen
function swapIn(tex, url, rep, rot) {
  if (!url) return;
  loadImage(url).then((im) => {
    if (im.width !== tex.image.width || im.height !== tex.image.height) { tex.image = sized(im, tex.image.width, tex.image.height); } else tex.image = im;
    tex.repeat.set(rep[0], rep[1]);
    if (rot) { tex.center.set(0.5, 0.5); tex.rotation = rot; } // Drehung gilt nur für das Foto (Platzhalter ist schon gedreht)
    tex.needsUpdate = true;
    tex.userData.photo = true;
  }).catch((e) => { if (!tex.userData.warned) { tex.userData.warned = true; console.warn('[Texturen]', e.message); } });
}

const _sets = new Map(); // key → Satz
/**
 * Texturpaar für eine Gebäudeoberfläche.
 * name: Schlüssel aus TEX_SETS (sonst rein prozedural); fallback: Canvas der bisherigen Textur (sofort sichtbar);
 * opts.rot: Drehung der Foto-UVs (Rad, z. B. π/2 für Dachdeckungen mit Gefälle entlang u); opts.normalStrength für Fallback-Normalen;
 * opts.procNormal: Normalen-Map auch ohne Foto aus dem Platzhalter berechnen (rein prozedurale Sätze wie Blockbohlen/Falzblech).
 * Rückgabe { map, normalMap|null, roughnessMap|null, normalScale }
 */
export function pbrSet(name, fallback, opts = {}) {
  const q = _quality, rot = opts.rot || 0;
  const key = `${name}|${rot.toFixed(3)}|${q}`;
  let s = _sets.get(key);
  if (s) return s;
  const def = TEX_SETS[name];
  const size = sizeFor(q);
  const W = def ? size : fallback.width, H = def ? Math.round(size / (def.aspect || 1)) : fallback.height;
  const map = baseTex(def ? sized(fallback, W, H) : fallback, true, q);
  let normalMap = null, roughnessMap = null;
  if (wantNormals(q) && (def || opts.procNormal)) { const n = normalFromCanvas(fallback, opts.normalStrength ?? 2.2); normalMap = baseTex(def ? sized(n, W, H) : n, false, q); }
  if (wantNormals(q) && def && def.rough) roughnessMap = baseTex(sized(white1(), W, H), false, q);
  if (def) {
    const rep = [def.s / def.phys[0], def.s / def.phys[1]];
    swapIn(map, srcUrl(name, 'c', size), rep, rot);
    if (normalMap) swapIn(normalMap, srcUrl(name, 'n', size), rep, rot);
    if (roughnessMap) swapIn(roughnessMap, srcUrl(name, 'r', size), rep, rot);
  }
  const ns = def ? def.normal : 0.6;
  s = { map, normalMap, roughnessMap, normalScale: new THREE.Vector2(ns, ns), name };
  _sets.set(key, s);
  return s;
}
/** Wartet, bis alle bisher angeforderten Bildtexturen geladen sind (für Tests/Screenshots). */
export function texturesReady() { return Promise.allSettled([..._imgCache.values()]); }

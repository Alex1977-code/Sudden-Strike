// V3-R2: Statische Zusammenführung der Gebäude je Viertel (Draw-Call-Reduktion).
//
// Nach dem Laden werden alle intakten Häuser (Schadensstufe 0) in Kacheln (Viertel) von CHUNK m Kantenlänge
// eingeteilt. Je Kachel und Material entsteht ein einziges Mesh in Weltkoordinaten (gleiche Materialien,
// gleiche Geometrie → gleiche Optik); die Original-Meshes der Häuser bleiben im Szenengraphen, werden aber
// unsichtbar geschaltet (Raycast/Auswahl, Garnison, Kollision, Rauch-/Feuerpunkte arbeiten weiter mit ihnen).
//
// Sobald sich ein Haus ändert (Schadensstufe > 0, eingestürzt/entfernt, unsichtbar, skaliert, bewegt), wird nur
// dieses Haus „ausgelöst“: seine Dreiecke im Kachel-Mesh werden entartet (Indexbereich auf einen Punkt) und
// seine eigenen Meshes wieder sichtbar geschaltet. Die Prüfung läuft vor jedem Bild (scene.onBeforeRender),
// kostet je Haus nur wenige Vergleiche und erfasst damit alle Wege (Beschuss, Missionsskripte, Netzwerk, Replays).
import * as THREE from 'three';
import { BATCH_KIT } from './models.js';

const CHUNK = { low: 128, medium: 112, high: 96, ultra: 96 };
// Fernform-Abstand (m, waagerecht Kamera → Kachelmitte) für Häuser mit root.userData.lodFar/.lod; Hoch/Ultra: aus (Optik unverändert)
export const LOD_DIST = { low: 200, medium: 320, high: Infinity, ultra: Infinity };
const UB = ['position', 'normal', 'uv', 'ubCol', 'ubRMT', 'ubEm']; // Attribute des Sammelmaterials (models.js)
const UB_SZ = { position: 3, normal: 3, uv: 2, ubCol: 3, ubRMT: 3, ubEm: 3 };

let _current = null;
function hookScene(scene) {
  if (scene.userData.r2HouseHook) return;
  scene.userData.r2HouseHook = true;
  const prev = scene.onBeforeRender;
  scene.onBeforeRender = function (r, sc, cam, rt) {
    prev.call(this, r, sc, cam, rt);
    if (_current && _current.scene === sc) _current.poll(cam);
  };
}

function attrSig(g) { return Object.keys(g.attributes).sort().map((k) => k + g.attributes[k].itemSize).join(',') + (g.index ? '' : '~'); }
function eligible(o) {
  if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry || !o.material || Array.isArray(o.material)) return false;
  if (o.userData.noBatch || o.userData.animated) return false; // Schnittstelle: bewegte/eigene Teile bleiben einzeln
  const g = o.geometry;
  if (!g.attributes.position || g.morphAttributes.position) return false; // Gruppen bei Einzelmaterial sind ohne Wirkung (three.js zeichnet die ganze Geometrie)
  if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  if (g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return false;
  return true;
}
function freeArray() { this.array = null; }
// gezeichnete Indexbereiche: bei Einzelmaterial ignoriert three.js die Gruppen und zeichnet alles
function triRanges(g, tri) { return [[0, tri]]; }
// sichtbar, wenn alle Vorfahren bis zur Hauswurzel sichtbar sind
function visibleUnder(o, root) { let q = o; while (q && q !== root) { if (!q.visible) return false; q = q.parent; } return true; }

export class HouseBatch {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.entries = []; // { u, root, meshes:[mesh], ranges:[{ attr, start, count }], pos:[x,y,z], scaleY, released }
    this.group = new THREE.Group();
    this.group.name = 'houseBatch';
    this.stats = { houses: 0, chunks: 0, meshes: 0, released: 0, ms: 0, lodHouses: 0 };
    this.lod = new Map(); // Kachel → { x, z, near:[Mesh], far:[Mesh], isFar }
  }
  build() {
    const t0 = performance.now();
    const q = this.game.settings?.quality || 'high';
    const cs = CHUNK[q] || 96;
    const groups = new Map(); // key → { mat, cast, recv, order, parts:[{ geo, matrix, e }] }
    const _m = new THREE.Matrix4();
    const lodD = LOD_DIST[q] ?? Infinity;
    this.lodD = lodD;
    const addPart = (o, matrix, e, ck, tag) => {
      // Einfarbige Einzelteile (eigene Materialinstanz) wandern ins Sammelmaterial ihrer Textur (Farbe/Rauheit/Metall/Leuchten
      // je Vertex, wie optimize() in models.js) → je Viertel nur ein Mesh je Textur statt eines je Farbe
      let mat = o.material, ub = false;
      const ga = o.geometry.attributes;
      if (mat.userData.uber) ub = !!(ga.ubCol && ga.ubRMT && ga.ubEm && ga.normal);
      else if (ga.normal && BATCH_KIT.uberEligible(mat)) { mat = BATCH_KIT.uberMat(mat.map || null, BATCH_KIT.isFowMat(mat)); ub = true; }
      const key = `${ck}|${mat.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${o.renderOrder}|${ub ? 'UB' : attrSig(o.geometry)}|${tag}`;
      let gr = groups.get(key);
      if (!gr) groups.set(key, (gr = { mat, ub, cast: o.castShadow, recv: o.receiveShadow, order: o.renderOrder, ck, tag, parts: [] }));
      gr.parts.push({ geo: o.geometry, src: o.material, matrix, e });
    };
    for (const u of this.game.units) {
      if (u.type.key !== 'house' || !u.alive || !u.root || !u.root.parent || !u.root.visible || (u.damageStage || 0) > 0) continue;
      const root = u.root;
      if (root.userData.damageStage > 0 || root.scale.y !== 1 || root.userData.noBatch) continue;
      root.updateMatrixWorld(true);
      const parts = [];
      root.traverse((o) => {
        if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return;
        if (o.userData.dmg || !visibleUnder(o, root) || !root.visible) return;
        if (!eligible(o)) return; // bleibt einzeln sichtbar
        parts.push(o);
      });
      if (!parts.length) continue;
      const cx = Math.floor(u.pos.x / cs), cz = Math.floor(u.pos.z / cs);
      const e = { u, root, meshes: parts, ranges: [], px: root.position.x, py: root.position.y, pz: root.position.z, ry: root.rotation.y, released: false };
      // optionale Fernform (Schnittstelle für Modelle): root.userData.lodFar bzw. .lod = Object3D oder () => Object3D, lokal zur Hauswurzel
      let far = null;
      const lodSrc = root.userData.lodFar || root.userData.lod; // lodFar (R2) oder lod (V4-BLD: house() → houseLod)
      if (lodD < Infinity && lodSrc) { try { far = typeof lodSrc === 'function' ? lodSrc() : lodSrc; } catch (err) { far = null; } }
      const farParts = [];
      if (far && far.isObject3D) { far.updateMatrixWorld(true); far.traverse((o) => { if (eligible(o) && visibleUnder(o, null)) farParts.push(o); }); }
      const ck = `${cx},${cz}`, hasFar = farParts.length > 0;
      for (const o of parts) addPart(o, _m.clone().copy(o.matrixWorld), e, ck, hasFar ? 'N' : '');
      for (const o of farParts) addPart(o, new THREE.Matrix4().multiplyMatrices(root.matrixWorld, o.matrixWorld), e, ck, 'F');
      if (hasFar) { this.stats.lodHouses++; if (!this.lod.has(ck)) this.lod.set(ck, { x: (cx + 0.5) * cs, z: (cz + 0.5) * cs, near: [], far: [], isFar: null }); }
      this.entries.push(e);
    }
    const chunks = new Set();
    for (const [key, gr] of groups) {
      const geo = this._merge(gr.parts, gr.ub);
      const mesh = new THREE.Mesh(geo, gr.mat);
      mesh.castShadow = gr.cast; mesh.receiveShadow = gr.recv; mesh.renderOrder = gr.order;
      mesh.matrixAutoUpdate = false; mesh.raycast = () => {};
      mesh.userData.houseBatch = true;
      this.group.add(mesh);
      chunks.add(gr.ck);
      if (gr.tag) { const L = this.lod.get(gr.ck); (gr.tag === 'F' ? L.far : L.near).push(mesh); if (gr.tag === 'F') mesh.visible = false; }
    }
    for (const e of this.entries) for (const o of e.meshes) { o.visible = false; o.userData.r2Batched = true; }
    this.group.matrixAutoUpdate = false;
    this.scene.add(this.group);
    hookScene(this.scene);
    _current = this;
    this.stats.houses = this.entries.length; this.stats.chunks = chunks.size; this.stats.meshes = this.group.children.length;
    this.stats.ms = Math.round(performance.now() - t0);
    return this;
  }
  // Teile (Matrix eingebacken) zu einer indizierten Geometrie; merkt sich je Haus den Indexbereich
  _merge(parts, ub = false) {
    const g0 = parts[0].geo, names = ub ? UB : Object.keys(g0.attributes);
    let nv = 0, ni = 0;
    for (const p of parts) { const g = p.geo, c = g.attributes.position.count; nv += c; for (const [i0, i1] of triRanges(g, g.index ? g.index.count : c)) ni += Math.max(0, i1 - i0) - Math.max(0, i1 - i0) % 3; }
    const arrs = {};
    for (const n of names) arrs[n] = new Float32Array(nv * (ub ? UB_SZ[n] : g0.attributes[n].itemSize));
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    const nm = new THREE.Matrix3();
    let vo = 0, io = 0;
    const out = new THREE.BufferGeometry();
    const ranges = [];
    for (const p of parts) {
      const g = p.geo, P = g.attributes.position, cnt = P.count;
      nm.getNormalMatrix(p.matrix);
      const flip = p.matrix.determinant() < 0;
      for (const n of names) {
        const A = g.attributes[n], dst = arrs[n];
        if (!A) { // Sammelattribut aus den Materialkonstanten des Teils
          const m = p.src, sz = UB_SZ[n];
          let a = 0, b = 0, c = 0;
          if (n === 'ubCol') { a = m.color ? m.color.r : 1; b = m.color ? m.color.g : 1; c = m.color ? m.color.b : 1; }
          else if (n === 'ubRMT') { a = m.roughness ?? 1; b = m.metalness ?? 0; c = m.map ? 1 : 0; }
          else if (n === 'ubEm' && m.emissive) { const ei = m.emissiveIntensity ?? 1; a = m.emissive.r * ei; b = m.emissive.g * ei; c = m.emissive.b * ei; }
          for (let i = 0; i < cnt; i++) { const k = (vo + i) * sz; dst[k] = a; dst[k + 1] = b; if (sz > 2) dst[k + 2] = c; }
          continue;
        }
        const sz = A.itemSize;
        const plain = !A.isInterleavedBufferAttribute && !A.normalized && A.array instanceof Float32Array, src = plain ? A.array : null;
        if (n === 'position' || n === 'normal') {
          const e = n === 'position' ? p.matrix.elements : nm.elements, pos = n === 'position';
          for (let i = 0; i < cnt; i++) {
            const x = plain ? src[i * 3] : A.getX(i), y = plain ? src[i * 3 + 1] : A.getY(i), z = plain ? src[i * 3 + 2] : A.getZ(i), k = (vo + i) * 3;
            if (pos) { dst[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; dst[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; dst[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
            else { const X = e[0] * x + e[3] * y + e[6] * z, Y = e[1] * x + e[4] * y + e[7] * z, Z = e[2] * x + e[5] * y + e[8] * z, l = Math.hypot(X, Y, Z) || 1; dst[k] = X / l; dst[k + 1] = Y / l; dst[k + 2] = Z / l; }
          }
        } else if (plain) dst.set(src.subarray(0, cnt * sz), vo * sz);
        else for (let i = 0; i < cnt; i++) for (let c = 0; c < sz; c++) dst[(vo + i) * sz + c] = A.getComponent(i, c);
      }
      const I = g.index, tri = I ? I.count : cnt, start = io;
      for (const [i0, i1] of triRanges(g, tri)) for (let i = i0; i + 2 < i1; i += 3) {
        const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, c = I ? I.getX(i + 2) : i + 2;
        idx[io++] = vo + a;
        if (flip) { idx[io++] = vo + c; idx[io++] = vo + b; } else { idx[io++] = vo + b; idx[io++] = vo + c; }
      }
      ranges.push({ e: p.e, start, count: io - start });
      vo += cnt;
    }
    for (const n of names) {
      const A0 = g0.attributes[n];
      const ba = new THREE.BufferAttribute(arrs[n], ub ? UB_SZ[n] : A0.itemSize, ub ? false : A0.normalized);
      ba.onUpload(freeArray); // Vertexdaten nach dem Hochladen freigeben (Index bleibt für das Auslösen im Speicher)
      out.setAttribute(n, ba);
    }
    const ia = new THREE.BufferAttribute(idx, 1);
    ia.setUsage(THREE.DynamicDrawUsage);
    out.setIndex(ia);
    out.computeBoundingBox(); out.computeBoundingSphere();
    for (const r of ranges) r.e.ranges.push({ attr: ia, start: r.start, count: r.count });
    return out;
  }
  // Haus aus dem Kachel-Mesh lösen: Dreiecke entarten, eigene Meshes wieder anzeigen
  release(e) {
    if (e.released) return;
    e.released = true;
    for (const r of e.ranges) {
      const a = r.attr.array, v0 = a[r.start];
      for (let i = r.start; i < r.start + r.count; i++) a[i] = v0;
      r.attr.addUpdateRange(r.start, r.count);
      r.attr.needsUpdate = true;
    }
    try { this.onRelease?.(e); } catch (err) { /* Optik */ } // V5-OBJ: Verwitterung auch für gelöste Häuser (terrain.weatherReleased)
    for (const o of e.meshes) { o.visible = true; o.userData.r2Batched = false; }
    this.stats.released++;
  }
  releaseUnit(u) { const e = this.entries.find((x) => x.u === u); if (e) this.release(e); }
  // vor jedem Bild: geänderte Häuser lösen
  poll(cam) {
    if (!this.group.parent) { if (_current === this) _current = null; return; }
    if (this.lod.size && cam && cam.isPerspectiveCamera) {
      const d2 = this.lodD * this.lodD, p = cam.position;
      for (const L of this.lod.values()) {
        const isFar = (L.x - p.x) * (L.x - p.x) + (L.z - p.z) * (L.z - p.z) > d2;
        if (isFar === L.isFar) continue;
        L.isFar = isFar;
        for (const m of L.near) m.visible = !isFar;
        for (const m of L.far) m.visible = isFar;
      }
    }
    for (const e of this.entries) {
      if (e.released) continue;
      const r = e.root, u = e.u;
      if (!u.alive || r.parent == null || !r.visible || (u.damageStage || 0) > 0 || r.userData.damageStage > 0 || r.scale.y !== 1 ||
          r.position.x !== e.px || r.position.y !== e.py || r.position.z !== e.pz || r.rotation.y !== e.ry) this.release(e);
    }
  }
}

// Vergleichsschalter für Messungen: ?perf=legacy schaltet die V3-R2-Maßnahmen ab (Zusammenführung, Baum-Culling, Infanterie-Vereinfachung)
export const PERF_LEGACY = typeof location !== 'undefined' && /[?&]perf=legacy\b/.test(location.search || '');
export function batchHouses(game) {
  if (PERF_LEGACY) return null;
  try { return new HouseBatch(game).build(); } catch (err) { console.warn('[HouseBatch]', err); return null; }
}

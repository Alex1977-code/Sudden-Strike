// V3-R2: Fernform-Umschaltung für Fahrzeuge (Schnittstelle der Baukasten-Fahrzeuge: root.userData.lod = () => buildModel(…, 'lod')).
//
// Ab LOD_UNIT[quality] m + Kameraabstand zum Blickpunkt wird die Fernform als Kind der Einheitenwurzel eingehängt (einmalig erzeugt, userData.unit gesetzt)
// und die Nahform ausgeblendet (Sichtbarkeit je Kind gemerkt und beim Zurückschalten wiederhergestellt). Turm/Rohr der Fernform folgen
// den Knoten der Nahform. Tote Einheiten (Wrack) und Luftfahrzeuge bleiben bei der Nahform. Hoch/Ultra: aus (Optik unverändert).
// Infanterie schaltet selbst (THREE.LOD in models/infantry.js).
import { PERF_LEGACY } from './housebatch.js';

export const LOD_UNIT = { low: 110, medium: 170, high: Infinity, ultra: Infinity };

let _cur = null;
function hookScene(scene) {
  if (scene.userData.r2UnitLodHook) return;
  scene.userData.r2UnitLodHook = true;
  const prev = scene.onBeforeRender;
  scene.onBeforeRender = function (r, sc, cam, rt) {
    prev.call(this, r, sc, cam, rt);
    if (_cur && _cur.game.scene === sc && cam && cam.isPerspectiveCamera) _cur.update(cam);
  };
}

export class UnitLod {
  constructor(game) {
    this.game = game;
    this.dist = PERF_LEGACY ? Infinity : (LOD_UNIT[game.settings?.quality] ?? Infinity);
    this.zoomK = game.settings?.quality === 'low' ? 0.3 : 1; // V6-E
    this.stats = { far: 0, built: 0 };
    this.on = new Set(); // Einheiten in Fernform
    if (this.dist < Infinity) { hookScene(game.scene); _cur = this; }
  }
  update(cam) {
    if (this.game.unitLod !== this) { if (_cur === this) _cur = null; return; }
    // Schwelle = LOD_UNIT + Kameraabstand zum Blickpunkt: der Bereich um den Blickpunkt bleibt in jeder Zoomstufe in voller Form
    // V6-E: niedrig – beim Herauszoomen (> 100 m) wächst die Schwelle nur noch mit 30 % des Kameraabstands (Seelow fern: Draw Calls
    // über 350); bis 100 m Zoom unverändert, Fahrzeuge am Blickpunkt bleiben auch herausgezoomt bis ~230 m in voller Form
    const cd = this.game.camera?.dist || 0;
    const D = this.dist + (this.zoomK < 1 ? Math.min(cd, 100) + Math.max(0, cd - 100) * this.zoomK : cd);
    const p = cam.position, dOn = D * D, dOff = (D * 0.9) * (D * 0.9);
    let far = 0;
    const seen = new Set();
    for (const u of this.game.units) {
      const r = u.root;
      if (!r || !r.userData.lod || !u.type.vehicle || u.type.structure || u.type.air || u.type.infantry) continue;
      const d2 = (r.position.x - p.x) * (r.position.x - p.x) + (r.position.y - p.y) * (r.position.y - p.y) + (r.position.z - p.z) * (r.position.z - p.z);
      const want = u.alive && !!r.parent && (u._lodOn ? d2 > dOff : d2 > dOn);
      if (want !== !!u._lodOn) this.set(u, want);
      if (u._lodOn) { far++; seen.add(u); this.sync(u); }
    }
    for (const u of this.on) if (!seen.has(u)) this.set(u, false); // aus der Einheitenliste entfernt (tot/abgezogen) → Nahform
    this.stats.far = far;
  }
  set(u, on) {
    const r = u.root;
    if (on && !u._lodFar) {
      let m = null;
      try { m = r.userData.lod(); } catch (e) { m = null; }
      const fr = m && (m.root || m);
      if (!fr || !fr.isObject3D) { r.userData.lod = null; return; }
      // eigener Maßstab der Fernform relativ zur Wurzel der Nahform
      fr.position.set(0, 0, 0); fr.rotation.set(0, 0, 0);
      fr.scale.set(fr.scale.x / (r.scale.x || 1), fr.scale.y / (r.scale.y || 1), fr.scale.z / (r.scale.z || 1));
      fr.userData.unitLodFar = true;
      fr.traverse((o) => { o.userData.unit = u; o.raycast = () => {}; });
      fr.visible = false;
      r.add(fr);
      u._lodFar = { root: fr, model: m.root ? m : null };
      this.stats.built++;
    }
    const F = u._lodFar;
    if (!F) return;
    if (on) {
      u._lodNear = [];
      for (const c of r.children) if (c !== F.root && c.userData.unit === u) { u._lodNear.push([c, c.visible]); c.visible = false; } // nur Modellteile (Fallschirm/Marker bleiben)
      F.root.visible = true;
    } else {
      for (const [c, v] of u._lodNear || []) if (c.parent === r) c.visible = v;
      u._lodNear = null;
      F.root.visible = false;
    }
    u._lodOn = on;
    if (on) this.on.add(u); else this.on.delete(u);
  }
  // Turm/Rohr der Fernform folgen der Nahform
  sync(u) {
    const fm = u._lodFar?.model, nm = u.model;
    if (!fm || !nm) return;
    for (const k of ['turret', 'barrel', 'hull', 'body']) if (fm[k] && nm[k] && fm[k] !== nm[k]) { fm[k].rotation.copy(nm[k].rotation); fm[k].position.copy(nm[k].position); }
  }
}

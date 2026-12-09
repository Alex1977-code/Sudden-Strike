// Einheiten: Bewegung, Zielerfassung, Feuern, KI, Zerstörung
import * as THREE from 'three';
import { UNIT_TYPES } from './unitTypes.js';
import { buildModel, house as houseModel, rubble, wreckify } from './models.js';
import { angleDiff, clamp, vrand as rand, vrandom, srand, srandom } from '../engine/util.js'; // V3-R1: rand/vrandom = Optik (nativ), srand/srandom = Spielzustand (Sim-Strom)
import { initTactical } from './tactics.js';
import { fortRuin, conformFort } from './fortworks.js'; // V5-EMAEL; V5-T7b: conformFort

let NEXT_ID = 1;
// Je Mission ab 1 zählen (game.load): Häuser/Punkte bekommen auf Host und Online-Clients dieselben ids
export function resetUnitIds(n = 1) { NEXT_ID = n; }
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3();

// ---------------- Fahrzeug-Grundfläche ----------------
// Orientiertes Rechteck (Halbachsen 0,55·radius quer, 1,15·radius längs ≈ Wanne) gegen harte Hinderniszellen
// (Gebäude, Bauwerke, Wracks, Panzersperren; pf.hardBlock). Liefert die größte Eindringtiefe (m) und in _fp.nx/_fp.nz
// die Richtung, in die die Einheit herausgedrückt wird. Steile Hänge und Ufer prüft weiterhin nur der Mittelpunkt.
// FP_M: Sicherheitsabstand, den Bewegung und Herausdrücken zusätzlich einhalten (fängt das Abdrängen durch
// Nachbareinheiten in game.separate ab, das nur den Mittelpunkt prüft).
const FP_EPS = 0.01, FP_M = 0.15;
const ENEMY_STOCK = 3; // V7-M: Munitionsvorrat gegnerischer Kampagnen-Einheiten (Faktor; Gegner hat keinen Nachschub)
const _fp = { pen: 0, nx: 0, nz: 0 };
function footPen(u, x, z, h, m = FP_M) {
  const g = u.game, t = g.terrain, pf = g.pathfinder, gw = t.gw;
  const r = u.radius, hw = 0.55 * r + m, hl = 1.15 * r + m;
  const c = Math.cos(h), s = Math.sin(h), ac = Math.abs(c), as = Math.abs(s);
  const ex = hw * ac + hl * as, ez = hw * as + hl * ac, axy = ac + as; // Ausdehnung in x/z; Zellprojektion auf Rechteckachsen
  const hf = t.half, C = 2; // Rasterweite (terrain CELL)
  const i0 = Math.max(0, Math.floor((x - ex - 1 + hf) / C)), j0 = Math.max(0, Math.floor((z - ez - 1 + hf) / C));
  const i1 = Math.min(gw - 1, Math.floor((x + ex + 1 + hf) / C)), j1 = Math.min(gw - 1, Math.floor((z + ez + 1 + hf) / C));
  let pen = 0, px = 0, pz = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * gw + i;
    if (!(u.type.crush && pf.hardBlockHeavy ? pf.hardBlockHeavy(k) : pf.hardBlock(k))) continue; // V3-M2: schwere Fahrzeuge walzen Hecken
    const dx = (i + 0.5) * C - hf - x, dz = (j + 0.5) * C - hf - z;
    // Trennachsentest: Welt-x, Welt-z, Rechteck quer (c,-s), Rechteck längs (s,c)
    const ox = ex + 1 - Math.abs(dx); if (ox <= FP_EPS) continue;
    const oz = ez + 1 - Math.abs(dz); if (oz <= FP_EPS) continue;
    const dr = dx * c - dz * s, df = dx * s + dz * c;
    const or = hw + axy - Math.abs(dr); if (or <= FP_EPS) continue;
    const of = hl + axy - Math.abs(df); if (of <= FP_EPS) continue;
    let m = ox, vx = -Math.sign(dx), vz = 0;
    if (oz < m) { m = oz; vx = 0; vz = -Math.sign(dz); }
    if (or < m) { m = or; const sg = -Math.sign(dr); vx = c * sg; vz = -s * sg; }
    if (of < m) { m = of; const sg = -Math.sign(df); vx = s * sg; vz = c * sg; }
    px += vx * m; pz += vz * m;
    if (m > pen) pen = m;
  }
  const l = Math.hypot(px, pz) || 1;
  _fp.pen = pen; _fp.nx = px / l; _fp.nz = pz / l;
  return pen;
}
// Gilt der Grundflächentest für diese Einheit? (Bodenfahrzeuge, keine Boote/Bauwerke)
function usesFootprint(u) { const ty = u.type; return !!ty.vehicle && !ty.air && !ty.naval && !ty.structure && !ty.rail && !u.towedBy && !!u.game.pathfinder?.hardBlock; }

export class Unit {
  constructor(game, typeKey, side, x, z, opts = {}) {
    const type = UNIT_TYPES[typeKey];
    if (!type) throw new Error('Unbekannter Einheitentyp ' + typeKey);
    this.game = game;
    // Eindeutige id (opts.id z. B. für vom Host gespiegelte Einheiten)
    if (opts.id !== undefined && opts.id !== null) { this.id = opts.id; if (typeof opts.id === 'number' && opts.id >= NEXT_ID) NEXT_ID = opts.id + 1; }
    else this.id = NEXT_ID++;
    this.type = type;
    this.side = side; // Team: 'UA' | 'RU' | 'N'
    this.owner = opts.owner ?? null; // Spieler-id (game.players)
    this.name = opts.name || type.name;
    this.maxHp = Math.round(type.hp * (opts.hpMul || 1));
    this.hp = this.maxHp;
    this.radius = opts.radius || type.radius;
    this.pos = new THREE.Vector3(x, 0, z);
    this.heading = opts.heading ?? (side === 'UA' ? Math.PI : 0);
    this.alt = type.alt || 0;
    this.curAlt = type.air ? (opts.startAlt ?? this.alt) : 0;
    this.speed = (type.speed || 0) * (opts.speedMul || 1);
    this.alive = true;
    this.tags = new Set(opts.tags || []);
    this.ai = opts.ai || null;
    this.order = null;
    this.path = null;
    this.repathT = 0;
    this.holdFire = false;
    this.lifetime = type.lifetime || 0;
    // Sicht je Team (wird in game.updateVision gepflegt); Strukturen gelten als bekannt
    // (verdeckte Bauwerke wie Minenfelder sind nur für das eigene Team bekannt)
    const known = !!type.structure && !type.build?.hidden;
    this.seenBy = { UA: side === 'UA' || side === 'N' || known, RU: side === 'RU' || side === 'N' || known };
    this.lastHit = -99;
    this.garrison = null; this.garrisonGoal = null; this.occupants = null; this.garrisonSide = null; this.revealT = -99; // Gebäude-Besetzung (MP-T4c)
    this.bino = type.observer ? { yaw: this.heading, t: 0, on: false } : null; // Fernglas (Beobachter)
    this._losT = -99; this._losOk = true;
    this.kills = 0;
    this.moving = false;
    this.animT = srandom() * 10; // V3-R1: Phase der Schwebe-Animation – bestimmt bei Luftfahrzeugen pos.y (Sim-Strom)
    this.turretYaw = 0;
    this.facing = null; // V7-R: gesetzte Blickrichtung im Stillstand (Winkel wie heading) – Befehl {t:'face'} bzw. Bewegen mit Ausrichtung; null = frei
    this.barrelPitch = 0;
    // Logistik (MP-T4b, nur mit game.logistics): stock = Munitionsvorrat in Schuss (Infinity = unbegrenzt), fuel = Fahrzeit in s.
    // Alles einfache Zahlen/Flags → direkt in Snapshots übertragbar.
    // V7-M: Munition (game.ammoOn) und Treibstoff (game.logistics) getrennt: Kampagnen = nur Munition. Gegner-Vorrat ×ENEMY_STOCK (keine Nachschub-KI),
    // neutrale Einheiten (side 'N', z. B. verlassene Fahrzeuge) behalten den vollen Vorrat.
    const L = !!game.logistics, A = !!game.ammoOn && !(game.ammoOnly && (type.air || type.structure)); // Kampagne: Flugzeuge/Bauwerke ohne Vorrat (kein Nachschub möglich)
    const sm = A && game.ammoOnly && side !== 'N' ? (side !== game.localSide ? ENEMY_STOCK : (game.mission?.stockMul || 1)) : 1; // mission.stockMul: größerer eigener Startvorrat (Luftlande-/Marinemissionen ohne Lkw)
    this.weapons = type.weaponDefs.map((w) => ({ def: w, cd: srand(0, w.reload || 1), ammo: w.ammo ?? Infinity, reloadT: 0, target: null, acqT: srand(0, 0.4), stock: A && w.stock ? Math.round(w.stock * sm) : Infinity, stockMax: A && w.stock ? Math.round(w.stock * sm) : Infinity }));
    this.maxFuel = L && type.vehicle && !type.towable && (type.speed || 0) > 0 ? (type.fuel || (type.armor === 'heavy' ? 480 : 600)) : 0; // V7-E: gezogene Geschütze/Pak und Stellungen ohne Motor: kein Treibstoff
    this.fuel = this.maxFuel;
    this.maxMaterial = type.engineer ? type.engineer.material : 0; // Baumaterial-Ladungen (Pionier)
    this.material = this.maxMaterial;
    this.minesAT = this.maxMinesAT = type.engineer?.mines?.at || 0; // V6-B: Minen zum Legen ({t:'laymines'}), Nachschub am Versorgungs-Lkw
    this.minesAP = this.maxMinesAP = type.engineer?.mines?.ap || 0;
    this.supply = A && type.supply ? { ammo: type.supply.ammo, fuel: type.supply.fuel, material: game.ammoOnly ? Infinity : type.supply.material } : null; // Versorgungsvorrat (Lkw); V7-M: nur Munition → Material unbegrenzt (Minen-Nachschub wie zuvor frei)
    this.immobilized = false; // Kette/Antrieb zerstört
    this.abandoned = false;   // Besatzung ausgestiegen (side 'N')
    this.crew = type.vehicle && !type.structure ? 1 : 0;
    this.job = null;          // Pionier-/Übernahme-Auftrag { type: 'build'|'clear'|'demolish'|'crew', ... }
    this.build = opts.build || null; // Bauwerk: { progress 0..1, time, kind }
    this.mines = opts.mines || 0;
    this.invulnerable = !!opts.invulnerable;
    this.noCapture = !!opts.noCapture;
    // Kampfmechaniken (V3-M1, tactics.js): supp/panicT (Niederhalten), xp/vet (Veteranen), mods (Fahrzeugmodule),
    // smokeN (Nebelgranaten/-werfer), ambush ({ on, range }), throwOrder, burnT
    initTactical(this);
    this.camo = false; this.camoWork = 0; // V7-T: Tarnnetz (game.camo / camo.js); opts.camo = sofort getarnt
    if (opts.camo) this.setCamo(true);

    // Modell
    if (typeKey === 'house') {
      this.houseDef = opts.house;
      // V4-FIX: im Winter Schneeauflage auf allen Dächern (nicht nur bei Siedlungs-Häusern mit h.snow); houseDef bleibt unverändert
      const h = houseModel(game.terrain?.season === 'winter' && !opts.house.snow ? { ...opts.house, snow: true } : opts.house);
      this.model = { root: h.root, height: h.height };
      this.radius = Math.max(opts.house.w, opts.house.d) / 2;
      this.heading = opts.house.rot;
    } else {
      this.model = buildModel(type, side, game.terrain.season, game.settings?.quality);
    }
    this.root = this.model.root;
    this.root.userData.unit = this;
    this.root.traverse((o) => { o.userData.unit = this; });
    game.scene.add(this.root);
    this.place(0);
    if (type.structure) {
      this.root.matrixAutoUpdate = false;
      this.root.updateMatrix();
    }
    if (this.root.userData.fortKind) conformFort(this.root, game.terrain); // V5-T7b: Erdanschüttung folgt dem Gelände (Optik)
  }

  // Für ein Team sichtbar/aufgeklärt? (eigenes Team und Neutrale immer)
  visibleTo(team) { return this.side === team || this.side === 'N' || !!this.seenBy[team]; }
  get isAir() { return this.type.air; }
  // EloKa-Störung (Fähigkeit „ew“, game.jamZones): Typen mit ewImmune (Glasfaser-Drohnen) ignorieren sie
  get jammed() { return this._jam; }
  set jammed(v) { if (v && this.type?.ewImmune) return; this._jam = v; }
  get armor() { return this.type.armor; }
  get primary() { return this.weapons[0]; }

  // ---------------- Position ----------------
  place(dt) {
    const t = this.game.terrain;
    const p = this.pos;
    if (this.type.air) {
      const ground = t.surface(p.x, p.z);
      p.y = ground + this.curAlt + Math.sin(this.animT * 2) * 0.3;
      this.root.position.copy(p);
      this.root.rotation.set(0, this.heading, 0);
      if (this.bank) this.root.rotateZ(this.bank);
      if (this.diving) this.root.rotateX(0.5);
      return;
    }
    if (this.type.naval) {
      p.y = t.seaLevel;
      this.root.position.set(p.x, p.y + Math.sin(this.animT * 1.5) * 0.08, p.z);
      this.root.rotation.set(Math.sin(this.animT * 1.1) * 0.03 - (this.moving ? 0.06 : 0), this.heading, Math.sin(this.animT * 0.9) * 0.04);
      return;
    }
    // Stehendes Fahrzeug überlappt ein hartes Hindernis (z. B. von Nachbarn abgedrängt, frisches Wrack, Drehung im Stand):
    // sanft herausdrücken (fahrende Fahrzeuge erledigt stepForward)
    if (dt > 0 && !this.moving && !this.remote && !this.cantMove && usesFootprint(this) && footPen(this, p.x, p.z, this.heading) > FP_EPS) this._depenetrate(dt);
    p.y = t.height(p.x, p.z);
    if (this.garrison) p.y = this.garrison.roofY - 1.4; // Fensterhöhe
    this.root.position.copy(p);
    if (this.type.vehicle && !this.type.structure) {
      // Neigung an Gelände anpassen
      t.normal(p.x, p.z, _n);
      _q.setFromUnitVectors(_up, _n);
      _q2.setFromAxisAngle(_up, this.heading);
      const target = _q.multiply(_q2);
      if (dt > 0) this.root.quaternion.slerp(target, Math.min(1, dt * 6)); else this.root.quaternion.copy(target);
    } else {
      this.root.rotation.set(0, this.heading, 0);
    }
  }

  muzzleWorld(out = new THREE.Vector3()) {
    if (this.model.muzzle) { this.root.updateMatrixWorld(true); return this.model.muzzle.getWorldPosition(out); }
    return out.copy(this.pos).setY(this.pos.y + (this.model.height || 2) * 0.6);
  }
  aimPoint(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + (this.type.air ? 0 : Math.min(this.model.height || 2, 6) * 0.5), this.pos.z);
  }
  distTo(u) { return Math.hypot(u.pos.x - this.pos.x, u.pos.z - this.pos.z); }
  edgeDist(u) { return Math.max(0, this.distTo(u) - (u.radius || 0) * 0.8); }

  // ---------------- Befehle ----------------
  moveTo(x, z, { attackMove = false, queue = false } = {}) {
    if (this.type.structure || !this.speed) return;
    this.job = null;
    this._goto(x, z, attackMove);
  }
  // Bewegung ohne Auftrag zu löschen (für Pionier-/Übernahme-Aufträge)
  _goto(x, z, attackMove = false) {
    if (this.type.structure || !this.speed) return;
    this.order = { type: attackMove ? 'attackMove' : 'move', x, z };
    this.computePath(x, z);
  }
  // Bewegungsunfähig: verlassen, Kette zerstört oder Tank leer
  get cantMove() { return this.abandoned || this.immobilized || (this.maxFuel > 0 && this.fuel <= 0); }
  // Haupt-Munitionszustand für HUD/KI: { cur, max } der ersten Waffe mit begrenztem Vorrat (oder null)
  ammoInfo() {
    for (const w of this.weapons) if (w.stockMax !== Infinity) return { cur: Math.max(0, w.stock), max: w.stockMax };
    return null;
  }
  attack(target) {
    if (!target || !target.alive) return;
    this.job = null;
    this.order = { type: 'attack', target };
    this.path = null; this.repathT = 0;
    this.weapons.forEach((w) => { if (w.stock >= 1 && this.canWeaponTarget(w.def, target)) w.target = target; });
  }
  bestWeaponFor(t) {
    let best = null, bv = 0.05;
    for (const w of this.weapons) {
      if (w.stock < 1 || !this.canWeaponTarget(w.def, t)) continue; // leere Waffen zählen nicht
      const v = w.def.vs[t.armor] || 0;
      if (v > bv) { bv = v; best = w; }
    }
    return best;
  }
  // V7-T: Missions-API – Tarnung an/aus (sofort; wirkt nur bei tarnfähigen Fahrzeugen/Geschützen)
  setCamo(on = true) { if (this.game.camo) this.game.camo.set(this, !!on, true); else if (on && this.type.vehicle && !this.type.structure && !this.type.air && !this.type.naval && !this.type.rail) { this.camo = true; this.camoWork = 0; } else if (!on) { this.camo = false; this.camoWork = 0; } return this; }
  // V7-R: im Stillstand die gesetzte Blickrichtung halten bzw. nach dem Feuern dorthin zurückdrehen (Geschütze/Pak: Turm schwenkt selbst zurück,
  // die Lafette/Wanne bleibt in der Sektor-Richtung; Infanterie dreht sich nach dem Gefecht zurück)
  _holdFacing(dt) {
    const type = this.type;
    if (type.air || type.naval || type.structure || type.rail || this.order || this.job || this.garrison || this.towedBy || this.limberT > 0 || this.cantMove || this.abandoned) return;
    if (type.infantry && (this.game.time - (this.lastFired || -99) < 3 || this.weapons.some((w) => w.target && w.target.alive))) return; // im Gefecht zum Ziel gedreht
    const d = angleDiff(this.heading, this.facing);
    if (Math.abs(d) < 1e-4) return;
    const r = Math.min(type.turnRate || 8, 4.5) * dt;
    this.heading += clamp(d, -r, r);
  }
  stop() { this.order = null; this.path = null; this.moving = false; this.job = null; }
  computePath(x, z) {
    if (this.type.air) { this.path = [[x, z]]; return; }
    const mode = this.type.naval ? 'water' : 'ground';
    this._repath = false; // K2 (W3): vorgemerkte Neuplanung erledigt
    const pf = this.game.pathfinder, veh = this.type.crush ? 'heavy' : this.type.vehicle; // V3-M2: 'heavy' = walzt Hecken
    // V7-P1: bekannte Minenfelder des eigenen Teams meiden. K2 (W2): Pioniere mit Räumauftrag ebenso, nur ihr Zielfeld ist ausgenommen
    // (vorher planten sie ganz ohne Minenraster und liefen durch bekannte Nachbarfelder).
    const job = this.job;
    if (job?.type === 'clear' && mode === 'ground') {
      const t = this.game.unitById(job.target), reach = t ? Math.max(2.5, t.radius * 0.55) : 0; // Arbeitsabstand (logistics.updateJob 'clear')
      const ov = t?.type.build?.mines ? this.game.mineNav?.without(this.side, t, reach + 1) : null;
      const p = pf.find(this.pos.x, this.pos.z, x, z, mode, veh, this.radius, this.side, ov);
      const e = p?.[p.length - 1];
      // Ziel nur durch bekannte Felder erreichbar (dicht verlegte Gürtel): wie bisher geradewegs ohne Minenraster
      this.path = e && Math.hypot(e[0] - x, e[1] - z) <= reach ? p : pf.find(this.pos.x, this.pos.z, x, z, mode, veh, this.radius, null);
      return;
    }
    this.path = pf.find(this.pos.x, this.pos.z, x, z, mode, veh, this.radius, this.side);
  }

  // ---------------- Kampf ----------------
  canWeaponTarget(w, u) {
    if (!u || !u.alive || u.side === this.side || (u.type.neutral || u.type.noAutoTarget) && !this.order?.target && !this.isHotHouse(u)) return false;
    if (u.invulnerable) return false;
    if (u.type.air) { if (!w.canAir) return false; }
    else if (w.airOnly) return false;
    if ((w.vs[u.armor] || 0) <= 0.01) return false;
    if (w.requiresRadar && !this.game.hasRadar(this.side, w.requiresRadar)) return false;
    return true;
  }
  // Aufgeklärt für das Team dieser Einheit (geteilte Teamsicht)
  isSpotted(u) { return u.visibleTo(this.side); }
  inRange(w, u) {
    const d = u.type.air ? Math.hypot(this.distTo(u), (u.pos.y - this.pos.y) * 0.5) : this.edgeDist(u);
    if (w.minRange && d < w.minRange) return false;
    return d <= w.range * this.rangeMul();
  }
  // Reichweitenbonus aus erhöhter Position (Gebäude: je Stockwerk +8 %, max. +40 %)
  rangeMul() { const h = this.garrison; return h ? Math.min(1.4, 1 + 0.08 * (h.houseDef?.floors || 1)) : 1; }
  // Freie Schusslinie (gecacht 0,5 s); Luft-, Flach- und Flugabwehrfeuer ignorieren Verdeckung
  hasLos(u, w) {
    if (w && (w.indirect || w.kind === 'sam' || w.kind === 'artillery' || w.kind === 'grenade')) return true;
    if (u.type.air || this.type.air || !this.game.vision) return true;
    const c = this._losC || (this._losC = new Map());
    const e = c.get(u.id), now = this.game.time;
    if (e && now - e.t < 0.5) return e.v;
    const v = this.game.vision.unitLos(this, u);
    c.set(u.id, { t: now, v });
    if (c.size > 24) for (const [k, q] of c) if (now - q.t > 3) c.delete(k);
    return v;
  }
  // Besetztes feindliches Haus, dessen Besatzung vor Kurzem gefeuert hat (Ersatzziel für die Insassen)
  isHotHouse(u) { return u.occupants?.length > 0 && u.garrisonSide !== this.side && this.game.time - u.revealT < 5; }
  pickTarget(ws) {
    const w = ws.def;
    const game = this.game;
    // Explizites Ziel?
    const ot = this.order?.type === 'attack' ? this.order.target : null;
    if (ot && this.canWeaponTarget(w, ot) && this.isSpotted(ot) && this.inRange(w, ot) && this.hasLos(ot, w)) return ot;
    if (this.holdFire || this.ambush?.on || this.retreat) return null; // Feuer halten / Hinterhalt / Rückzug (V3-M2)
    const rf = this.fireMode === 'return' && game.orders; // V3-M2: Feuer erwidern – nur auf Schützen, die kürzlich gefeuert haben
    const tac = game.tac, gren = w.kind === 'grenade';
    let best = null, bestScore = -Infinity;
    const list = game.units;
    const rangeLimit = w.range + 6;
    for (let i = 0; i < list.length; i++) {
      const u = list[i];
      if (u.side === this.side || !u.alive || u.type.noAutoTarget) continue;
      if (u.side === 'N' && !this.isHotHouse(u)) continue;
      if (u.garrison) continue; // Insassen sind nur über das Haus angreifbar
      if (Math.abs(u.pos.x - this.pos.x) > rangeLimit + 15 || Math.abs(u.pos.z - this.pos.z) > rangeLimit + 15) continue;
      if (!this.canWeaponTarget(w, u) || !this.isSpotted(u) || !this.inRange(w, u) || !this.hasLos(u, w)) continue;
      if (gren && tac && !tac.grenadeWorthy(this, w, u)) continue; // Handgranaten nur gegen Deckung/Häuser/Stellungen
      if (rf && !game.orders.mayTarget(this, u)) continue;
      const eff = w.vs[u.armor] || 0;
      let score = eff * 10 - this.distTo(u) * 0.08;
      if (w.prefer && w.prefer.includes(u.armor)) score += 6;
      if (u.type.kamikaze) score += 4; // Drohnen zuerst
      if (u.type.structure) score -= 8;
      if (w.kind === 'atgm' && u.armor === 'soft') score -= 10;
      if (score > bestScore) { bestScore = score; best = u; }
    }
    return best;
  }
  pickThreat(ws) {
    const w = ws.def;
    if (!w.intercept) return null;
    if (w.requiresRadar && !this.game.hasRadar(this.side, w.requiresRadar)) return null;
    let best = null, bd = Infinity;
    for (const m of this.game.missiles) {
      if (!m.threat || m.side === this.side || m.dead || !w.intercept[m.threat]) continue;
      const maxEng = m.threat === 'hypersonic' ? 3 : 2;
      if (m.engaged >= maxEng) continue;
      const d = this.pos.distanceTo(m.pos);
      if (d > w.range * 1.05) continue;
      const pr = m.threat === 'hypersonic' ? 0 : m.threat === 'cruise' ? 30 : 60;
      if (d + pr < bd) { bd = d + pr; best = m; }
    }
    return best;
  }

  // ---------------- Update ----------------
  update(dt) {
    if (!this.alive) return;
    if (this.remote) { this.updateRemote(dt); return; }
    this.animT += dt;
    const type = this.type;
    if (this.lifetime) {
      this.lifetime -= dt;
      if (this.lifetime <= 0) { this.game.killUnit(this, null, true); return; }
    }
    if (this.jammed) { this.jammed -= dt; if (this.jammed <= 0) { this.game.killUnit(this, null, true); return; } }

    if (this.garrison) { this.moving = false; this.path = null; this.order = this.order?.type === 'attack' ? this.order : null; }
    if (!type.structure && this.game.tac) this.game.tac.unitStep(this, dt);
    if (!type.structure && !this.garrison) {
      if (this.ai && !(this.panicT > 0)) this.updateAI(dt);
      if (this.job) this.game.logi.updateJob(this, dt);
      this.updateMovement(dt);
    }
    this.updateWeapons(dt);
    if (this.bino) this.updateObserver(dt);
    this.animate(dt);
    if (!type.structure) this.place(dt);
  }
  // Online-Client (u.remote): keine KI/Waffen/Bewegungslogik – Position, Ausrichtung, Turm und Flughöhe werden
  // zwischen den Host-Snapshots interpoliert (game.netRenderT ≈ Hostzeit − Puffer). u.net.buf = [{t,x,z,h,ty,alt}]
  updateRemote(dt) {
    this.animT += dt;
    const n = this.net;
    if (n && n.buf.length) {
      const T = this.game.netRenderT, b = n.buf;
      while (b.length > 2 && b[1].t <= T) b.shift();
      const a = b[0], c = b[1];
      let x = a.x, z = a.z, h = a.h, ty = a.ty, alt = a.alt;
      if (c && T > a.t) {
        const k = Math.min(1, (T - a.t) / Math.max(1e-3, c.t - a.t));
        if (Math.abs(c.x - a.x) + Math.abs(c.z - a.z) < 40) { x = a.x + (c.x - a.x) * k; z = a.z + (c.z - a.z) * k; } else if (k > 0.5) { x = c.x; z = c.z; }
        h = a.h + angleDiff(a.h, c.h) * k; ty = a.ty + angleDiff(a.ty, c.ty) * k; alt = a.alt + (c.alt - a.alt) * k;
        if (k >= 1 && b.length === 2 && T - c.t > 0.5) b.shift();
      }
      this.pos.x = x; this.pos.z = z; this.heading = h;
      if (this.type.air) this.curAlt = alt;
      if (this.bino) this.bino.yaw = ty; else this.turretYaw = ty;
    }
    if (this.model.turret) this.model.turret.rotation.y = this.turretYaw;
    this.animate(dt);
    if (this.type.naval && this.moving && vrandom() < 0.5) { const bk = _v.set(Math.sin(this.heading), 0, Math.cos(this.heading)); this.game.effects.trail(this.pos.x - bk.x * 3, this.pos.y, this.pos.z - bk.z * 3, 'wake'); }
    if (this.type.kamikaze && this.type.air && vrandom() < dt * 2) this.game.audio.drone(this.pos.x, this.pos.z);
    if (!this.type.structure) this.place(dt);
  }
  // Fernglas: im Stand (nicht bewegt, nicht gefeuert) nach type.observer.delay s aktiv; bino.yaw = Blickrichtung
  updateObserver(dt) {
    const b = this.bino, o = this.type.observer;
    if (this.moving || this.garrisonGoal || (this.lastFired && this.game.time - this.lastFired < 2)) { b.t = 0; b.on = false; if (this.moving) b.yaw = this.heading; return; }
    b.t += dt;
    b.on = b.t >= o.delay;
  }

  updateMovement(dt) {
    const type = this.type;
    const game = this.game;
    this.moving = false;
    // Verlassen / Kette zerstört / Tank leer: keine Bewegung (Angriffsauftrag bleibt für den Geschützturm bestehen)
    if (this.cantMove) {
      this.path = null;
      if (this.order && this.order.type !== 'attack') this.order = null;
      return;
    }
    let tx = null, tz = null;
    const o = this.order;
    if (o) {
      if (o.type === 'attack') {
        const t = o.target;
        if (!t || !t.alive) { this.order = null; this.path = null; }
        else {
          let usable = this.bestWeaponFor(t);
          // V7-E2: Ziel unter der Mindestschussweite (Granatwerfer, Raketenwerfer) – nicht darauf zufahren.
          // Andere passende Waffe nehmen; gibt es keine, Befehl aufheben und per Funk melden.
          if (usable?.def.minRange && !type.kamikaze && this.edgeDist(t) < usable.def.minRange) {
            const d = this.edgeDist(t);
            usable = this.weapons.find((w) => w.stock >= 1 && this.canWeaponTarget(w.def, t) && (w.def.vs[t.armor] || 0) > 0.05 && !(w.def.minRange && d < w.def.minRange)) || null;
            if (!usable) { this.path = null; game.sayTo?.(this.side, 'Funk', `${this.name}: Ziel zu nah – unter der Mindestschussweite.`, 3); } // Befehl endet unten im Zweig !usable
          }
          if (type.kamikaze && type.air) {
            tx = t.pos.x; tz = t.pos.z;
            this.path = null;
          } else if (type.kamikaze) {
            if (this.edgeDist(t) <= this.primary.def.range + 1.5) { this.detonate(t); return; }
            this.repathT -= dt;
            if (!this.path || !this.path.length || this.repathT <= 0) { this.computePath(t.pos.x, t.pos.z); this.repathT = 1.5; }
            if (this.path && this.path.length === 1 && this.distTo(t) < 25) { tx = t.pos.x; tz = t.pos.z; }
          } else if (!usable) { this.order = null; }
          else if (this.inRange(usable.def, t) && this.isSpotted(t) && this.hasLos(t, usable.def)) { this.path = null; }
          else {
            this.repathT -= dt;
            if (!this.path || this.repathT <= 0) { this.computePath(t.pos.x, t.pos.z); this.repathT = 1.5; }
          }
        }
      } else if (o.type === 'attackMove') {
        // Bei Feindkontakt anhalten und kämpfen
        if (this.weapons.some((w) => w.target && w.target.alive && !w.def.airOnly && !w.target.type.air)) { /* stehen bleiben */ }
        else if (!this.path || !this.path.length) this.order = null;
      } else if (o.type === 'move') {
        if (!this.path || !this.path.length) this.order = null;
      }
    }
    // Kamikaze-Drohnen ohne Auftrag: automatisch angreifen
    if (type.kamikaze && (!this.order || this.order.type !== 'attack')) {
      const tgt = this.findKamikazeTarget();
      if (tgt && (!this.order || this.order.type === 'attackMove' || this.game.isAIOwned(this) || !this.path?.length)) this.attack(tgt);
    }

    const holdForAttack = this.order?.type === 'attackMove' && this.weapons.some((w) => w.target && w.target.alive && !w.target.type.air && !w.def.airOnly);
    if (tx === null && this.path && this.path.length && !holdForAttack) { [tx, tz] = this.path[0]; }
    if (tx === null) {
      if (this.facing !== null && this.facing !== undefined) this._holdFacing(dt); // V7-R
      if (type.air) { // Schweben / Kreisen
        if (!type.kamikaze && type.key !== 'recon' && type.key !== 'ka52' && !this.landed && !this.landing) { this.heading += dt * 0.5; this.stepForward(dt, 0.6); }
        this.curAlt += (this.alt - this.curAlt) * Math.min(1, dt);
        this.diving = false;
      }
      return;
    }
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    const arrive = type.air ? 2 : type.vehicle ? 2.5 : 1.2;
    if (d < arrive && !(type.kamikaze && this.order?.type === 'attack')) {
      if (this.path) this.path.shift();
      return;
    }
    const desired = Math.atan2(dx, dz);
    const diff = angleDiff(this.heading, desired);
    const turn = (type.turnRate || 8) * dt;
    this.heading += clamp(diff, -turn, turn);
    let spd = this.speed;
    if (!type.air && !type.naval) {
      if (game.terrain.onRoad(this.pos.x, this.pos.z)) spd *= 1.2;
      else if (game.terrain.inForest(this.pos.x, this.pos.z)) spd *= type.vehicle ? 0.55 : 0.85;
      if (type.vehicle && Math.abs(diff) > 0.9) spd *= 0.15;
    }
    if (type.naval && Math.abs(diff) > 1.2) spd *= 0.3;
    if (this.hp < this.maxHp * 0.3 && type.vehicle) spd *= 0.6;
    if (!type.air && game.tac) spd *= game.tac.speedMul(this); // Niederhalten, Verwundung, Motorschaden
    if (game.weather && !game.weather.idle) spd *= game.weather.moveMul(this); // V3-W: Rasputiza/Matsch, Flugwetter
    if (this.fgroup && this.formSpeed > 0) spd = Math.min(spd, this.formSpeed * (this.formLag || 1)); // V6-B: Formationsmarsch (orders.js)
    // Kamikaze-Anflug
    if (type.air) {
      let targetAlt = this.alt;
      if (type.kamikaze && this.order?.type === 'attack') {
        const t = this.order.target;
        const hd = this.distTo(t);
        const tAlt = t.type.air ? t.curAlt : (t.model.height || 2) * 0.5;
        if (hd < 30) targetAlt = tAlt + (this.alt - tAlt) * (hd / 30);
        this.diving = hd < 30;
        if (this.edgeDist(t) <= this.primary.def.range + 1.5 && Math.abs(this.curAlt - tAlt) < 4) { this.detonate(t); return; }
      }
      this.curAlt += (targetAlt - this.curAlt) * Math.min(1, dt * 2);
      this.bank = clamp(-diff, -0.5, 0.5);
    }
    this.stepForward(dt, spd / this.speed);
    if (this.maxFuel && this.moving) this.fuel = Math.max(0, this.fuel - dt * (type.vehicle && game.terrain.onRoad(this.pos.x, this.pos.z) ? 0.85 : 1));
    if (type.naval && vrandom() < 0.5) { const b = _v.set(Math.sin(this.heading), 0, Math.cos(this.heading)); game.effects.trail(this.pos.x - b.x * 3, this.pos.y, this.pos.z - b.z * 3, 'wake'); }
    if (type.kamikaze && type.air && vrandom() < dt * 2) game.audio.drone(this.pos.x, this.pos.z);
  }
  stepForward(dt, mul = 1) {
    const s = this.speed * mul * dt;
    const nx = this.pos.x + Math.sin(this.heading) * s, nz = this.pos.z + Math.cos(this.heading) * s;
    const t = this.game.terrain;
    if (!this.type.air) {
      if (usesFootprint(this)) { this._stepVehicle(nx, nz, dt); return; }
      const k = t.cellIndex(nx, nz);
      if (k < 0) return;
      const pf = this.game.pathfinder;
      const mode = this.type.naval ? 'water' : 'ground';
      const veh = !!this.type.vehicle;
      const ok = pf.passable(k, mode, veh);
      // Steht die Einheit selbst in einer gesperrten Zelle (z. B. neben einem frischen Wrack), darf sie sich herausbewegen
      const curK = t.cellIndex(this.pos.x, this.pos.z);
      const stuckInside = curK >= 0 && !pf.passable(curK, mode, veh);
      if (!ok && !stuckInside) {
        // Gleiten an Hindernis
        const kx = t.cellIndex(nx, this.pos.z), kz = t.cellIndex(this.pos.x, nz);
        if (kx >= 0 && pf.passable(kx, mode, veh)) this.pos.x = nx;
        else if (kz >= 0 && pf.passable(kz, mode, veh)) this.pos.z = nz;
        else if (this.path) { this.repathT = 0; if (this.order && this.order.type !== 'attack') this.computePath(this.order.x, this.order.z); }
        this.moving = true;
        return;
      }
    } else if (!t.inBounds(nx, nz, -30)) return;
    this.pos.x = nx; this.pos.z = nz;
    this.moving = true;
  }
  // Bodenfahrzeug: Mittelpunkt wie bisher gegen gesperrte Zellen, zusätzlich die Grundfläche gegen harte Hindernisse.
  // Kollision → entlang des Hindernisses gleiten; nie tiefer eindringen; steckt das Fahrzeug bereits (Drehung, Abdrängen,
  // frisches Wrack), wird es zuerst sanft herausgedrückt.
  _stepVehicle(nx, nz, dt) {
    const t = this.game.terrain, pf = this.game.pathfinder, p = this.pos;
    if (t.cellIndex(nx, nz) < 0) return;
    let h = this.heading;
    const len = Math.hypot(nx - p.x, nz - p.z);
    // Drehung (aus updateMovement) prüfen: verklemmt sie das Fahrzeug und lässt sich das nicht durch Herausdrücken
    // lösen (enge Gasse), wird sie zurückgenommen – stattdessen vor- bzw. zurücksetzen
    let turnBlocked = false;
    if (this._okH !== undefined && this._okH !== h) {
      const pNew = footPen(this, p.x, p.z, h, 0), pOld = footPen(this, p.x, p.z, this._okH, 0);
      if (pNew > FP_EPS && pNew > pOld) {
        const ox = p.x, oz = p.z;
        this._depenetrate(dt);
        if (footPen(this, p.x, p.z, h, 0) > Math.max(FP_EPS, pOld)) { p.x = ox; p.z = oz; this.heading = h = this._okH; turnBlocked = true; }
      }
    }
    // Sicherheitsabstand halten – außer kurz nach einem Pendel-Stillstand (enge Gasse: dann nur exakte Wanne)
    if (this._fpNoMarginT > 0) this._fpNoMarginT -= dt;
    if (footPen(this, p.x, p.z, h, this._fpNoMarginT > 0 ? 0 : FP_M) > FP_EPS) this._depenetrate(dt);
    // Maßgeblich ist die exakte Wanne (ohne Sicherheitsabstand): sie darf nie tiefer eindringen
    const cur = footPen(this, p.x, p.z, h, 0);
    if (cur <= FP_EPS) this._okH = h;
    const curK = t.cellIndex(p.x, p.z);
    const stuckInside = curK >= 0 && !pf.passable(curK, 'ground', true);
    const lim = Math.max(FP_EPS, cur + 1e-4);
    const canAt = (x, z) => {
      const k = t.cellIndex(x, z);
      if (k < 0 || (!pf.passable(k, 'ground', true) && !stuckInside)) return false;
      return footPen(this, x, z, h, 0) <= lim;
    };
    const fx = Math.sin(h), fz = Math.cos(h);
    this.moving = true;
    // Schritt (Faktor m: 1 vorwärts, <0 rückwärts) mit Gleiten entlang des Hindernisses
    const tryStep = (m) => {
      const sx = fx * len * m, sz = fz * len * m, ax = p.x + sx, az = p.z + sz;
      if (canAt(ax, az)) { p.x = ax; p.z = az; return true; }
      footPen(this, ax, az, h, 0);
      const dn = sx * _fp.nx + sz * _fp.nz;
      if (dn < 0) {
        const tx = sx - dn * _fp.nx, tz = sz - dn * _fp.nz;
        if (tx * tx + tz * tz > 1e-8 && canAt(p.x + tx, p.z + tz)) { p.x += tx; p.z += tz; return true; }
      }
      if (canAt(ax, p.z)) { p.x = ax; return true; }
      if (canAt(p.x, az)) { p.z = az; return true; }
      return false;
    };
    let dirs = [1];
    if (turnBlocked) {
      // vor oder zurück: zuletzt erfolgreiche Richtung beibehalten, sonst zur breiteren Stelle (Abstandsfeld)
      let d = this._fpDir;
      if (!d) {
        const clr = pf.clr;
        const kF = t.cellIndex(p.x + fx * 3, p.z + fz * 3), kB = t.cellIndex(p.x - fx * 3, p.z - fz * 3);
        const cF = clr && kF >= 0 ? clr[kF] : 0, cB = clr && kB >= 0 ? clr[kB] : 0;
        d = cB > cF + 0.5 ? -1 : 1;
      }
      dirs = [d, -d];
    }
    for (const d of dirs) {
      if (tryStep(d > 0 ? 1 : -0.6)) {
        this._fpBlockT = 0; this._fpStuckT = 0;
        this._fpDir = turnBlocked ? d : 0;
        if (footPen(this, p.x, p.z, h, 0) <= FP_EPS) this._okH = h;
        // Fortschrittskontrolle: pendelt das Fahrzeug nur hin und her (Schritt ↔ Herausdrücken), gilt es als blockiert
        const pr = this._fpProg || (this._fpProg = { x: p.x, z: p.z, h, t: 0 });
        pr.t += dt;
        if (Math.hypot(p.x - pr.x, p.z - pr.z) > 0.6 || Math.abs(angleDiff(pr.h, h)) > 0.3) { pr.x = p.x; pr.z = p.z; pr.h = h; pr.t = 0; }
        else if (pr.t > 1.5) { pr.t = 0; this._fpNoMarginT = 4; this._fpBlockT = 1; this._fpStalled(); }
        return;
      }
    }
    this._fpDir = 0;
    this._fpBlockT = (this._fpBlockT || 0) + dt;
    this._fpStuckT = (this._fpStuckT || 0) + dt;
    // Länger verklemmt (z. B. von Nachbarn in eine Ecke gedrückt): kleinen Ausweichschritt mit minimaler Überlappung suchen
    if (this._fpStuckT > 1) {
      let bx = 0, bz = 0, bp = Infinity;
      for (let a = 0; a < 8; a++) {
        const x = p.x + Math.sin(a * Math.PI / 4) * 0.3, z = p.z + Math.cos(a * Math.PI / 4) * 0.3;
        const k = t.cellIndex(x, z);
        if (k < 0 || !pf.passable(k, 'ground', true)) continue;
        const q = footPen(this, x, z, h, 0);
        if (q < bp) { bp = q; bx = x; bz = z; }
      }
      if (bp <= cur + 0.03) { p.x = bx; p.z = bz; this._fpStuckT = 0.5; }
    }
    this._fpStalled();
  }
  // Darf die Einheit bei (x, z) stehen, ohne dass die Fahrzeug-Grundfläche tiefer in ein hartes Hindernis ragt als jetzt?
  // (für Verschiebungen von außen, z. B. game.separate/_canStand; Nicht-Fahrzeuge: immer true)
  fitsAt(x, z) {
    if (!usesFootprint(this)) return true;
    return footPen(this, x, z, this.heading, 0) <= Math.max(FP_EPS, footPen(this, this.pos.x, this.pos.z, this.heading, 0));
  }
  // Kein Durchkommen: letzter Wegpunkt → so nah wie möglich, Auftrag erfüllt; sonst (gedrosselt) neu planen
  _fpStalled() {
    if (!this.path || !this.path.length) return;
    if (this.path.length === 1 && this._fpBlockT > 0.6) { this.path.shift(); return; }
    if (this._fpBlockT > 0.4 && this.path.length > 1) {
      this._fpBlockT = 0; this.repathT = 0;
      if (this.order && this.order.type !== 'attack') this.computePath(this.order.x, this.order.z);
    }
  }
  // Aus harten Hindernissen herausdrücken (mit Sicherheitsabstand FP_M; je Iteration höchstens 0,4 m). Nur Schritte, die
  // die Überlappung verringern, die exakte Wanne nicht tiefer hineinschieben und auf befahrbaren Mittelpunktzellen enden.
  _depenetrate(dt) {
    const t = this.game.terrain, pf = this.game.pathfinder, p = this.pos, h = this.heading;
    for (let it = 0; it < 6; it++) {
      const pen = footPen(this, p.x, p.z, h);
      if (pen <= FP_EPS) return;
      const nx = _fp.nx, nz = _fp.nz;
      const pen0 = footPen(this, p.x, p.z, h, 0);
      const step = Math.min(pen + 0.02, 0.4);
      const x = p.x + nx * step, z = p.z + nz * step;
      const k = t.cellIndex(x, z), curK = t.cellIndex(p.x, p.z);
      if (k < 0 || (!pf.passable(k, 'ground', true) && curK >= 0 && pf.passable(curK, 'ground', true))) return;
      if (footPen(this, x, z, h) >= pen - 1e-4 || footPen(this, x, z, h, 0) > Math.max(FP_EPS, pen0)) return;
      p.x = x; p.z = z;
    }
  }

  findKamikazeTarget() {
    let best = null, bs = -Infinity;
    const range = this.type.sight + (this.ai?.huntRadius || 0);
    const w = this.primary.def;
    for (const u of this.game.units) {
      if (u.side === this.side || u.side === 'N' || !u.alive || u.type.air) continue;
      if (!this.canWeaponTarget(w, u) || !this.isSpotted(u)) continue;
      if (this.ai?.targetTag && !u.tags.has(this.ai.targetTag)) continue;
      const d = this.distTo(u);
      if (d > range) continue;
      const eff = w.vs[u.armor] || 0;
      const s = eff * 30 - d + (w.prefer?.includes(u.armor) ? 15 : 0);
      if (s > bs) { bs = s; best = u; }
    }
    return best;
  }
  detonate(target) {
    const w = this.primary.def;
    const game = this.game;
    const p = this.pos.clone();
    if (target && target.alive) game.applyDamage(target, w.dmg, w, this, { topAttack: !!w.topAttack });
    game.splashDamage(p.x, p.z, w.splash || 3, w.dmg * 0.35, w, this.side, target, false, this.owner);
    const water = this.type.naval;
    game.effects.explosion(p.x, water ? game.terrain.seaLevel : Math.max(p.y - 1, game.terrain.surface(p.x, p.z)), p.z, water ? 2.5 : this.type.key === 'shahed' ? 2.2 : 1.2, { water });
    if (water) game.effects.explosion(p.x, game.terrain.seaLevel + 1, p.z, 1.6, { crater: false, sound: false });
    this.alive = false;
    this.detonated = true;
    game.removeUnit(this);
  }

  updateWeapons(dt) {
    if (this.type.kamikaze) return;
    if (this.abandoned || this.towedBy || this.limberT > 0) { for (const ws of this.weapons) ws.target = null; this.aiming = null; return; } // V3-M2: auf-/abgeprotzt
    const game = this.game;
    let aimTarget = null, aimPoint = null;
    const tac = game.tac, gunOut = !!(this.mods?.gun && this.type.vehicle);
    const holds = this.holdFire || !!this.ambush?.on || !!this.retreat;
    for (const ws of this.weapons) {
      const w = ws.def;
      ws.cd -= dt;
      if (gunOut && ws === this.weapons[0]) { ws.target = null; continue; } // Hauptwaffe zerstört
      if (ws.ammo <= 0) { ws.reloadT -= dt; if (ws.reloadT <= 0) ws.ammo = w.ammo; continue; }
      if (ws.stock < 1) { ws.target = null; ws.threat = null; continue; } // Vorrat leer (Logistik): Waffe schweigt
      ws.acqT -= dt;
      if (ws.acqT <= 0) {
        ws.acqT = w.intercept ? 0.12 : 0.35 + srandom() * 0.2;
        ws.threat = this.pickThreat(ws);
        if (!w.threatsOnly || !ws.threat) {
          if (!ws.target || !ws.target.alive || !this.canWeaponTarget(w, ws.target) || !this.inRange(w, ws.target) || !this.isSpotted(ws.target) || (this.order?.type === 'attack' && this.order.target !== ws.target && this.canWeaponTarget(w, this.order.target))) ws.target = this.pickTarget(ws);
          if (w.threatsOnly) ws.target = null;
        }
      }
      const threat = ws.threat && !ws.threat.dead && this.pos.distanceTo(ws.threat.pos) < w.range * 1.1 ? ws.threat : null;
      const target = threat ? null : ws.target && ws.target.alive ? ws.target : null;
      if (!threat && !target) continue;
      const tp = threat ? threat.pos : target.pos;
      if (!aimTarget) { aimTarget = threat || target; aimPoint = tp; }
      if (ws.cd > 0) continue;
      if (holds && !(this.order?.type === 'attack') && !(threat && threat.threat === 'hypersonic')) continue;
      if (w.kind === 'grenade' && this.panicT > 0) continue;
      // Ausrichtung prüfen
      const desired = Math.atan2(tp.x - this.pos.x, tp.z - this.pos.z);
      if (this.model.turret) {
        const cur = this.heading + this.turretYaw;
        const tol = w.kind === 'bullet' ? 0.35 : w.kind === 'sam' || w.indirect ? 0.8 : 0.12;
        if (Math.abs(angleDiff(cur, desired)) > tol) continue;
      } else if (this.type.infantry && !this.moving) {
        this.heading = desired;
      } else if (this.type.infantry && this.moving && w.kind !== 'bullet') continue;
      if (w.indirect && this.moving) continue;
      ws.cd = w.reload * srand(0.9, 1.1) * (tac ? tac.reloadMul(this) : 1);
      if (w.ammo) { ws.ammo--; if (ws.ammo <= 0) ws.reloadT = w.reloadAmmo; }
      if (ws.stock !== Infinity) {
        ws.stock--;
        // V7-M: Funkspruch „Munition knapp/leer“ – einmal je Abstieg (Schwelle 25 % bzw. 0) für die Hauptwaffe, nur menschliche Spieler, höchstens alle 4 s je Team (nur Meldung, keine Sim-Wirkung)
        if (game.ammoOn && (ws.stock === 0 || ws.stock === Math.max(1, Math.floor(ws.stockMax * 0.25))) && ws === this.weapons.find((q) => q.stockMax !== Infinity) && this.side !== 'N' && !game.isAIOwned(this) && !(game._ammoSayT?.[this.side] > game.time - 4)) {
          (game._ammoSayT ||= {})[this.side] = game.time;
          game.sayTo(this.side, 'Funk', ws.stock === 0 ? `${this.name}: Munition leer! Versorgungs-Lkw heranführen.` : `${this.name}: Munition knapp!`, 3.5);
        }
      }
      if (this.garrison) this.garrison.revealT = game.time;
      game.combat.fire(this, ws, target, threat);
    }
    // Turm klemmt (V3-M1): Fahrzeug richtet die Waffen mit der Wanne aus (stehend, Kette intakt)
    if (this.mods?.tur && aimPoint && !this.moving && !this.cantMove && this.type.vehicle) {
      const want = angleDiff(this.heading + this.turretYaw, Math.atan2(aimPoint.x - this.pos.x, aimPoint.z - this.pos.z));
      const tr = (this.type.turnRate || 1.5) * 0.6 * dt;
      this.heading += clamp(want, -tr, tr);
    }
    // Turm drehen
    if (this.model.turret) {
      const rate = (this.mods?.tur ? 0 : (this.type.turretRate || 1.5)) * dt; // Turm klemmt
      let desiredRel = 0;
      if (aimPoint) desiredRel = angleDiff(this.heading, Math.atan2(aimPoint.x - this.pos.x, aimPoint.z - this.pos.z));
      const diff = angleDiff(this.turretYaw, desiredRel);
      this.turretYaw += clamp(diff, -rate, rate);
      this.model.turret.rotation.y = this.turretYaw;
      if (this.model.barrel && aimPoint && (this.type.key === 'gepard' || this.type.key === 'pantsir' || this.type.key === 'pickup' || this.type.key === 'boat')) {
        const dh = Math.hypot(aimPoint.x - this.pos.x, aimPoint.z - this.pos.z);
        const pitch = -Math.atan2(aimPoint.y - this.pos.y - 2, dh);
        this.model.barrel.rotation.x += (clamp(pitch, -1.2, 0.1) - this.model.barrel.rotation.x) * Math.min(1, dt * 4);
      }
    }
    this.aiming = aimTarget;
  }

  animate(dt) {
    const m = this.model;
    if (this.game.tac) this.game.tac.pose(this, dt);
    if (m.rotors) for (const r of m.rotors) r.rotation.y += dt * 40;
    if (m.radar) m.radar.rotation.y += dt * (this.type.key === 'gepard' ? 3 : 0.8);
    if (m.radar2) m.radar2.rotation.y -= dt * 2;
    if (m.legs && m.body) {
      if (this.moving) {
        const s = Math.sin(this.animT * 9);
        m.legs[0].rotation.x = s * 0.6; m.legs[1].rotation.x = -s * 0.6;
        m.body.position.y = Math.abs(s) * 0.06;
      } else { m.legs[0].rotation.x *= 0.8; m.legs[1].rotation.x *= 0.8; }
    }
  }

  // ---------------- KI (teamneutral: jede Einheit mit ai-Objekt) ----------------
  updateAI(dt) {
    const ai = this.ai;
    ai.t = (ai.t || 0) - dt;
    if (ai.t > 0) return;
    ai.t = 0.6 + srandom() * 0.4;
    const game = this.game;
    if (ai.mode === 'attackMove' || ai.mode === 'convoy' || ai.mode === 'patrol') {
      ai.i = ai.i || 0;
      const pts = ai.points;
      if (!pts || !pts.length) { ai.mode = 'guard'; return; }
      const [px, pz] = pts[Math.min(ai.i, pts.length - 1)];
      const d = Math.hypot(px - this.pos.x, pz - this.pos.z);
      if (d < (this.type.air ? 8 : 6)) {
        ai.i++;
        if (ai.i >= pts.length) {
          if (ai.mode === 'patrol') ai.i = 0;
          else { ai.mode = ai.after || 'guard'; ai.home = [this.pos.x, this.pos.z]; this.stop(); if (ai.onArrive) ai.onArrive(this); return; }
        }
        const [nx, nz] = pts[ai.i % pts.length];
        this.moveTo(nx, nz, { attackMove: ai.mode !== 'convoy' });
      } else if (!this.order || (this.order.type !== 'attack' && (!this.path || !this.path.length))) {
        this.moveTo(px, pz, { attackMove: ai.mode !== 'convoy' });
      }
      // Bei Angriffsbewegung: sichtbare Feinde in der Nähe angreifen
      if (ai.mode === 'attackMove' && !this.type.kamikaze && ai.aggressive) this.aiEngageNearby(ai.aggroRadius || 30);
    } else if (ai.mode === 'guard') {
      if (!ai.home) ai.home = [this.pos.x, this.pos.z];
      const r = ai.radius || 35;
      const hd = Math.hypot(ai.home[0] - this.pos.x, ai.home[1] - this.pos.z);
      if (hd > r * 1.6) { this.moveTo(ai.home[0], ai.home[1]); return; }
      if (!this.order) this.aiEngageNearby(r);
    } else if (ai.mode === 'hunt') {
      if (!this.order || this.order.type !== 'attack') {
        const tgt = this.findKamikazeTarget();
        if (tgt) this.attack(tgt);
        else if (ai.points) { this.ai.mode = 'patrol'; }
      }
    } else if (ai.mode === 'loiter') {
      const [cx, cz] = ai.center;
      const a = (game.time * 0.15 + this.id) % (Math.PI * 2);
      const r = ai.radius || 40;
      this.moveTo(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
    }
  }
  aiEngageNearby(r) {
    if (this.order?.type === 'attack' && this.order.target.alive) return;
    if (this.moveMode === 'hold') return; // V3-M2: Stellung halten
    let best = null, bd = r;
    for (const u of this.game.units) {
      if (u.side === this.side || u.side === 'N' || !u.alive || u.type.noAutoTarget || !this.isSpotted(u)) continue;
      if (u.type.air && !this.weapons.some((w) => w.def.canAir && w.stock >= 1)) continue;
      if (!this.weapons.some((w) => w.stock >= 1 && this.canWeaponTarget(w.def, u))) continue;
      const d = this.distTo(u);
      if (d < bd) { bd = d; best = u; }
    }
    if (best) {
      const w = this.weapons.find((w) => w.stock >= 1 && this.canWeaponTarget(w.def, best));
      if (w && !this.inRange(w.def, best)) this.attack(best);
    }
  }

  // ---------------- Tod ----------------
  die(killer, silent = false) {
    this.alive = false;
    const game = this.game;
    const fx = game.effects;
    const p = this.pos;
    const type = this.type;
    if (this.ring) this.ring.visible = false;
    // V5-EMAEL: Betonbauwerke (Bunker, Kasematten, Kuppeln) hinterlassen Trümmer statt eines leeren Kraters
    const fk = this.root?.userData?.fortKind;
    if (fk) {
      fx.explosion(p.x, p.y + 1.2, p.z, 1.8, { crater: false, sound: !silent });
      const rp = this.root.position, ry = this.root.rotation.y;
      game.scene.remove(this.root);
      const ru = fortRuin(fk, Math.round(rp.x * 7 + rp.z * 13 + 5000), game.settings?.quality);
      ru.position.copy(rp); ru.rotation.y = ry; game.scene.add(ru);
      conformFort(ru, game.terrain); // V5-T7b
      fx.addEmitter(ru, 1.5, 45, 1.1);
      return;
    }
    if (type.build) { // Pionierbauwerk: kleine Staubwolke, Rasterfreigabe erledigt game.removeUnit
      fx.explosion(p.x, p.y + 0.6, p.z, 0.7, { crater: false, sound: !silent });
      game.scene.remove(this.root);
      return;
    }
    if (type.infantry) {
      const body = this.model.body;
      game.animations.push({ t: 0, dur: 0.5, fn: (k) => { body.rotation.x = -Math.PI / 2 * k; body.position.y = 0.3 * k; } });
      game.later(30, () => game.scene.remove(this.root));
      return;
    }
    if (type.air) {
      if (silent && this.jammed !== undefined) { /* gestört – stürzt ab */ }
      const v = { vy: 0, spin: rand(3, 8) };
      const root = this.root;
      const t = game.terrain;
      const big = type.key === 'ka52';
      game.animations.push({
        t: 0, dur: 8, fn: (k, dt) => {
          if (root.userData.crashed) return;
          v.vy -= 20 * dt;
          root.position.y += v.vy * dt;
          root.position.x += Math.sin(this.heading) * this.speed * 0.5 * dt;
          root.position.z += Math.cos(this.heading) * this.speed * 0.5 * dt;
          root.rotation.y += v.spin * dt; root.rotation.z += dt * 2;
          if (vrandom() < 0.5) fx.trail(root.position.x, root.position.y, root.position.z, 'missile');
          const g = t.surface(root.position.x, root.position.z);
          if (root.position.y <= g + 0.3) {
            root.userData.crashed = true;
            fx.explosion(root.position.x, g, root.position.z, big ? 2 : 0.6, { water: t.isWater(root.position.x, root.position.z) });
            game.scene.remove(root);
            if (big) { const w = new THREE.Object3D(); w.position.set(root.position.x, g, root.position.z); fx.addEmitter(w, 0.5, 40, 1.2); }
          }
        },
      });
      if (!silent) fx.explosion(p.x, p.y, p.z, big ? 1.2 : 0.5, { crater: false, air: true });
      return;
    }
    if (type.naval) {
      fx.explosion(p.x, p.y + 1, p.z, type.key === 'boat' ? 2 : 1, { crater: false });
      const root = this.root;
      game.animations.push({ t: 0, dur: 6, fn: (k) => { root.position.y = p.y - k * 6; root.rotation.x = k * 0.6; if (k >= 1) game.scene.remove(root); } });
      if (type.key === 'boat') fx.addEmitter(root, 3, 8, 1.5);
      return;
    }
    if (type.bridge) {
      fx.explosion(p.x, p.y + 2, p.z, 3.5, { crater: false });
      for (let i = -1; i <= 1; i++) game.later(0.3 + Math.abs(i) * 0.25, () => fx.explosion(p.x + i * 10, p.y, p.z + rand(-3, 3), 2.5, { crater: false }));
      const root = this.root;
      root.matrixAutoUpdate = true;
      const y0 = root.position.y, sea = game.terrain.seaLevel;
      game.animations.push({
        t: 0, dur: 3, fn: (k) => {
          root.position.y = y0 - (y0 - sea + 3) * k * k;
          root.rotation.z = 0.25 * k; root.rotation.x = 0.08 * k;
          if (k >= 1 && !root.userData.splashed) { root.userData.splashed = true; fx.explosion(p.x, sea, p.z, 3, { water: true, sound: false }); }
        },
      });
      fx.addEmitter(new THREE.Object3D().translateX(p.x).translateY(y0).translateZ(p.z), 0, 40, 2);
      return;
    }
    if (type.key === 'house') {
      fx.explosion(p.x, p.y + 2, p.z, 1.6, { kind: 'building' }); // V6-D: Einsturz-Klang
      game.scene.remove(this.root);
      const r = rubble(this.houseDef.w, this.houseDef.d);
      r.position.copy(p); r.rotation.y = this.heading;
      game.scene.add(r);
      fx.addEmitter(r, 1, 20, 1);
      return;
    }
    // Fahrzeuge & Gebäude
    // Wracks von Bodenfahrzeugen sind Hindernisse: Rasterzellen unter dem Rumpf sperren (Wert 3 = Wrack)
    if (type.vehicle) {
      game.terrain.blockRect(p.x, p.z, this.radius * 1.15, this.radius * 2.3, this.heading, 3);
      game.onObstacleAdded && game.onObstacleAdded(p.x, p.z, this.radius * 1.3);
    }
    const size = type.structure ? 2.2 : type.armor === 'heavy' ? 1.8 : 1.3;
    fx.explosion(p.x, p.y + 1.5, p.z, size, { kind: type.vehicle ? 'vehicle' : type.structure ? 'building' : undefined }); // V6-D: Fahrzeug-/Gebäude-Klang
    if (type.secondary) {
      for (let i = 0; i < 8; i++) game.later(0.3 + i * 0.35, () => fx.explosion(p.x + rand(-6, 6), p.y + rand(0, 3), p.z + rand(-6, 6), rand(0.8, 2.2)));
    }
    wreckify(this.root);
    this.root.matrixAutoUpdate = true;
    if (this.model.turret && type.armor === 'heavy' && vrandom() < 0.6) {
      // Turm fliegt weg ("Jack-in-the-box")
      const tur = this.model.turret;
      const vy = { v: rand(12, 18) }, spin = rand(-4, 4);
      game.animations.push({ t: 0, dur: 2.5, fn: (k, dt) => { vy.v -= 18 * dt; tur.position.y = Math.max(0.5, tur.position.y + vy.v * dt); tur.rotation.x += spin * dt; tur.rotation.z += spin * 0.5 * dt; } });
    }
    fx.addEmitter(this.root, type.structure ? 2 : 1.5, type.structure ? 60 : 35, type.structure ? 1.8 : 1.1);
  }
}

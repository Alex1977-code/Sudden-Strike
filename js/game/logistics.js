// Logistik, Reparatur, Pioniere und Besatzungs-Mechanik (MP-T4b)
//
// Aktiv nur mit game.logistics (mission.logistics === true, Gefechtsmodus). Die Kampagne bleibt unverändert.
//
// Zustände (alles einfache Felder an Unit bzw. Bauwerke als Unit-ähnliche Strukturen in game.units → snapshot-tauglich):
//   Unit.weapons[i].stock/stockMax (Schuss), Unit.fuel/maxFuel (s Fahrzeit), Unit.material/maxMaterial (Pionier),
//   Unit.supply {ammo, fuel, material} (Versorgungs-Lkw), Unit.immobilized, Unit.abandoned (side 'N'), Unit.crew,
//   Unit.job {type,...}, Bauwerke: type.build, Unit.build {progress,time,kind}, Unit.mines, game.charges[] (Zeitzünder).
// Neue Kommandos (alle über game.command validiert):
//   {t:'build', ids, kind, x, z, rot}  (oder {t:'build', ids, target} = Bau fortsetzen). kind: Basis tanktrap|sandbag|trench|
//     minefield + Epochen-Bauten (registerBuildKinds; je Epoche/Fraktion des Pioniers, buildKindsFor(type))
//   {t:'clearmines', ids, x, z} (Minen oder Stacheldraht/NATO-Draht räumen) · {t:'demolish', ids, target} · {t:'bailout', ids}
//   · {t:'crew', ids, target}
// V3-M1: blocksInfantry (Draht) sperrt Infanterie im Pfadraster (gBlocked = 5, BLOCK_WIRE), Fahrzeuge walzen ihn nieder
//   (tactics.js); selfDig-Bauten (Schützenloch) gräbt jede Infanterie selbst ({t:'dig'}); Minenarten mineKind 'at'|'ap',
//   iedResist (MRAP) mindert Minen-/IED-Schaden; Sanitäter heilen immer (auch Kampagne); Bergepanzer reparieren alle Module.
import * as THREE from 'three';
import { UNIT_TYPES } from './unitTypes.js';
import { BLOCK_TRAP, BLOCK_WIRE } from './gamepath.js';
import { vrand as rand, vrandom, srandom } from '../engine/util.js'; // V3-R1: rand/vrandom = Optik (nativ), srand/srandom = Spielzustand (Sim-Strom)
import { LAY_KINDS } from './mines.js'; // V6-B: einzeln gelegte Panzer-/Schützenminen (Typen + Modelle)

export const BUILD_KINDS = ['tanktrap', 'sandbag', 'trench', 'minefield']; // Basis-Bauarten (alle Epochen)
// Registry für Epochen-Bauten: registerBuildKinds(['ww2_barbedwire', …], { era: 'ww2', factions: ['DE', …] })
const BUILD_REG = [];
export function registerBuildKinds(kinds, { era = null, factions = null } = {}) {
  for (const kind of kinds) if (!BUILD_REG.some((e) => e.kind === kind && e.era === era && String(e.factions) === String(factions))) BUILD_REG.push({ kind, era, factions });
}
/** Bauarten, die ein Pioniertyp errichten kann (Basis + Epoche/Fraktion). */
export function buildKindsFor(type) {
  const out = [...BUILD_KINDS];
  for (const e of BUILD_REG) {
    if (out.includes(e.kind) || !UNIT_TYPES[e.kind]?.build) continue;
    if (e.era && e.era !== (type.era || 'modern')) continue;
    if (e.factions && !e.factions.includes(type.faction)) continue;
    out.push(e.kind);
  }
  return out;
}
export const LOGI = {
  tick: 0.25,
  ammoRate: 22,       // Versorgungs-Einheiten/s je Empfänger (Gewicht je Schuss: Waffe.wt)
  fuelRate: 35,       // Fahrzeit-Sekunden/s je Empfänger
  materialRate: 0.34, // Ladungen/s (≈ 3 s je Ladung)
  pointRate: { ammo: 120, fuel: 200, material: 1.5 }, // Nachfüllen des Lkw-Vorrats an Punkten
  fixTime: 6,         // s bis eine zerstörte Kette repariert ist
  clearTime: 3,       // s je Mine (je Pionier)
  fuse: 12,           // s Zeitzünder
  plantTime: 3,
  demolishCost: 2,
  maxBuildPerPlayer: 30,
  mineDmg: { veh: 240, inf: 70 },
  mineDetect: { engineer: 12, recon: 16 },
  pickTime: 4.5,      // s je aufgenommener Mine (je Pionier) – V3-M2
  mineCarry: 16,      // Minen, die ein Pionier höchstens trägt
  bailChance: 0.28, immobChance: 0.15,
  // V6-B: Minen legen ({t:'laymines'}) – in allen Spielmodi; Reparatur-Befehl ({t:'repair'}) und Auto-Reparatur der Bergepanzer
  layTime: { at: 3.2, ap: 2.4 },  // s je Mine (Graben, Scharfmachen, Tarnen)
  laySpacing: { at: 5.5, ap: 3.6 }, // m zwischen den Minen eines gezogenen Feldes
  layMax: 24,                      // Minen je Befehl
  restockRate: 0.25,               // Minen/s je Pionier am Versorgungs-Lkw
  restockMat: 0.5,                 // Baumaterial je Mine (nur Logistikmodus, aus dem Lkw-Vorrat)
  repairFocus: 2.2,                // Reparaturtempo am befohlenen Ziel (Mehrfaches)
  autoRepairR: 45,                 // m: untätige Bergepanzer fahren beschädigte eigene Fahrzeuge in diesem Umkreis selbst an
};
const MINE_W = { vs: { soft: 1, light: 1, heavy: 0.75, air: 0, struct: 1 }, name: 'Mine', mine: true };
const CHARGE_W = { vs: { soft: 1, light: 1, heavy: 1, air: 0, struct: 1 }, name: 'Sprengladung' };
// K1: Verursacher ohne Einheit (Mine, Ladung) mit Typangabe – Verlustprotokolle zeigten „?“. key/name wie bei Einheitentypen.
const SRC_T = { at: { key: 'mine_at', name: 'Panzermine', source: true }, ap: { key: 'mine_ap', name: 'Schützenmine', source: true },
  mine: { key: 'mine', name: 'Mine', source: true }, charge: { key: 'demo_charge', name: 'Sprengladung', source: true } };
const mineSrcType = (m, mk) => SRC_T[mk] || (m.type.key === 'minefield' ? SRC_T.mine : { key: m.type.key, name: m.type.name, source: true });
const d2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
// K1: Verlassenes KI-Gerät (Geschütz, Fahrzeug) gilt für Zähler und Siegbedingungen als ausgeschaltet, bis es wieder besetzt wird.
// Missionen zählen ihre Ziele über Tags (g.countTag, missionkit trig killed, eigene Filter u.alive && u.tags.has(…)); ein verlassenes
// Geschütz blieb mit seinen Tags „lebend“ stehen (Adlerhorst-Flak, Pandschir-Flak, Krynky-Artillerie …). Die Tags ruhen deshalb in
// u._abTags: Besetzt die eigene Seite wieder, kommen sie zurück; übernimmt die Gegenseite, verfallen sie (wie bisher onCaptured).
// Nur Gerät von KI-Spielern bzw. ohne Besitzer: Markierungen menschlicher Spieler (Schutzziele …) bleiben unverändert.
export function restTags(g, u, owner) {
  if (!u.tags?.size || u._abTags) return;
  if (owner !== null && owner !== undefined && !g.playerById(owner)?.ai) return;
  u._abTags = u.tags; u.tags = new Set();
}
export function wakeTags(u, side) {
  const t = u._abTags;
  if (!t) return;
  u._abTags = null;
  if (side && side === u.prevSide) { for (const k of u.tags) t.add(k); u.tags = t; }
}

export class Logistics {
  constructor(game) {
    this.g = game;
    this.acc = 0;
    this.covers = [];     // fertige Deckungs-Bauwerke (gecacht)
    this.mineList = [];
    this.stats = { supplied: 0, repaired: 0, built: 0, mines: 0, bailouts: 0, captured: 0, demolished: 0, cleared: 0 };
  }
  get on() { return this.g.logistics; }

  // V7-M: Kampagne „nur Munition“ – hat der Spieler keinen Versorgungs-Lkw, stellt das Spiel einen epochenpassenden zum Start hinter die Truppe
  // (Opt-out: mission.supplyTruck === false, z. B. Luftlande-/Marinemissionen; dort gilt mission.stockMul = größerer Startvorrat).
  // Kein Zufall (deterministisch), Kernarmee ignoriert ihn (_coreSkip), Tag 'ammoTruck'.
  ensureTruck() {
    const g = this.g, m = g.mission, ls = g.localSide;
    if (!g.ammoOnly || !m || m.supplyTruck === false) return null;
    const own = g.units.filter((u) => u.alive && u.side === ls && !u.type.structure && !u.abandoned && !u.type.rail);
    if (this._truckDone) return null;
    if (own.some((u) => u.supply)) { this._truckDone = true; return null; }
    const ground = own.filter((u) => !u.type.air && !u.type.naval && !u.type.cp);
    if (ground.length < 2) return null; // Truppe erscheint erst per Skript: update() versucht es nach 5 s noch einmal
    this._truckDone = true;
    if (ground.length < own.length * 0.5) return null;
    // Typ: Epoche/Fraktion der meisten eigenen Bodeneinheiten
    const cnt = new Map(); let best = null;
    for (const u of ground) { const k = (u.type.era || 'modern') + '|' + (u.type.faction || (/^(e_|ru_|m_ru)/.test(u.type.key) ? 'RU' : 'UA')); cnt.set(k, (cnt.get(k) || 0) + 1); if (!best || cnt.get(k) > cnt.get(best)) best = k; }
    const [era, fac] = best.split('|');
    let key = null;
    if (era === 'modern') key = fac === 'RU' ? 'ru_supply' : 'ua_supply';
    else key = Object.keys(UNIT_TYPES).sort().find((k) => { const t = UNIT_TYPES[k]; return t.supply && t.era === era && t.faction === fac && t.vehicle && !t.rail && !t.air && !t.unmanned; });
    if (!key || !UNIT_TYPES[key]) return null;
    // Standort: Schwerpunkt der Bodentruppe, 18 m abgewandt vom Gegner-Schwerpunkt, auf begehbarem Gelände (Ring-Suche, feste Reihenfolge)
    const cx = ground.reduce((a, u) => a + u.pos.x, 0) / ground.length, cz = ground.reduce((a, u) => a + u.pos.z, 0) / ground.length;
    const en = g.units.filter((u) => u.alive && u.side !== ls && u.side !== 'N' && !u.type.structure && !u.type.air);
    let ex = 0, ez = 0; if (en.length) { ex = en.reduce((a, u) => a + u.pos.x, 0) / en.length; ez = en.reduce((a, u) => a + u.pos.z, 0) / en.length; }
    let dx = cx - ex, dz = cz - ez; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl; if (!en.length) { dx = 0; dz = 1; }
    const T = g.terrain, ok = (x, z) => { const k = T.cellIndex(x, z); return k >= 0 && !T.gWater[k] && !T.gBlocked[k] && T.inBounds(x, z, -12); };
    let px = cx + dx * 18, pz = cz + dz * 18;
    search: for (let r = 0; r <= 60; r += 6) for (let a = 0; a < 12; a++) { const x = cx + dx * 18 + Math.cos(a * 0.5236) * r, z = cz + dz * 18 + Math.sin(a * 0.5236) * r; if (ok(x, z)) { px = x; pz = z; break search; } }
    const head = Math.atan2(ex - px, ez - pz) || 0;
    const u = g.spawn(key, ls, px, pz, { heading: head, tags: ['ammoTruck'] });
    u._coreSkip = true; u.autoTruck = true;
    return u;
  }

  // ---------- Hauptschleife (4×/s) ----------
  update(dt) {
    const g = this.g;
    this.acc += dt;
    if (this.acc < LOGI.tick) return;
    const step = this.acc; this.acc = 0;
    const trucks = [], repairers = [], medics = [];
    this.covers.length = 0; this.mineList.length = 0;
    for (const u of g.units) {
      if (!u.alive) continue;
      const t = u.type;
      if (t.build) { if (u.build?.progress >= 1) { if (t.build.cover) this.covers.push(u); if (t.build.mines) this.mineList.push(u); } continue; }
      if (u.side === 'N') continue;
      if (u.supply || (t.supply && !u.abandoned)) trucks.push(u); // V6-B: auch ohne Logistikmodus (Minen-Nachschub)
      if (t.repair) repairers.push(u);
      if (t.medic) medics.push(u);
    }
    if (g.ammoOnly && !this._truckDone && g.time >= 5) { this.ensureTruck(); this._truckDone = true; } // V7-M: Spätstarter (Truppe per Skript)
    if (g.ammoOn) { // V7-M: Munition-Nachschub auch im Kampagnenmodus „nur Munition“ (Treibstoff: nur maxFuel > 0, also nur im vollen Logistikmodus)
      this.supplyTick(step, trucks);
      this.pointTick(step, trucks);
    }
    // V6-B: Bergepanzer reparieren in allen Spielmodi (Kampagne eingeschlossen), Pioniere füllen Minen am Lkw auf
    if (repairers.length) { this.repairTick(step, repairers); this.autoRepair(repairers); }
    this.restockMines(step);
    if (medics.length) this.medicTick(step, medics); // Sanitäter heilen immer (auch Kampagne)
    if (this.mineList.length) this.mineTick(step);
    if (g.charges?.length) this.chargeTick(step);
  }

  // ---------- Versorgung ----------
  // Lkw füllt Munition/Treibstoff/Baumaterial eigener und verbündeter Einheiten (gleiches Team) im Radius auf
  supplyTick(step, trucks) {
    const g = this.g;
    for (const tr of trucks) {
      const s = tr.supply, r2 = tr.type.supply.radius ** 2;
      if (!s) continue; // V6-B: Kampagnen-Lkw ohne Vorrat (nur Minen-Nachschub)
      if (s.ammo <= 0 && s.fuel <= 0 && s.material <= 0) continue;
      for (const u of g.units) {
        if (u === tr || !u.alive || u.side !== tr.side || u.type.structure || u.type.air || u.abandoned) continue;
        if (d2(u.pos.x, u.pos.z, tr.pos.x, tr.pos.z) > r2) continue;
        this.refill(u, s, step, 1, LOGI);
      }
    }
  }
  // Füllt u aus dem Vorrat pool (Objekt mit ammo/fuel/material; unbegrenzt falls Infinity); gibt true zurück, wenn etwas floss
  refill(u, pool, step, k, rates) {
    let moved = false;
    if (pool.ammo > 0) {
      let budget = (rates.ammoRate ?? rates.ammo) * step * k;
      for (const ws of u.weapons) {
        if (ws.stockMax === Infinity || ws.stock >= ws.stockMax || budget <= 0) continue;
        const dry = ws.stock < 1; // V7-E: nur eine leergeschossene Waffe darf nach dem Nachschub schneller nachladen
        const wt = ws.def.wt || 1;
        const rounds = Math.min(ws.stockMax - ws.stock, budget / wt, pool.ammo / wt);
        if (rounds <= 0) continue;
        ws.stock += rounds; budget -= rounds * wt;
        if (pool.ammo !== Infinity) pool.ammo -= rounds * wt;
        moved = true;
        if (dry && ws.def.ammo && ws.ammo <= 0) ws.reloadT = Math.min(ws.reloadT, 1); // V7-E: vorher bei jedem Nachfüllen → Magazinwechsel (z. B. Patriot 35 s) in 1 s neben jedem Lkw
      }
    }
    if (pool.fuel > 0 && u.maxFuel && u.fuel < u.maxFuel) {
      const amt = Math.min(u.maxFuel - u.fuel, (rates.fuelRate ?? rates.fuel) * step * k, pool.fuel);
      u.fuel += amt; if (pool.fuel !== Infinity) pool.fuel -= amt; moved = true;
    }
    if (pool.material > 0 && u.maxMaterial && u.material < u.maxMaterial) {
      const amt = Math.min(u.maxMaterial - u.material, (rates.materialRate ?? rates.material) * step * k, pool.material);
      u.material += amt; if (pool.material !== Infinity) pool.material -= amt; moved = true;
    }
    if (pool.ammo > 0 && u.smokeN < u.smokeMax) { u.smokeN = u.smokeMax; moved = true; } // Nebelgranaten/-wurfkörper
    if (moved) { u.lastSupplied = this.g.time; this.stats.supplied++; }
    return moved;
  }
  // Nachschubpunkte der Mission (mission.supplyPoints(g) → [{x,z,r,team,direct}]): Lkw füllen ihren Vorrat auf,
  // bei direct (Spawn/Depot) auch jede Einheit des Teams
  pointTick(step, trucks) {
    const g = this.g;
    const pts = g.mission?.supplyPoints?.(g);
    if (!pts || !pts.length) return;
    for (const pt of pts) {
      const r2 = pt.r * pt.r;
      for (const u of g.units) {
        if (!u.alive || u.side !== pt.team || u.type.structure || u.type.air || u.abandoned) continue;
        if (d2(u.pos.x, u.pos.z, pt.x, pt.z) > r2) continue;
        if (u.supply) {
          const max = u.type.supply;
          u.supply.ammo = Math.min(max.ammo, u.supply.ammo + LOGI.pointRate.ammo * step);
          u.supply.fuel = Math.min(max.fuel, u.supply.fuel + LOGI.pointRate.fuel * step);
          u.supply.material = Math.min(max.material, u.supply.material + LOGI.pointRate.material * step);
        }
        if (pt.direct) this.refill(u, { ammo: Infinity, fuel: Infinity, material: Infinity }, step, 1, LOGI);
      }
    }
  }
  // Reparatur (Bergepanzer): Fahrzeuge im Radius, auch verlassene (side 'N'); zerstörte Ketten nach fixTime
  repairTick(step, repairers) {
    const g = this.g;
    for (const rp of repairers) {
      const def = rp.type.repair, r2 = def.radius ** 2;
      for (const u of g.units) {
        if (u === rp || !u.alive || !u.type.vehicle || u.type.structure) continue;
        if (u.side !== rp.side && !u.abandoned) continue;
        if (d2(u.pos.x, u.pos.z, rp.pos.x, rp.pos.z) > r2) continue;
        let did = false;
        const k = rp.job?.type === 'repair' && rp.job.target === u.id ? LOGI.repairFocus : 1; // V6-B: befohlenes Ziel schneller
        if (u.hp < u.maxHp) { u.hp = Math.min(u.maxHp, u.hp + u.maxHp * def.rate * step * k); did = true; }
        if (g.tac?.damaged(u)) { u.fixT = (u.fixT || 0) + step * k; did = true; if (u.fixT >= LOGI.fixTime) { const imm = u.immobilized; g.tac.repairOne(u); u.fixT = 0; if (imm && !u.immobilized) g.alertTo(u.owner, `${u.name}: Kette instand gesetzt`, 2); } } // Kette, Motor, Waffe, Turm, Besatzung
        if (did) {
          u.lastRepaired = g.time; u.repairedBy = rp.id; rp.working = g.time; this.stats.repaired++;
          // V6-B: sichtbare Reparatur – Schweißfunken am Fahrzeug (nur Optik)
          if (g.effects?.fire && vrandom() < 0.7) {
            const a = vrandom() * 6.28, r = u.radius * 0.7, x = u.pos.x + Math.sin(a) * r, z = u.pos.z + Math.cos(a) * r, y = u.pos.y + 0.8 + vrandom();
            g.effects.fire.emit(x, y, z, 0, 0.2, 0, 0.9, 0.18, 0.7, 0.85, 1, 1, { heat: 1 }); // Schweißlicht
            for (let i = 0; i < 7; i++) g.effects.fire.emit(x, y, z, rand(-4, 4), rand(1.5, 5), rand(-4, 4), rand(0.22, 0.4), rand(0.25, 0.5), 1, 0.85, 0.5, 1, { drag: 0.4, grav: 14, heat: 0.8 });
          }
        }
      }
    }
  }
  // V6-B: untätige Bergepanzer (kein Befehl, keine Bewegung) fahren beschädigte eigene Fahrzeuge in der Nähe selbst an
  autoRepair(repairers) {
    const g = this.g, R2 = LOGI.autoRepairR ** 2;
    for (const rp of repairers) {
      if (rp.job || rp.order || rp.moving || rp.path?.length || rp.queue?.length || rp.ai || rp.retreat || rp.cantMove || rp.side === 'N' || rp.moveMode === 'hold') continue; // „Stellung halten“: bleibt stehen
      let best = null, bd = R2;
      for (const u of g.units) {
        if (u === rp || !u.alive || !u.type.vehicle || u.type.structure || u.type.air || u.side !== rp.side || u.towedBy) continue;
        if (!(u.hp < u.maxHp * 0.9 || g.tac?.damaged(u))) continue;
        const d = d2(u.pos.x, u.pos.z, rp.pos.x, rp.pos.z);
        if (d < (rp.type.repair.radius * 0.8) ** 2) { best = null; break; } // schon in Reichweite: Reparatur läuft
        if (d < bd) { bd = d; best = u; }
      }
      if (best) this.assign(rp, { type: 'repair', target: best.id, auto: true });
    }
  }
  // V6-B: Pioniere füllen ihren Minenvorrat am Versorgungs-Lkw auf (alle Spielmodi; im Logistikmodus aus dem Materialvorrat des Lkw)
  restockMines(step) {
    const g = this.g;
    let trucks = null;
    for (const e of g.units) {
      if (!e.alive || !e.type.engineer || e.side === 'N' || (e.minesAT >= e.maxMinesAT && e.minesAP >= e.maxMinesAP)) continue;
      if (!trucks) { trucks = []; for (const u of g.units) if (u.alive && u.type.supply && !u.abandoned && u.side !== 'N') trucks.push(u); }
      if (!trucks.length) return;
      for (const tr of trucks) {
        if (tr.side !== e.side || d2(e.pos.x, e.pos.z, tr.pos.x, tr.pos.z) > (tr.type.supply.radius || 15) ** 2) continue;
        if (tr.supply && tr.supply.material < LOGI.restockMat) continue;
        const amt = LOGI.restockRate * step;
        const before = Math.floor(e.minesAT) + Math.floor(e.minesAP);
        if (e.minesAT < e.maxMinesAT) e.minesAT = Math.min(e.maxMinesAT, e.minesAT + amt);
        else e.minesAP = Math.min(e.maxMinesAP, e.minesAP + amt);
        if (tr.supply) tr.supply.material = Math.max(0, tr.supply.material - amt * LOGI.restockMat);
        if (Math.floor(e.minesAT) + Math.floor(e.minesAP) > before) e.lastSupplied = g.time;
        break;
      }
    }
  }
  medicTick(step, medics) {
    const g = this.g;
    for (const m of medics) {
      const def = m.type.medic, r2 = (def.radius || 10) ** 2;
      if (m.panicT > 0 || m.garrison && !m.type.structure) continue; // in Panik / im Haus: keine Versorgung draußen
      for (const u of g.units) {
        if (!u.alive || !u.type.infantry || u.side !== m.side || u.hp >= u.maxHp || u.garrison) continue;
        if (d2(u.pos.x, u.pos.z, m.pos.x, m.pos.z) > r2) continue;
        u.hp = Math.min(u.maxHp, u.hp + (def.rate || 2.5) * step); // nie über 100 %
        u.healedT = g.time;
      }
    }
  }

  // ---------- Treffer: Kette zerstört, Besatzung steigt aus ----------
  // (Ketten-/Modulschäden je Trefferzone: tactics.js moduleHit – in allen Spielmodi)
  onVehicleHit(u, amount, src) {
    // V6-A: in allen Spielmodi (Kampagne: Missions-Schutzziele steigen nie von selbst aus)
    if (u.abandoned || u.invulnerable || u.owner === null || !this.canLeave(u) || (!this.on && u.tags.has('protect'))) return;
    const frac = u.hp / u.maxHp;
    if ((frac < 0.2 || (u.immobilized && frac < 0.5)) && amount >= u.maxHp * 0.02 && srandom() < LOGI.bailChance) this.bailOut(u);
  }
  canBail(u) { return u.alive && !u.abandoned && !u.type.unmanned && u.type.vehicle && !u.type.structure && !u.invulnerable && (u.hp < u.maxHp * 0.25 || u.immobilized || (u.maxFuel > 0 && u.fuel <= 0)); }
  // V6-A: Besatzung kann jedes bemannte Landfahrzeug/Geschütz auf Befehl verlassen (nicht aufgeprotzt, kein Zug/Roboter)
  canLeave(u) { return u.alive && !u.abandoned && !u.type.unmanned && u.type.vehicle && !u.type.structure && !u.invulnerable && !u.train && !u.type.rail && !u.towedBy && !(u.limberT > 0); }
  // Besatzung steigt aus: 2–3 Infanteristen, Fahrzeug wird neutral „verlassen“ (kein Wrack)
  bailOut(u) {
    const g = this.g;
    if (!u.alive || u.abandoned || u.type.unmanned) return false; // Roboter (UGV) haben keine Besatzung
    const side = u.side, owner = u.owner;
    const n = u.type.armor === 'heavy' ? 3 : 2;
    const key = g.trans?.crewKeyFor ? g.trans.crewKeyFor(u, side) : (g.mission?.crewKey?.[side] || (side === 'UA' ? 'ua_crew' : 'e_crew')); // V3-R3/V6-A: Besatzung der Epoche/Fraktion
    if (u.cargo?.length) g.trans?.unloadAll(u); // V6-A: Insassen sitzen mit ab
    u.abandoned = true; u.prevSide = side; u.prevOwner = owner;
    u.side = 'N'; u.owner = null;
    restTags(g, u, owner); // K1: zählt nicht mehr als lebender Gegner
    u.order = null; u.path = null; u.moving = false; u.job = null; u.ai = null; u.crew = 0; u.holdFire = false;
    for (const ws of u.weapons) ws.target = null;
    u.seenBy = { UA: true, RU: true };
    u.root.visible = true;
    if (u.ring) u.ring.visible = false;
    if (g.selected.includes(u)) g.select(g.selected.filter((s) => s !== u));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + u.heading + 0.6;
      const r = u.radius + 1.6;
      const cx = u.pos.x + Math.sin(a) * r, cz = u.pos.z + Math.cos(a) * r;
      const c = g.spawn(key, side, cx, cz, { owner, heading: a });
      c.crewOf = u.id;
      c.moveTo(cx + Math.sin(a) * 5, cz + Math.cos(a) * 5);
      if (g.isAIOwned(c)) c.ai = null;
    }
    this.stats.bailouts++;
    g.emit('bailout', u, side, owner);
    g.sayTo(side, 'Funk', `${u.name}: Besatzung hat das Fahrzeug verlassen!`, 3);
    return true;
  }
  maxCrew(u) { return u.type.armor === 'heavy' ? 3 : 2; }
  // Infanterist übernimmt ein verlassenes Fahrzeug: gehört danach dem Team/Spieler des Infanteristen
  takeOver(t, inf) {
    const g = this.g;
    const prev = t.prevSide;
    wakeTags(t, inf.side); // K1: gleiche Seite → Tags zurück, Gegenseite → verfallen
    t.abandoned = false; t.side = inf.side; t.owner = inf.owner; t.crew = 1; t.holdFire = false;
    t.seenBy = { UA: t.side === 'UA', RU: t.side === 'RU' };
    for (const ws of t.weapons) ws.target = null;
    t.order = null; t.path = null;
    this.stats.captured++;
    g.trans?.onCaptured?.(t, inf, prev); // V6-A: Missions-Markierungen/KI nach Seitenwechsel
    g.emit('vehicleCaptured', t, inf);
    g.sayTo(t.side, 'Funk', `${t.name} übernommen!`, 2.5); g.uiTo(t.side, 'obj');
    if (prev && prev !== t.side) g.alertTo(prev, `⚠ ${t.name} wurde vom Feind übernommen!`, 3);
    this.board(inf);
    g.updateVision(0, true);
  }
  board(inf) {
    const g = this.g;
    inf.alive = false; inf.job = null;
    g.removeUnit(inf);
    g.scene.remove(inf.root);
    if (inf.ring) { g.scene.remove(inf.ring); inf.ring = null; }
  }

  // ---------- Platzierung / Bauwerke ----------
  footprintOk(kind, x, z, rot) {
    const g = this.g, T = g.terrain, def = UNIT_TYPES[kind].build;
    if (!T.inBounds(x, z, -12)) return false;
    const c = Math.cos(rot), s = Math.sin(rot);
    const hw = def.w / 2, hd = def.d / 2;
    for (const [lx, lz] of [[0, 0], [hw, hd], [-hw, hd], [hw, -hd], [-hw, -hd], [hw, 0], [-hw, 0]]) {
      const px = x + lx * c + lz * s, pz = z - lx * s + lz * c;
      const k = T.cellIndex(px, pz);
      if (k < 0 || T.gWater[k] || T.gBlocked[k] === 1 || T.gBlocked[k] === 3 || T.gBlocked[k] === 2) return false;
      if (kind === 'tanktrap' && T.gBlocked[k] === BLOCK_TRAP) return false;
    }
    for (const u of g.units) {
      if (!u.alive || !u.type.build) continue;
      if (Math.hypot(u.pos.x - x, u.pos.z - z) < (u.radius + UNIT_TYPES[kind].radius) * 0.7) return false;
    }
    return true;
  }
  countBuilds(owner) { let n = 0; for (const u of this.g.units) if (u.alive && u.type.build && !u.type.selfDig && !u.type.laid && u.owner === owner) n++; return n; } // V6-B: gelegte Einzelminen zählen nicht
  // Panzersperren (gBlocked = 4) und fertigen Draht (gBlocked = 5) in das Pfadraster eintragen: nur freie Zellen, alle neu
  rebuildTraps() {
    const T = this.g.terrain;
    for (let i = 0; i < T.gBlocked.length; i++) if (T.gBlocked[i] === BLOCK_TRAP || T.gBlocked[i] === BLOCK_WIRE) T.gBlocked[i] = 0;
    for (const u of this.g.units) {
      if (!u.alive || !u.type.build) continue;
      if (u.type.build.blocks === true) this.blockTrap(u);
      else if (u.type.build.blocksInfantry && u.build?.progress >= 1) this.blockTrap(u, BLOCK_WIRE, 1.2); // Rand ≥ halbe Zelle: keine Lücke an den Enden
    }
  }
  blockTrap(u, val = BLOCK_TRAP, margin = 2.2) {
    const T = this.g.terrain, d = u.type.build;
    const c = Math.cos(u.heading), s = Math.sin(u.heading);
    const M = margin; // Sicherheitsabstand: Fahrzeuge (Radius ≈ 3 m) halten Abstand zum Bauwerk; Draht: Infanterie-Radius
    const r = Math.hypot(d.w, d.d) / 2 + M + 2;
    const [ci, cj] = T.cellOf(u.pos.x, u.pos.z);
    const cr = Math.ceil(r / 2);
    for (let j = cj - cr; j <= cj + cr; j++) for (let i = ci - cr; i <= ci + cr; i++) {
      if (i < 0 || j < 0 || i >= T.gw || j >= T.gw) continue;
      const [cx, cz] = T.cellCenter(i, j);
      const dx = cx - u.pos.x, dz = cz - u.pos.z;
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) <= d.w / 2 + M && Math.abs(lz) <= d.d / 2 + M) { const k = j * T.gw + i; if (T.gBlocked[k] === 0) T.gBlocked[k] = val; }
    }
  }
  // Bauwerk aus dem Spiel genommen (zerstört, abgebaut, Minen aufgebraucht)
  onBuildingGone(u) {
    if (u.type.build?.blocks || u.type.build?.blocksInfantry) this.rebuildTraps();
  }
  removeBuilding(u) {
    if (!u.alive) return;
    u.alive = false;
    this.g.scene.remove(u.root);
    this.g.removeUnit(u);
  }
  setProgress(u, k) {
    u.build.progress = Math.min(1, k);
    u.hp = Math.max(1, Math.round(u.maxHp * (0.3 + 0.7 * u.build.progress)));
    u.root.scale.set(1, 0.3 + 0.7 * u.build.progress, 1);
    u.root.updateMatrix();
  }

  // ---------- Kommandos ----------
  assign(u, job) { u.job = job; u.order = null; u.path = null; } // laufende Bewegung verwerfen, der Auftrag steuert selbst
  command(p, cmd, units) {
    const g = this.g;
    const fin = (v) => typeof v === 'number' && Number.isFinite(v);
    switch (cmd.t) {
      case 'build': return this.cmdBuild(p, cmd, units, fin);
      case 'clearmines': case 'pickmines': {
        // V3-M2: pickmines = Minen aufnehmen (in den Vorrat des Pioniers, u.mineStock), sonst räumen (auch Draht)
        const pick = cmd.t === 'pickmines';
        const eng = units.filter((u) => u.type.engineer && !u.abandoned && (!pick || (u.mineStock || 0) < LOGI.mineCarry));
        if (!eng.length || !fin(cmd.x) || !fin(cmd.z)) return false;
        let m = null, bd = pick ? 14 : 9;
        for (const u of g.units) {
          if (!u.alive || !(u.type.build?.mines || (!pick && u.type.build?.blocksInfantry))) continue; // Minen oder Draht
          if (!(u.side === p.team || u.seenBy[p.team])) continue;
          const d = Math.hypot(u.pos.x - cmd.x, u.pos.z - cmd.z);
          if (d < bd) { bd = d; m = u; }
        }
        if (!m) return false;
        for (const e of eng) this.assign(e, { type: 'clear', target: m.id, pick: pick || undefined });
        return true;
      }
      case 'demolish': {
        const eng = units.filter((u) => u.type.engineer && !u.abandoned);
        const t = g.unitById(cmd.target);
        if (!eng.length || !t || !t.alive || !t.type.structure || t.type.cp || t.invulnerable || t.side === p.team) return false;
        if (t.side !== 'N' && !g.fowFor(p.team).isExplored(t.pos.x, t.pos.z)) return false;
        if (eng.reduce((s, e) => s + e.material, 0) < LOGI.demolishCost) return false;
        for (const e of eng) this.assign(e, { type: 'demolish', target: t.id, phase: 'go', t: 0 });
        return true;
      }
      case 'laymines': return this.cmdLayMines(p, cmd, units, fin); // V6-B
      case 'repair': { // V6-B: Bergepanzer fährt zum beschädigten Fahrzeug und repariert es (schneller als im Vorbeifahren)
        const rps = units.filter((u) => u.type.repair && !u.abandoned && !u.cantMove);
        const t = g.unitById(cmd.target);
        if (!rps.length || !t || !t.alive || !t.type.vehicle || t.type.structure || t.type.air) return false;
        if (t.side !== p.team && !t.abandoned) return false;
        if (!(t.hp < t.maxHp || g.tac?.damaged(t))) return false;
        for (const u of rps) this.assign(u, { type: 'repair', target: t.id });
        if (p.id === g.localPlayerId) g.effects.marker(t.pos.x, t.pos.z, 0x5dff8a, 1, t.radius + 1.5);
        return true;
      }
      case 'bailout': {
        let any = false;
        for (const u of units) if (this.canLeave(u)) any = this.bailOut(u) || any; // V6-A: jederzeit auf Befehl
        return any;
      }
      case 'crew': {
        const t = g.unitById(cmd.target);
        const inf = units.filter((u) => u.type.infantry && !u.type.air);
        if (!inf.length || !t || !t.alive || !t.type.vehicle || t.type.structure) return false;
        if (!t.abandoned && t.side !== p.team) return false; // nur verlassene oder eigene (Nachbesetzen) Fahrzeuge
        // V6-A: nur so viele, wie das Fahrzeug Besatzung braucht – Besatzungen (Panzerfahrer) zuerst, dann die nächsten
        const isCrew = (u) => !!(u.type.isCrew || /_crew$/.test(u.type.key));
        const dd = (u) => d2(u.pos.x, u.pos.z, t.pos.x, t.pos.z);
        const need = t.abandoned ? this.maxCrew(t) : Math.max(0, this.maxCrew(t) - (t.crew || 0));
        const pick = inf.filter((u) => !u.carrier).sort((a, b) => (isCrew(b) - isCrew(a)) || (dd(a) - dd(b)) || (a.id - b.id)).slice(0, Math.max(1, need));
        for (const u of pick) this.assign(u, { type: 'crew', target: t.id });
        return pick.length > 0;
      }
    }
    return false;
  }
  // V6-B: Minen legen – {t:'laymines', ids, kind:'at'|'ap', x, z, x2?, z2?}: Einzelmine bei (x,z) oder Minenreihe von (x,z) nach
  // (x2,z2) (Abstand LOGI.laySpacing, leicht versetzt). Die Pioniere teilen die Punkte nach Vorrat auf und legen nacheinander.
  minesOf(u, kind) { return Math.floor((kind === 'at' ? u.minesAT : u.minesAP) || 0) + Math.floor(u.mineStock || 0); }
  layPoints(kind, x, z, x2, z2, max) {
    const T = this.g.terrain, pts = [];
    const ok = (px, pz) => { if (!T.inBounds(px, pz, -6)) return false; const k = T.cellIndex(px, pz); return k >= 0 && !T.gWater[k] && !(T.gBlocked[k] >= 1 && T.gBlocked[k] <= 3); };
    const L = x2 === undefined ? 0 : Math.hypot(x2 - x, z2 - z);
    if (L < 2) { if (ok(x, z)) pts.push([x, z]); return pts; }
    const sp = LOGI.laySpacing[kind], n = Math.min(max, Math.floor(L / sp) + 1);
    const ux = (x2 - x) / L, uz = (z2 - z) / L;
    for (let i = 0; i < n; i++) {
      const o = (i % 2 ? 1 : -1) * (kind === 'ap' ? 0.9 : 1.2); // versetzt (zwei Reihen)
      const px = x + ux * sp * i - uz * o, pz = z + uz * sp * i + ux * o;
      if (ok(px, pz)) pts.push([px, pz]);
    }
    return pts;
  }
  cmdLayMines(p, cmd, units, fin) {
    const kind = cmd.kind === 'ap' ? 'ap' : cmd.kind === 'at' ? 'at' : null;
    if (!kind || !fin(cmd.x) || !fin(cmd.z)) return false;
    const eng = units.filter((u) => u.type.engineer && !u.abandoned && !u.garrison && this.minesOf(u, kind) > 0);
    if (!eng.length) return false;
    const total = eng.reduce((s, u) => s + this.minesOf(u, kind), 0);
    const pts = this.layPoints(kind, cmd.x, cmd.z, fin(cmd.x2) && fin(cmd.z2) ? cmd.x2 : undefined, fin(cmd.z2) && fin(cmd.x2) ? cmd.z2 : undefined, Math.min(LOGI.layMax, total));
    if (!pts.length) return false;
    // nächster Pionier beginnt am Anfang der Reihe; Punkte zusammenhängend nach Vorrat verteilen
    eng.sort((a, b) => d2(a.pos.x, a.pos.z, pts[0][0], pts[0][1]) - d2(b.pos.x, b.pos.z, pts[0][0], pts[0][1]) || a.id - b.id);
    let i = 0;
    for (const e of eng) {
      if (i >= pts.length) { if (!e.queue?.length) e.job = e.job?.type === 'lay' ? null : e.job; continue; }
      const share = Math.min(this.minesOf(e, kind), Math.ceil((pts.length - i) / Math.max(1, eng.length - eng.indexOf(e))));
      const mine = pts.slice(i, i + share); i += share;
      if (mine.length) this.assign(e, { type: 'lay', kind, pts: mine, t: 0 });
    }
    this.stats.layOrders = (this.stats.layOrders || 0) + 1;
    return true;
  }
  cmdBuild(p, cmd, units, fin) {
    const g = this.g;
    const eng = units.filter((u) => u.type.engineer && !u.abandoned);
    if (!eng.length) return false;
    if (cmd.target !== undefined && cmd.kind === undefined) { // Bau fortsetzen
      const t = g.unitById(cmd.target);
      if (!t || !t.alive || !t.build || t.build.progress >= 1 || t.side !== p.team) return false;
      for (const e of eng) this.assign(e, { type: 'build', target: t.id });
      return true;
    }
    if (typeof cmd.kind !== 'string' || !fin(cmd.x) || !fin(cmd.z)) return false;
    const able = eng.filter((e) => buildKindsFor(e.type).includes(cmd.kind)); // Epoche/Fraktion des Pioniers
    if (!able.length) return false;
    eng.length = 0; eng.push(...able);
    const rot = fin(cmd.rot) ? cmd.rot : 0;
    const def = UNIT_TYPES[cmd.kind].build;
    if (this.countBuilds(p.id) >= LOGI.maxBuildPerPlayer) return false;
    // V3-M2: Minenfelder aus aufgenommenen Minen (statt Material), wenn die Pioniere genug tragen
    const fromStock = def.mines > 0 && eng.reduce((s, e) => s + (e.mineStock || 0), 0) >= def.mines;
    if (!fromStock && eng.reduce((s, e) => s + e.material, 0) < def.cost - 1e-6) return false;
    if (!this.footprintOk(cmd.kind, cmd.x, cmd.z, rot)) return false;
    // Material (bzw. Minen) von den nächsten Pionieren abbuchen
    let need = fromStock ? def.mines : def.cost;
    for (const e of [...eng].sort((a, b) => d2(a.pos.x, a.pos.z, cmd.x, cmd.z) - d2(b.pos.x, b.pos.z, cmd.x, cmd.z))) {
      if (fromStock) { const take = Math.min(e.mineStock || 0, need); e.mineStock -= take; need -= take; }
      else { const take = Math.min(e.material, need); e.material -= take; need -= take; }
      if (need <= 1e-6) break;
    }
    if (fromStock) this.stats.reused = (this.stats.reused || 0) + def.mines;
    const u = g.spawn(cmd.kind, p.team, cmd.x, cmd.z, { owner: p.id, rot, noBlock: true, build: { progress: 0, time: def.time, kind: cmd.kind }, mines: def.mines || 0 });
    this.setProgress(u, 0.02);
    if (def.hidden && p.team !== g.localSide) u.root.visible = false;
    if (def.blocks) { this.blockTrap(u); g.onObstacleAdded(u.pos.x, u.pos.z, Math.max(def.w, def.d) * 0.6, true); }
    for (const e of eng) this.assign(e, { type: 'build', target: u.id });
    this.stats.built++;
    g.emit('buildStarted', u);
    return true;
  }

  // ---------- Aufträge (Pioniere, Übernahme) – pro Frame aus Unit.update ----------
  updateJob(u, dt) {
    const g = this.g, job = u.job;
    const face = (t) => { const a = Math.atan2(t.pos.x - u.pos.x, t.pos.z - u.pos.z); u.heading = a; };
    if (job.type === 'lay') { this.layStep(u, job, dt); return; } // V6-B
    const t = g.unitById(job.target);
    if (!t || !t.alive) { u.job = null; return; }
    const dist = Math.hypot(t.pos.x - u.pos.x, t.pos.z - u.pos.z);
    switch (job.type) {
      case 'build': {
        if (!t.build || t.build.progress >= 1) { u.job = null; return; }
        if (dist > t.radius * 0.6 + 4) { if (!u.order || u.order.type !== 'move') u._goto(t.pos.x, t.pos.z); return; }
        if (u.order) { u.order = null; u.path = null; }
        face(t);
        u.working = g.time;
        this.setProgress(t, t.build.progress + dt / t.build.time);
        if (vrandom() < dt * 0.8) g.effects.smallHit(t.pos.x + rand(-1.5, 1.5), t.pos.y + 0.6, t.pos.z + rand(-1, 1));
        if (t.build.progress >= 1) {
          if (t.type.build.blocksInfantry) this.rebuildTraps(); // Draht sperrt erst fertig
          g.emit('built', t); g.effects.marker(t.pos.x, t.pos.z, 0x5dff8a, 0.8, 3);
          if (job.dig) u.job = null;
        }
        return;
      }
      case 'clear': {
        if (t.type.build?.blocksInfantry && !t.type.build.mines) { // Draht durchschneiden
          // Abstand zur Drahtfläche (das Pfadraster sperrt die Fläche + 1,2 m für Infanterie)
          const bd = t.type.build, c = Math.cos(t.heading), s = Math.sin(t.heading), dx = u.pos.x - t.pos.x, dz = u.pos.z - t.pos.z;
          const ex = Math.max(0, Math.abs(dx * c - dz * s) - bd.w / 2), ez = Math.max(0, Math.abs(dx * s + dz * c) - bd.d / 2);
          if (Math.hypot(ex, ez) > 3) { if (!u.order || u.order.type !== 'move') u._goto(t.pos.x, t.pos.z); return; }
          if (u.order) { u.order = null; u.path = null; }
          face(t); u.working = g.time;
          job.t = (job.t || 0) + dt;
          if (vrandom() < dt * 0.8) g.effects.smallHit(t.pos.x + rand(-1.5, 1.5), t.pos.y + 0.4, t.pos.z + rand(-0.5, 0.5));
          if (job.t >= 5) { this.stats.cleared++; this.removeBuilding(t); g.emit('wireCleared', t); u.job = null; }
          return;
        }
        if (!t.type.build?.mines) { u.job = null; return; }
        if (dist > Math.max(2.5, t.radius * 0.55)) { if (!u.order || u.order.type !== 'move') u._goto(t.pos.x, t.pos.z); return; }
        if (u.order) { u.order = null; u.path = null; }
        u.working = g.time;
        if (job.pick) {
          // V3-M2: Minen aufnehmen – langsamer als Räumen, wandern in den Vorrat des Pioniers
          const before = Math.ceil(t.mines - 1e-6);
          t.mines -= dt / LOGI.pickTime;
          const got = before - Math.ceil(Math.max(0, t.mines) - 1e-6);
          if (got > 0) { u.mineStock = Math.min(LOGI.mineCarry, (u.mineStock || 0) + got); this.stats.picked = (this.stats.picked || 0) + got; }
          if (u.mineStock >= LOGI.mineCarry && t.mines > 0.0001) { u.job = null; g.alertTo(u.owner, `${u.name}: Minenvorrat voll (${LOGI.mineCarry})`, 2); return; }
        } else t.mines -= dt / LOGI.clearTime;
        if (vrandom() < dt * 0.6) g.effects.smallHit(t.pos.x + rand(-3, 3), t.pos.y + 0.3, t.pos.z + rand(-3, 3));
        if (t.mines <= 0.0001) { this.stats.cleared++; this.removeBuilding(t); g.emit(job.pick ? 'minesPicked' : 'minesCleared', t, u); u.job = null; }
        return;
      }
      case 'demolish': {
        if (job.phase === 'go') {
          if (dist - t.radius * 0.5 > 5) { if (!u.order || u.order.type !== 'move') u._goto(t.pos.x, t.pos.z); return; }
          if (u.order) { u.order = null; u.path = null; }
          job.phase = 'plant'; job.t = 0; return;
        }
        if (job.phase === 'plant') {
          face(t); u.working = g.time;
          job.t += dt;
          if (job.t < LOGI.plantTime) return;
          if (u.material < LOGI.demolishCost) { u.job = null; return; }
          u.material -= LOGI.demolishCost;
          (g.charges ||= []).push({ x: t.pos.x, z: t.pos.z, target: t.id, t: LOGI.fuse, owner: u.owner, side: u.side });
          g.effects.marker(t.pos.x, t.pos.z, 0xff3030, LOGI.fuse, Math.max(3, t.radius * 0.5));
          g.sayTo(u.side, 'Pionier', `Sprengladung gelegt – Zünder ${LOGI.fuse} s. Abstand halten!`, 3);
          g.emit('chargePlanted', t, u);
          // Rückzug
          const a = Math.atan2(u.pos.x - t.pos.x, u.pos.z - t.pos.z);
          u.job = null;
          u.moveTo(t.pos.x + Math.sin(a) * (t.radius + 22), t.pos.z + Math.cos(a) * (t.radius + 22));
        }
        return;
      }
      case 'repair': { // V6-B: Bergepanzer an das Ziel heranfahren, Reparatur selbst läuft in repairTick
        const def = u.type.repair;
        if (!def || u.cantMove && dist > def.radius) { u.job = null; return; }
        if ((t.side !== u.side && !t.abandoned) || !(t.hp < t.maxHp || g.tac?.damaged(t))) {
          if (!job.auto && t.side === u.side) g.alertTo(u.owner, `${u.name}: ${t.name} repariert`, 2);
          u.job = null; return;
        }
        const reach = Math.max(4, Math.min(def.radius * 0.6, def.radius - t.radius * 0.5));
        if (dist > reach) { if (!u.order || u.order.type !== 'move' || d2(u.order.x, u.order.z, t.pos.x, t.pos.z) > 25) u._goto(t.pos.x, t.pos.z); return; }
        if (u.order) { u.order = null; u.path = null; u.moving = false; }
        u.working = g.time;
        return;
      }
      case 'crew': {
        if (!t.type.vehicle) { u.job = null; return; }
        const ownVeh = !t.abandoned && t.side === u.side;
        if (!t.abandoned && !ownVeh) { u.job = null; return; } // inzwischen vom Feind besetzt
        if (dist - t.radius * 0.8 > 2.4) { if (!u.order || u.order.type !== 'move' || d2(u.order.x, u.order.z, t.pos.x, t.pos.z) > 4) u._goto(t.pos.x, t.pos.z); return; }
        if (t.abandoned) this.takeOver(t, u);
        else if (t.crew < this.maxCrew(t)) { t.crew++; this.board(u); }
        else u.job = null;
        return;
      }
    }
    u.job = null;
  }

  // V6-B: Minenleger-Auftrag – zum nächsten Punkt gehen, graben/scharf machen, Mine (Bauwerk mine_at/mine_ap) setzen
  layStep(u, job, dt) {
    const g = this.g;
    const pt = job.pts[0];
    if (!pt || this.minesOf(u, job.kind) <= 0) { u.job = null; if (pt) g.alertTo(u.owner, `${u.name}: keine ${job.kind === 'at' ? 'Panzer' : 'Schützen'}minen mehr – Nachschub am Versorgungs-Lkw`, 2.5); return; }
    const dist = Math.hypot(pt[0] - u.pos.x, pt[1] - u.pos.z);
    if (dist > 1.6) { if (!u.order || u.order.type !== 'move' || d2(u.order.x, u.order.z, pt[0], pt[1]) > 1) { u._goto(pt[0], pt[1]); if (!u.path) { job.pts.shift(); job.t = 0; } } return; }
    if (u.order) { u.order = null; u.path = null; u.moving = false; }
    u.working = g.time;
    job.t += dt;
    if (vrandom() < dt * 1.5) g.effects.smallHit(pt[0] + rand(-0.4, 0.4), g.terrain.surface(pt[0], pt[1]) + 0.2, pt[1] + rand(-0.4, 0.4));
    if (job.t < LOGI.layTime[job.kind]) return;
    job.t = 0; job.pts.shift();
    // belegter Platz (Mine/Bauwerk sehr nah) → überspringen
    for (const o of g.units) if (o.alive && o.type.build && d2(o.pos.x, o.pos.z, pt[0], pt[1]) < 1.2 * 1.2) return;
    const key = job.kind === 'at' ? 'minesAT' : 'minesAP';
    if (u[key] >= 1) u[key] -= 1; else u.mineStock = Math.max(0, (u.mineStock || 0) - 1);
    const m = g.spawn(LAY_KINDS[job.kind], u.side, pt[0], pt[1], { owner: u.owner, noBlock: true, heading: u.heading, build: { progress: 1, time: 1, kind: LAY_KINDS[job.kind] }, mines: 1 });
    if (m.side !== g.localSide) m.root.visible = false;
    this.stats.laid = (this.stats.laid || 0) + 1;
    g.emit('mineLaid', m, u);
    if (!job.pts.length) { u.job = null; g.sayTo(u.owner, 'Pionier', job.kind === 'at' ? 'Panzerminen gelegt.' : 'Schützenminen gelegt.', 1.8); }
  }

  // ---------- Minen ----------
  mineTick(step) {
    const g = this.g;
    for (const m of this.mineList) {
      if (!m.alive) continue;
      const r = m.radius * 0.9, r2 = r * r;
      for (const u of g.units) {
        if (!u.alive || u.type.air || u.type.structure || u.type.naval || u.abandoned || u.side === m.side || u.side === 'N') continue;
        if (d2(u.pos.x, u.pos.z, m.pos.x, m.pos.z) > (m.type.laid && u.type.vehicle ? (r + u.radius * 0.45) ** 2 : r2)) continue; // V6-B: Einzelmine – Kettenbreite zählt
        if (!u.moving || (u.mineCd || 0) > g.time) continue; // nur Einheiten in Bewegung lösen Minen aus
        if (u.job?.type === 'clear' && u.job.target === m.id) continue; // Räumende Pioniere lösen nichts aus
        const veh = u.type.vehicle;
        const mk = m.type.build.mineKind || m.type.mineKind; // 'at' Panzermine (Infanterie zu leicht) · 'ap' Schützenmine
        if (mk === 'at' && !veh) continue;
        u.mineCd = g.time + 2.2;
        const victimSide = u.side; // V7-P1: vor dem Schaden merken – steigt die Besatzung aus, ist u.side danach 'N'
        g.effects.explosion(u.pos.x, u.pos.y + 0.3, u.pos.z, veh ? 0.9 : 0.5, { crater: false });
        const dmg = (veh ? LOGI.mineDmg.veh : LOGI.mineDmg.inf) * (mk === 'ap' && veh ? 0.25 : mk === 'at' ? 1.4 : 1);
        g.applyDamage(u, dmg, MINE_W, { pos: m.pos, alive: false, side: m.side, owner: m.owner, type: mineSrcType(m, mk) }, { topAttack: true });
        if (veh && u.alive && mk !== 'ap' && !u.immobilized && srandom() < 0.5 * (1 - (u.type.iedResist || 0))) { u.immobilized = true; u.selfFixT = 0; g.alertTo(u.owner, `⚠ ${u.name}: Mine – Kette zerstört`, 3); }
        m.mines -= 1;
        m.seenBy[victimSide] = true; // Opfer-Team kennt das Minenfeld jetzt
        this.stats.mines++;
        g.emit('mineTriggered', m, u);
        g.sayTo(m.side, 'Pionier', 'Minenfeld hat ausgelöst!', 2);
        g.alertTo(victimSide, '⚠ Minenfeld!', 2.5);
        if (m.mines <= 0.0001) { this.removeBuilding(m); break; }
      }
    }
  }
  // Minenfeld für das Team sichtbar? (eigene immer; gegnerische nach Aufklärung durch Pioniere/Drohnen in der Nähe)
  detectMines(byTeam) {
    for (const m of this.g.units) {
      if (!m.alive || !m.type.build?.hidden) continue;
      for (const team of ['UA', 'RU']) {
        if (m.seenBy[team] || team === m.side) continue;
        for (const o of byTeam[team] || []) {
          const k = o.type.engineer ? LOGI.mineDetect.engineer : (o.type.key === 'recon' || o.type.key === 'orlan') ? LOGI.mineDetect.recon : 0;
          if (k && d2(o.pos.x, o.pos.z, m.pos.x, m.pos.z) < (k + m.radius) ** 2) { m.seenBy[team] = true; break; }
        }
      }
    }
  }

  // ---------- Sprengladungen ----------
  chargeTick(step) {
    const g = this.g;
    for (let i = g.charges.length - 1; i >= 0; i--) {
      const c = g.charges[i];
      c.t -= step;
      if (c.t > 0) continue;
      g.charges.splice(i, 1);
      const t = g.unitById(c.target);
      const src = { pos: new THREE.Vector3(c.x, 0, c.z), alive: false, side: c.side, owner: c.owner, type: SRC_T.charge };
      g.effects.explosion(c.x, g.terrain.surface(c.x, c.z) + 1.5, c.z, 2.4);
      g.effects.shake = Math.max(g.effects.shake || 0, 1.2);
      if (t && t.alive) { g.applyDamage(t, 9000, CHARGE_W, src, { topAttack: true }); this.stats.demolished++; }
      g.splashDamage(c.x, c.z, 9, 500, CHARGE_W, c.side, t, true, c.owner, SRC_T.charge);
      g.emit('chargeDetonated', c);
    }
  }

  // ---------- Deckung ----------
  // Multiplikator auf Schaden für Infanterie hinter Sandsäcken/im Graben (1 = keine Deckung)
  coverMul(u) {
    const c = this.coverOf(u);
    return c ? 1 - c.type.build.cover : 1;
  }
  coverOf(u) {
    if (!this.covers.length || !u.type.infantry) return null;
    let best = null;
    for (const b of this.covers) {
      if (b.side !== u.side) continue;
      if (d2(u.pos.x, u.pos.z, b.pos.x, b.pos.z) > (b.radius + 1) ** 2) continue;
      if (!best || b.type.build.cover > best.type.build.cover) best = b;
    }
    return best;
  }
}

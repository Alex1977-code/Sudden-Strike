// Lagebild des Kommandeurs: nur, was die eigene Seite weiß (eigene Einheiten, sichtbare Gegner, erkundete Bauwerke,
// Marker, Ziele, Brücken). Keine Kenntnis verdeckter Gegner.
import { d2 } from './util.js';

// Von der Mission selbst geführte eigene Einheiten (Kolonnen, Verwundete, Befreite …): der Kommandeur gibt ihnen keine Befehle.
export const SCRIPTED_TAGS = ['convoy', 'column', 'pris', 'civ', 'train'];

export function rangeOf(u) {
  let r = 0;
  for (const w of u.weapons) if (!w.def.airOnly && w.def.kind !== 'charge' && w.def.kind !== 'grenade' && w.def.range > r) r = w.def.range;
  return r;
}
export function isIndirect(u) { return u.weapons.some((w) => w.def.indirect); }
// kann gepanzerte Fahrzeuge ernsthaft gefährden (Pak, Panzer, Lenkflugkörper, Panzerfaust)
export function isAtThreat(u) {
  return u.weapons.some((w) => !w.def.indirect && w.def.kind !== 'charge' && (w.def.vs?.heavy || 0) >= 0.5 && (w.def.dmg || 0) >= 120);
}
export function roleOf(u) {
  const t = u.type;
  if (t.air) return 'air';
  if (t.naval) return 'naval';
  const armed = u.weapons.some((w) => !w.def.airOnly);
  if (u.supply || t.supply) return 'supply';
  if (t.repair) return 'repair';
  if (t.medic) return 'medic';
  if (!(u.speed > 0)) return 'static';
  if (isIndirect(u)) return 'arty';
  if (t.engineer) return 'eng';
  if (t.infantry) return armed ? 'inf' : 'civ';
  if (t.towable) return 'gun';
  if (!u.weapons.length) return 'truck';
  if (!armed) return 'aa';
  return t.armor === 'heavy' ? 'tank' : 'veh';
}

export function sense(g, C) {
  const me = C.me, side = C.side;
  const W = { t: g.time, half: g.terrain.half, units: [], fighters: [], inf: [], armor: [], arty: [], eng: [], support: [], statics: [], air: [], naval: [], carriers: [],
    passive: [], vis: [], visStruct: [], obst: [], wards: [], assets: [], markers: [], bridges: [], engCarried: 0 };
  const fow = g.fowFor(side);
  for (const u of g.units) {
    if (!u.alive) continue;
    if (u.side === side) {
      if (u.type.structure || !(u.speed > 0)) { if (u.name && !u.type.build) W.assets.push(u); }
      if (u.owner !== me || u.type.structure || u.abandoned || u.type.kamikaze) continue;
      if (u.carrier) { if (u.type.engineer) W.engCarried++; continue; }   // aufgesessen
      const st = C.unit(u);
      if (st.tagged === undefined) st.tagged = !!(u.train || u.type.rail || C.passiveTags.some((t) => u.tags.has(t)));
      // von der Mission geführt (Kolonne) oder mit eigener Missions-KI (Verstärkung, die selbst anmarschiert/sichert)
      if (st.tagged || u.ai) { W.passive.push(u); continue; }
      if (st.ward) { W.units.push(u); W.wards.push(u); W.support.push(u); if (u.cargo?.length) W.carriers.push(u); continue; }   // Schützling einer Begleitaufgabe
      W.units.push(u);
      if (u.cargo?.length) W.carriers.push(u);
      const r = st.role;
      if (r === 'air') W.air.push(u);
      else if (r === 'naval') W.naval.push(u);
      else if (r === 'static' || r === 'aa' || r === 'gun') W.statics.push(u);
      else if (r === 'supply' || r === 'repair' || r === 'medic' || r === 'truck' || r === 'civ') W.support.push(u);
      else if (r === 'arty') W.arty.push(u);
      else {
        W.fighters.push(u);
        if (r === 'eng') { W.eng.push(u); W.inf.push(u); } else if (r === 'inf') W.inf.push(u); else W.armor.push(u);
      }
    } else if (u.side !== 'N') {
      if (u.type.structure) {
        const b = u.type.build;
        if (!u.weapons.length && u.seenBy?.[side] && (b?.mines > 0 || b?.blocksInfantry || u.tags.has('sperre'))) { W.obst.push(u); continue; }
        if (u.weapons.length && !u.type.build?.hidden && fow.isExplored(u.pos.x, u.pos.z)) W.visStruct.push(u);
        else if (u.tags.size && !u.type.build?.hidden && !u.type.noAutoTarget && fow.isExplored(u.pos.x, u.pos.z)) W.visStruct.push(u);
        continue;
      }
      if (!u.visibleTo(side)) continue;
      if (u.type.air && u.curAlt > 6) continue;
      W.vis.push(u);
    }
  }
  for (const m of g.mission?.markers || []) if (!m.hidden && Number.isFinite(m.x) && Number.isFinite(m.z)) W.markers.push(m);
  W.bridges = g.mapobj?.br?.list || [];
  W.visNear = (x, z, r) => { const out = []; const rr = r * r; for (const e of W.vis) if (d2(e.pos.x, e.pos.z, x, z) < rr) out.push(e); return out; };
  W.anyVisNear = (x, z, r) => { const rr = r * r; for (const e of W.vis) if (d2(e.pos.x, e.pos.z, x, z) < rr) return true; return false; };
  return W;
}

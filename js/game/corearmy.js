// V7-K: Kernarmee (wie im Original Sudden Strike) – überlebende Einheiten ziehen samt Erfahrung in die nächste Mission
// derselben Kampagne mit.
//
// Grundsatz: Missionen, Skripte und Balance bleiben unverändert. Die Kernarmee spawnt KEINE zusätzlichen Einheiten,
// sondern „besetzt“ gleichartige Starteinheiten der Mission (gleicher Typ → gleiche Rolle → bei Veteranen gleiche Gattung):
// die Starteinheit behält Typ, Position, Tags, KI, id und Insassen – sie übernimmt nur Kennung, Erfahrung und Veteranenstufe.
// Kernarmee-Einträge ohne passende Starteinheit bleiben in der Reserve (nicht eingesetzt) und ziehen unverändert weiter.
// Damit bleiben Einheiten-ids, Missionsziele, Tags und das Handy-Budget exakt wie ohne Kernarmee.
//
// Datenformat (JSON, im Kampagnenfortschritt und im Spielstand-Kontext ctx.core):
//   core = { v: 1, next: <nächste Kennungsnummer>, units: [{ c: id, k: typ, cs: 'Falke-3', xp, vet, kills, ops }] }
//   c = laufende Nummer innerhalb der Kampagne, cs = Rufname, ops = überlebte Einsätze, kills = Abschüsse insgesamt.
//
// API:
//   installCore(game)                 – Laden: game._coreNext (vor game.load setzen) → nach mission.setup angewendet
//                                        (Ereignis 'loaded'); Ergebnis game.coreRes = { matched: [[eintrag, einheit]], reserve: [eintrag] }
//   applyCore(g, core) / coreAfterWin(g, coreIn) – reine Funktionen (keine Zufallsquelle, deterministisch)
//   coreRole(type), coreEligibleType(type), vetStars(n), CORE
//
// Erfasst werden (Sieg): eigene, lebende Boden-Einheiten (Infanterie, Fahrzeuge, gezogene Geschütze), auch Insassen und
// erbeutetes Gerät (übernommen und besetzt). Nicht: Bauwerke, Flugzeuge/Hubschrauber/Drohnen, Boote, Züge, unbemannte/
// Kamikaze-Systeme, Einheiten mit Tag 'temporary' oder 'nocore', verlassenes Gerät.
import { UNIT_TYPES } from './unitTypes.js';
import { TAC } from './tactics.js';

export const CORE = {
  max: 40,          // gespeicherte Einträge je Kampagne (Veteranen zuerst)
  callsigns: ['Falke', 'Wolf', 'Bär', 'Luchs', 'Adler', 'Dachs', 'Fuchs', 'Habicht', 'Elch', 'Marder', 'Uhu', 'Wiesel'],
};

export function coreEligibleType(T) {
  return !!T && (T.infantry || T.vehicle) && !T.structure && !T.air && !T.naval && !T.cp && !T.unmanned && !T.kamikaze && !T.rail && !T.lifetime && !T.airdropOnly;
}
// Rolle (für Epochen-/Fraktionswechsel): aus Typfeldern und Waffenwerten abgeleitet – Gattung (i = Infanterie, v = Fahrzeug/
// Geschütz) + Funktion: i:inf/mg/at/aa/snp/mortar/eng/med/off · v:tank/td/ifv/apc/recon/truck/sup/rep/arty/aa/gun_at/gun_arty/gun_aa
const ROLE_CACHE = new Map();
export function coreRole(T) {
  if (!T) return '';
  let r = ROLE_CACHE.get(T);
  if (r) return r;
  const ws = (T.weaponDefs || []).filter(Boolean);
  const nm = String(T.name || '').toLowerCase();
  const has = (f) => ws.some(f);
  const indirect = has((w) => w.indirect || w.kind === 'artillery' || ((w.minRange || 0) >= 20 && w.kind !== 'sam'));
  const w0 = ws[0] || {};
  const atw = has((w) => w.kind === 'atgm' || ((w.vs?.heavy || 0) >= 0.5 && w.kind !== 'kamikaze' && w.kind !== 'charge')) || /ptrd|panzerbüchse|panzerfaust|bazooka/.test(nm);
  const aa = w0.kind === 'sam' || !!w0.airOnly || (w0.prefer || [])[0] === 'air';
  if (T.infantry) {
    r = T.medic ? 'med' : T.engineer ? 'eng' : T.officer ? 'off' : T.observer ? 'off' : has((w) => w.kind === 'sam') ? 'aa' : atw ? 'at'
      : w0.indirect || w0.kind === 'artillery' || w0.launcher || (w0.kind === 'grenade' && w0.minRange) || /mörser|mortar/.test(nm) ? 'mortar'
      : /scharf|sniper/.test(nm) || has((w) => (w.acc || 0) >= 0.8 && (w.range || 0) >= 40 && (w.burst || 1) <= 1) ? 'snp'
      : ((w0.burst || 1) >= 5 && (w0.range || 0) >= 26) || /\bmg|maschinengewehr|bren|\bbar\b|dp-?28|\bpkm?\b|mg ?42|mg ?34/.test(nm) ? 'mg' : 'inf';
  } else if (T.towable) r = indirect ? 'gun_arty' : aa ? 'gun_aa' : 'gun_at';
  else {
    const tr = (T.transport | 0) > 0, armed = ws.length > 0;
    r = T.supply ? 'sup' : T.repair ? 'rep' : indirect || /himars|mlrs|raketenwerfer|haubitze/.test(nm) ? 'arty' : aa ? 'aa' : T.armor === 'heavy' ? 'tank'
      : atw && !tr && T.armor !== 'soft' ? 'td' : tr && armed && T.armor === 'light' ? 'ifv' : tr && armed ? 'apc' : tr ? 'truck' : armed ? 'recon' : 'truck';
  }
  r = (T.infantry ? 'i:' : 'v:') + r;
  ROLE_CACHE.set(T, r);
  return r;
}
// Ersatzrolle für Veteranen ohne gleichartige Starteinheit (Epochen-/Fraktionswechsel)
const FALLBACK = { 'v:tank': ['v:td'], 'v:td': ['v:tank'], 'v:ifv': ['v:apc', 'v:recon'], 'v:apc': ['v:ifv', 'v:recon'], 'v:recon': ['v:ifv', 'v:apc'], 'v:sup': ['v:truck'], 'v:truck': ['v:sup'], 'v:gun_at': ['v:gun_aa'], 'v:gun_arty': ['v:arty'], 'v:arty': ['v:gun_arty'], 'i:snp': ['i:inf'], 'i:mg': ['i:inf'] };
export const vetStars = (n) => '★'.repeat(Math.max(0, Math.min(3, n | 0)));
export const vetName = (n) => TAC.vet.names[Math.max(0, Math.min(3, n | 0))];
export const callsignOf = (c) => `${CORE.callsigns[(c - 1) % CORE.callsigns.length]}-${Math.floor((c - 1) / CORE.callsigns.length) + 1}`;
const r2 = (v) => Math.round((+v || 0) * 100) / 100;

function humansOf(g) { return g.coop?.humans?.length ? g.coop.humans : [g.localPlayerId]; }
function sideOf(g) { return g.coop?.team || g.localSide; }
// alle eigenen Einheiten einschließlich Insassen, in fester Reihenfolge (Spawn-Reihenfolge, Insassen direkt nach dem Fahrzeug)
function ownUnits(g) {
  const out = [], seen = new Set();
  const add = (u) => { if (!u || seen.has(u.id)) return; seen.add(u.id); out.push(u); };
  for (const u of g.units) { add(u); for (const q of u.cargo || []) add(q); }
  return out;
}
function eligibleUnit(g, u, side, humans) {
  return u.alive && u.side === side && !u.abandoned && coreEligibleType(u.type) && !u.tags?.has('temporary') && !u.tags?.has('nocore')
    && (u.owner === null || u.owner === undefined || humans.includes(u.owner));
}
const byRank = (a, b) => (b.vet | 0) - (a.vet | 0) || (b.xp || 0) - (a.xp || 0) || a.c - b.c;
export function normCore(core) {
  if (!core || typeof core !== 'object' || !Array.isArray(core.units)) return null;
  const units = core.units.filter((e) => e && UNIT_TYPES[e.k] && Number.isFinite(+e.c)).map((e) => ({ c: +e.c, k: e.k, cs: String(e.cs || callsignOf(+e.c)), xp: r2(e.xp), vet: Math.max(0, Math.min(3, e.vet | 0)), kills: e.kills | 0, ops: e.ops | 0 }));
  const next = Math.max(+core.next || 1, ...units.map((e) => e.c + 1));
  return { v: 1, next, units };
}

/** Kernarmee auf die Starteinheiten der geladenen Mission legen (nach mission.setup). Keine Zufallsquelle, keine neuen Einheiten. */
export function applyCore(g, core) {
  const res = { matched: [], reserve: [], late: 0 };
  core = normCore(core);
  if (!core || !core.units.length) return res;
  res.reserve = core.units.slice().sort(byRank);
  matchInto(g, res);
  return res;
}
// Freie Kernarmee-Einträge (res.reserve) auf passende eigene Einheiten ohne Kennung legen; liefert die Anzahl neuer Zuordnungen
function matchInto(g, res, fallback = true) {
  if (!res.reserve.length) return 0;
  const side = sideOf(g), humans = humansOf(g);
  // verwundet gestartete Einheiten (Skript, z. B. Verwundete zum Bergen) auslassen
  const slots = ownUnits(g).filter((u) => eligibleUnit(g, u, side, humans) && !u.coreId && !u._coreSkip && u.hp >= u.maxHp * 0.5);
  const taken = new Set(), used = new Set();
  const entries = res.reserve;
  const n0 = res.matched.length;
  const pass = (ok) => {
    for (const e of entries) {
      if (used.has(e.c)) continue;
      const s = slots.find((u) => !taken.has(u) && ok(e, u));
      if (!s) continue;
      taken.add(s); used.add(e.c);
      assign(s, e);
      res.matched.push([e, s]);
    }
  };
  pass((e, u) => u.type.key === e.k);                                       // 1. gleicher Typ
  pass((e, u) => coreRole(u.type) === coreRole(UNIT_TYPES[e.k]));          // 2. gleiche Rolle (Epochen-/Fraktionswechsel)
  if (fallback) pass((e, u) => e.vet >= 1 && (FALLBACK[coreRole(UNIT_TYPES[e.k])] || []).includes(coreRole(u.type))); // 3. Veteranen: verwandte Rolle
  if (fallback) pass((e, u) => e.vet >= 1 && UNIT_TYPES[e.k].infantry && u.type.infantry && coreRole(u.type) === 'i:inf'); // 4. Veteranen-Infanterie → Schützen
  if (fallback) for (const u of slots) if (!taken.has(u)) u._coreSkip = true; // vollständig geprüft – später nicht erneut zuordnen
  res.reserve = entries.filter((e) => !used.has(e.c));
  return res.matched.length - n0;
}
function assign(u, e) {
  // V7-M: Munition/Vorrat wird nicht in der Kernarmee gespeichert – die Einheit der nächsten Mission startet mit vollem Munitionsvorrat (aufgefüllt)
  u.coreId = e.c; u.callsign = e.cs;
  u.xp = Math.max(u.xp || 0, e.xp || 0);
  let v = 0; while (v < 3 && u.xp >= TAC.vet.xp[v]) v++;
  u.vet = Math.max(u.vet || 0, e.vet | 0, v);
  u.coreKills = e.kills | 0; u.coreOps = e.ops | 0;
  if (u.name === u.type.name) u.name = `${u.type.name} „${e.cs}“`;
}

/** Kernarmee nach einem Sieg: Überlebende (eingesetzte Kernarmee + neue Einheiten) + nicht eingesetzte Reserve. Gefallene fehlen. */
export function coreAfterWin(g, coreIn, res = g.coreRes) {
  const prev = normCore(coreIn) || { v: 1, next: 1, units: [] };
  const side = sideOf(g), humans = humansOf(g);
  let next = prev.next;
  const out = [], fallen = [];
  const deployed = new Set((res?.matched || []).map(([e]) => e.c));
  const alive = new Set();
  for (const u of ownUnits(g)) {
    if (!eligibleUnit(g, u, side, humans)) continue;
    let c = u.coreId, cs = u.callsign;
    if (!c || alive.has(c)) { c = next++; cs = callsignOf(c); }
    alive.add(c);
    out.push({ c, k: u.type.key, cs, xp: r2(u.xp), vet: u.vet | 0, kills: (u.coreKills | 0) + (u.kills | 0), ops: (u.coreOps | 0) + 1 });
  }
  for (const [e] of res?.matched || []) if (!alive.has(e.c)) fallen.push(e);
  for (const e of res?.reserve || []) if (!alive.has(e.c) && !deployed.has(e.c)) out.push({ ...e }); // Reserve zieht unverändert weiter
  out.sort(byRank);
  const units = out.slice(0, CORE.max);
  return { core: { v: 1, next, units }, fallen, dropped: out.length - units.length };
}

export const CORE_FALLBACK_AT = 30; // s: Ersatzrollen bei der Spätzuordnung erst, wenn die Landung weitgehend abgeschlossen ist
export const CORE_LATE = 60; // s: Einheiten, die per Skript kurz nach dem Start erscheinen (Lastensegler, Hubschrauber, Fallschirm)

export function installCore(game) {
  game.on('beginLoad', (m, demo) => { game.coreIn = demo ? null : normCore(game._coreNext); game._coreNext = null; game.coreRes = null; game._coreFromHost = null; });
  game.on('loaded', () => {
    if (!game.coreIn || game.demo) return;
    try { game.coreRes = applyCore(game, game.coreIn); } catch (e) { console.warn('[Kernarmee]', e); game.coreRes = null; return; }
    // Spätzuordnung: Missionen ohne Starteinheiten bei Ladeende (Luftlandung) – im Simulationstakt, deterministisch (kein Zufall)
    const res = game.coreRes;
    if (res.reserve.length) game.every(1, () => {
      if (game.coreRes !== res || game.ended) return false;
      try { const n = matchInto(game, res, game.time >= CORE_FALLBACK_AT); res.late += n; if (n) game.emit('coreMatched', res); } catch (e) { return false; }
      return res.reserve.length > 0 && game.time < CORE_LATE;
    });
  });
}

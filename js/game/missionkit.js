// V7-LAI: Missions-KI („Gefechtsführung“ der Gegnerseite in Kampagnenmissionen) und Missions-Baukasten für Missionsskripte.
//
// Zwei Teile:
//  1) MissionAI (game.mai) – läuft automatisch in jeder Kampagnenmission (mission.campaignId, nicht Demo/Gefecht/Editor) auf dem
//     Host im Simulationsschritt (deterministisch: nur srandom/srand, Reihenfolge von game.units), Takt je Schwierigkeit
//     (AI_TUNE.tick, Handy-CPU). Sie führt die KI-Einheiten der Gegnerseite in Trupps (Truppe = ein spawnGroup-Aufruf bzw.
//     benachbarte Einzel-Spawns) und ergänzt die Einheiten-KI (unit.updateAI: guard/hold/attackMove …) um:
//       • Deckung: Verteidiger (guard/hold/ohne ai) beziehen zu Beginn Deckung im Umkreis (Haus besetzen, Graben/Schützenloch,
//         Wald, Hauswand, höher gelegene Punkte = Hangstellung); in Gräben halten sie Stellung, sonst kurze Leine (kein weites
//         Nachlaufen ins offene Feuer); Bausteine (defendZone) halten standardmäßig ganz.
//       • Nachbarhilfe: ein ruhiger Nachbartrupp schickt die Hälfte seiner beweglichen Infanterie zur bedrängten Stellung.
//       • Stellungswechsel: niedergehaltene/aus dem Unsichtbaren beschossene Infanterie wechselt in eine Deckung abseits der Bedrohung.
//       • Feuerdisziplin: Pak/Panzerabwehr/Panzer in Verteidigung lauern im Hinterhalt (Feuer frei erst bei ambushK × Reichweite),
//         auf Schwer zusätzlich getarnt (u.setCamo, V7-T).
//       • Rückzug: Trupp mit hohen Verlusten weicht feuernd zur nächsten eigenen Linie aus (statt Tod bis zum letzten Mann) und
//         verstärkt sie; die geräumte Stellung löst bei Besetzung durch den Spieler einen Gegenangriff aus.
//       • Gegenangriff: geht eine Stellung verloren, sammelt die KI Reserven/ruhige Trupps, bereitet mit Mörsern/Artillerie vor
//         und greift die Stellung gemeinsam wieder an (Anzahl/Verzögerung/Stärke je Schwierigkeit).
//       • Steilfeuer (Mörser/Haubitzen auf der Karte) wählt Ansammlungen und erkannte Stellungen statt Einzelziele.
//       • Begleitschutz: Panzer eines angreifenden Trupps warten auf ihre Infanterie (keine Panzer allein in Ortschaften).
//       • Angriffswellen: Umfassung (die Hälfte der Infanterie holt bei Feindkontakt seitlich aus), niedergehaltene Angreifer
//         springen in die nächste Deckung und gehen danach weiter vor.
//       • Bataillonsmörser (außerhalb der Karte, Normal+): Feuerüberfall mit Vorwarnung auf erkannte Ansammlungen/Stellungen
//         (mission.mai = { mortar: false } schaltet ihn ab).
//       • Beschädigte Fahrzeuge ziehen sich zurück (Besatzung repariert Kette/Turm selbst) statt sinnlos zu sterben.
//       • Brückenbau des Spielers (Pioniere mit bridgeJob) wird gezielt bekämpft (Steilfeuer und direkte Waffen in Reichweite).
//     Leicht: Verhalten wie bisher (einsteigerfreundlich, nur Missions-Bausteine aktiv). Normal: alles maßvoll. Schwer/Veteran:
//     schneller, Häuser voll besetzt, Tarnung, mehr und schnellere Gegenangriffe mit Feuervorbereitung, Eingraben nach Rückzug.
//     Missionen können die Automatik abschalten: mission.mai = false (oder { auto: false }); die Ausbildung ist immer ausgenommen.
//  2) Baukasten (export und als game.kit.*) – siehe orchestrator/v7/lai/api.md mit Beispielen:
//       defendZone · ambush · reserve · counterattack · retreatLine · wave · artilleryOnCluster · minefield · wire ·
//       reinforceOnObjective · holdHeight · bridgeDestroyed · blowBridgeOnRetreat · bridgeWatch · droneRecon · fpvStrikes ·
//       ewZone · byDiff · tune
//     Alle Bausteine laufen nur auf dem Host (Online-Clients simulieren nicht) und nutzen nur den Sim-Zufall.
import { srandom, srand, clamp } from '../engine/util.js';
import { UNIT_TYPES } from './unitTypes.js';
import { houseCap, canGarrison, shelteredHouse } from './garrison.js';

// ---------------------------------------------------------------- Schwierigkeit
const HARD = { tick: 1.0, auto: true, cover: true, garrison: 1, hold: 'fort', leash: 26, retreatMode: 'fight', relocate: true, ambushK: 0.6, camo: true, retreatAt: 0.3, counter: 3, counterDelay: 30, counterMax: 10, counterR: 220, arty: true, artyMin: 3, escort: true, vehWithdraw: 0.35, bridgeFire: true, dig: true, prep: true, offmapK: 0.8, react: 0.5, support: true, supportR: 140, bound: true, mortar: { first: 50, cd: 55, shells: 5, min: 4 } };
export const AI_TUNE = {
  // auto=false: Automatik aus (bisheriges Verhalten); Bausteine skalieren über offmapK (Intervall ×) und react (Verzögerung ×)
  easy: { tick: 2.5, auto: false, cover: false, garrison: 0, relocate: false, ambushK: 0, camo: false, retreatAt: 0, counter: 0, counterDelay: 90, counterMax: 4, counterR: 140, arty: false, artyMin: 9, escort: false, vehWithdraw: 0, bridgeFire: false, dig: false, prep: false, offmapK: 1.6, react: 1.6, support: false },
  normal: { tick: 1.5, auto: true, cover: true, garrison: 0.8, hold: 'fort', leash: 32, retreatMode: 'fight', relocate: true, ambushK: 0.7, camo: false, retreatAt: 0.2, counter: 2, counterDelay: 50, counterMax: 6, counterR: 170, arty: true, artyMin: 4, escort: true, vehWithdraw: 0.3, bridgeFire: true, dig: false, prep: false, offmapK: 1, react: 1, support: true, supportR: 110, bound: true, mortar: { first: 60, cd: 65, shells: 4, min: 4 } },
  hard: HARD,
  veteran: { ...HARD, tick: 0.8, counter: 4, counterDelay: 25, counterMax: 12, counterR: 250, artyMin: 2, offmapK: 0.65, react: 0.35, mortar: { first: 40, cd: 45, shells: 6, min: 3 } },
};
const WGT = (u) => (u.type.infantry ? 1 : u.type.armor === 'heavy' || u.armor === 'heavy' ? 3 : 2);
const d2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
const MOB = new Set(['attackMove', 'patrol', 'convoy', 'hunt', 'loiter']);
const isIndirect = (u) => u.weapons.some((w) => w.def.indirect && w.stock >= 1);
const isAT = (u) => u.weapons.some((w) => (w.def.vs?.heavy || 0) >= 0.5 && w.def.kind !== 'grenade' && !w.def.indirect);
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Waffen der Feuerüberfälle (Baukasten artilleryOnCluster)
export const KIT_SHELLS = {
  mortar: { name: 'Mörsergranate', dmg: 95, splash: 5, vs: { soft: 1, light: 0.55, heavy: 0.2, air: 0, struct: 0.35 } },
  howitzer: { name: 'Artilleriegranate', dmg: 170, splash: 6, vs: { soft: 1, light: 0.8, heavy: 0.4, air: 0, struct: 0.5 } },
  rocket: { name: 'Raketensalve', dmg: 110, splash: 7, vs: { soft: 1, light: 1, heavy: 0.55, air: 0, struct: 0.7 } },
};

// ---------------------------------------------------------------- Missions-KI
export class MissionAI {
  constructor(g) {
    this.g = g;
    this.level = g.diff?.id || 'normal';
    this.L = AI_TUNE[this.level] || AI_TUNE.normal;
    if (globalThis.__maiTune) this.L = { ...this.L, ...globalThis.__maiTune }; // Testhaken (missionsim.cjs „tune“)
    const m = g.mission || {};
    this.autoOn = !!(m.campaignId && m.campaignId !== 'tutorial' && !g.demo && m.mai !== false && m.mai?.auto !== false && !m.skirmish); // Ausbildung: nie
    this.acc = 0; this.seq = 0; this.phase = 0;
    this.squads = []; this.sq = new Map(); // unit id → Trupp
    this.ctl = [];                           // Baustein-Steuerungen { step(mai, dt) → false = fertig }
    this.counters = 0; this.lost = new Set();
    this.houses = null;
    this.prof = { ms: 0, n: 0, max: 0 };
    this.stats = { cover: 0, garrison: 0, relocate: 0, retreat: 0, counter: 0, counterUnits: 0, arty: 0, escort: 0, withdraw: 0, ambush: 0, bridge: 0, offmap: 0, fpv: 0, ew: 0, recon: 0 };
  }
  get aiSide() { const ls = this.g.localSide || 'UA'; return ls === 'UA' ? 'RU' : 'UA'; }
  get playerSide() { return this.g.localSide || 'UA'; }
  aiOwner() { return this.g.players.find((p) => p.team === this.aiSide && p.ai) || this.g.playersOfTeam(this.aiSide)[0] || null; }
  isAIUnit(u) {
    if (!u.alive || u.side !== this.aiSide || u.type.structure || u.type.air || u.type.naval || u.type.kamikaze || u.carrier || u.train || u.type.build) return false;
    const p = this.g.playerById(u.owner);
    return !p || !!p.ai;
  }
  statsLine() { const s = this.stats; return `${this.level}${this.autoOn ? '' : '(aus)'} tr=${this.squads.length} dk=${s.cover}/${s.garrison} sw=${s.relocate} hh=${s.ambush} rz=${s.retreat} ga=${s.counter}/${s.counterUnits} sf=${s.arty} bg=${s.escort} fz=${s.withdraw} br=${s.bridge} ar=${s.offmap} fpv=${s.fpv} nh=${s.support || 0} um=${s.flank || 0} sp=${s.bound || 0} mö=${s.mortar || 0}`; }

  // ---- Trupps ----
  adopt(list, role = null, opts = {}) {
    const units = list.filter((u) => u && u.alive && u.side === this.aiSide && !u.type.structure && !u.type.air);
    if (!units.length) return null;
    const s = { id: ++this.seq, units, w0: 0, role: role || this._roleOf(units[0]), home: null, done: false, state: 'idle', contactT: -99, setup: false, opts, line: opts.line || null, lineI: 0 };
    for (const u of units) { this._detach(u); this.sq.set(u.id, s); s.w0 += WGT(u); }
    let x = 0, z = 0; for (const u of units) { x += u.pos.x; z += u.pos.z; } s.home = [x / units.length, z / units.length];
    this.squads.push(s);
    return s;
  }
  // Einheit aus ihrem bisherigen Trupp lösen (Übergabe an Gegenangriff/anderen Trupp)
  _detach(u) {
    const o = this.sq.get(u.id);
    if (!o) return;
    const i = o.units.indexOf(u);
    if (i >= 0) { o.units.splice(i, 1); o.w0 = Math.max(0, o.w0 - WGT(u)); }
    if (!o.units.length) { o.done = true; o.transferred = true; }
    this.sq.delete(u.id);
  }
  _roleOf(u) { return u.ai && MOB.has(u.ai.mode) ? 'mob' : 'def'; }
  _assign(u) {
    const role = this._roleOf(u);
    for (const s of this.squads) if (!s.done && s.role === role && s.units.length < 12 && s.units.length && d2(s.home[0], s.home[1], u.pos.x, u.pos.z) < 22 * 22) { s.units.push(u); s.w0 += WGT(u); this.sq.set(u.id, s); return s; }
    return this.adopt([u], role);
  }

  // ---- Hauptschleife (Host, im Simulationsschritt) ----
  update(dt) {
    const g = this.g;
    if (!g.active || g.ended || g.demo) return;
    this.acc += dt;
    if (this.acc < this.L.tick) return;
    const step = this.acc; this.acc = 0;
    const t0 = now();
    try { this._think(step); } finally { const ms = now() - t0; this.prof.ms += ms; this.prof.n++; if (ms > this.prof.max) this.prof.max = ms; }
  }
  _think(step) {
    const g = this.g, L = this.L, T = g.time;
    const ai = [], pl = [], plVis = [];
    const ps = this.playerSide, as = this.aiSide;
    for (const u of g.units) {
      if (!u.alive) continue;
      if (u.side === ps) { if (!u.type.structure && !u.type.build && !(u.type.air && u.curAlt > 6) && !u.garrison) { pl.push(u); if (u.visibleTo(as)) plVis.push(u); } }
      else if (this.isAIUnit(u)) ai.push(u);
    }
    for (const u of ai) {
      if (!this.sq.has(u.id)) this._assign(u);
      else if (u._maiHold && u.ai && MOB.has(u.ai.mode)) { u.moveMode = null; u._maiHold = false; } // Skript schickt Verteidiger los
    }
    // Trupps auffrischen
    for (const s of this.squads) {
      if (s.done) continue;
      s.units = s.units.filter((u) => u.alive && this.sq.get(u.id) === s);
      if (!s.units.length) { s.done = true; if (!s.transferred) this._onSquadGone(s, pl); continue; }
      let w = 0, x = 0, z = 0; for (const u of s.units) { w += WGT(u); x += u.pos.x; z += u.pos.z; }
      s.w = w; s.cx = x / s.units.length; s.cz = z / s.units.length;
      if (s.units.some((u) => T - (u.lastHit ?? -99) < 6 || T - (u.lastFired ?? -99) < 6)) s.contactT = T;
    }
    // Baustein-Steuerungen (alle Schwierigkeiten)
    if (this.ctl.length) this.ctl = this.ctl.filter((c) => { try { return c.step(this, step, pl, plVis) !== false; } catch (e) { console.warn('[missionkit]', e); return false; } });
    let budget = 5; // Deckung beziehen gestaffelt (Wegsuche teuer – Handy); Bausteine mit cover/garrison auch auf Leicht
    if (T > 0.5) for (const s of this.squads) if (!s.done && !s.setup && budget > 0 && (this.autoOn || s.opts?.cover !== undefined)) budget -= this._setupSquad(s, budget);
    if (!this.autoOn || !L.auto) return;
    this.phase++;
    for (const s of this.squads) {
      if (s.done) continue;
      if (s.role === 'def' || s.role === 'reserve') this._defend(s, pl, plVis);
      else if (s.role === 'mob') { if (L.escort) this._escort(s, plVis); if (L.bound) this._assault(s, plVis); }
      if (L.retreatAt > 0 && s.state !== 'retreat' && s.role !== 'counter') this._checkRetreat(s, pl);
      if (L.support && s.role === 'def' && !s.helped && s.state !== 'retreat' && T - s.contactT < 3 && s.w < s.w0) this._support(s);
    }
    if (L.vehWithdraw > 0) for (const u of ai) this._withdraw(u, pl);
    if (L.arty && plVis.length && (this.phase & 1) === 0) this._artillery(ai, plVis);
    if (L.bridgeFire) this._bridgeFire(ai, plVis);
    if (L.mortar && this.g.mission?.mai?.mortar !== false) this._mortar(ai, plVis);
    // Rückzüge beendet → Trupp an neuer Stelle verteidigt
    for (const s of this.squads) if (!s.done && s.state === 'retreat' && s.units.every((u) => !u.retreat && (!u._maiRt || u._maiRt < T || d2(u.pos.x, u.pos.z, u._maiRx, u._maiRz) < 144))) { for (const u of s.units) u._maiRt = 0; this._arrive(s); }
    if (this.lost.size) this._lostLater(pl);
    if (this.squads.length > 40 && (this.phase & 15) === 0) this.squads = this.squads.filter((s) => !s.done);
  }

  // ---- Deckung beziehen (einmal je Trupp) ----
  // gestaffelt: je Takt höchstens `budget` Wegsuchen (Haus/Deckung), Rest im nächsten Takt (Handy-CPU)
  _setupSquad(s, budget) {
    const L = this.L, o = s.opts || {};
    const forced = o.cover !== undefined || o.garrison !== undefined;
    if (s.role === 'mob' || (!L.auto && !forced)) { s.setup = true; return 0; }
    const coverOn = o.cover ?? L.cover;
    if (s.setupI === undefined) { s.setupI = 0; s.reserved = []; s.gLeft = Math.round(s.units.filter((u) => u.type.infantry).length * (o.garrison ?? L.garrison)); }
    let used = 0;
    while (s.setupI < s.units.length && used < budget) {
      const u = s.units[s.setupI++];
      if (u.cantMove || !u.speed) { this._ambushSetup(u, o); continue; }
      if (!u.type.infantry) { this._ambushSetup(u, o); continue; }
      if (u.garrison || u.garrisonGoal) continue;
      used++;
      if (s.gLeft > 0 && !u.type.officer && this._garrisonNear(u, 30)) { s.gLeft--; continue; }
      if (!coverOn) continue;
      if (this._inCover(u)) { this._hold(u, !!this.g.logi?.coverOf(u), o.hold); continue; }
      const p = this.coverPoint(u, u.pos.x, u.pos.z, 22, null, s.reserved);
      if (p) { s.reserved.push(p); u.moveTo(p[0], p[1]); this._hold(u, false, o.hold); if (u.ai?.mode === 'guard') u.ai.home = [p[0], p[1]]; this.stats.cover++; }
      if (o.dig && this.g.tac) this.g.later(8 + srandom() * 4, () => { if (u.alive && !u.moving && !u.garrison) this.g.command(u.owner, { t: 'dig', ids: [u.id] }); });
    }
    if (s.setupI >= s.units.length) { s.setup = true; s.reserved = null; }
    return used;
  }
  // Stellung halten: hold 'all' = kein Nachlaufen; 'fort' = nur in Gräben/Schützenlöchern, sonst kurze Leine (Wachradius leash m)
  _hold(u, fort = false, force = undefined) {
    const h = force === true ? 'all' : force === false ? 'none' : this.L.hold ?? 'all';
    if (u.ai && u.ai.mode !== 'guard' && u.ai.mode !== 'hold') return;
    if (h === 'all' || (h === 'fort' && fort)) { u.moveMode = 'hold'; u.anchor = null; u._maiHold = true; }
    else if (u.ai?.mode === 'guard' && this.L.leash) u.ai.radius = Math.min(u.ai.radius || 35, this.L.leash);
  }
  _ambushSetup(u, o = {}) {
    const L = this.L;
    const k = o.ambushK ?? L.ambushK;
    if (!(k > 0) || !isAT(u) || u.ambush?.on || u.type.infantry) return;
    const r = Math.max(...u.weapons.map((w) => w.def.range || 0));
    u.ambush = { on: true, range: clamp(r * k, 22, Math.max(22, r)) };
    if ((o.camo ?? L.camo) && u.setCamo) u.setCamo(true);
    this.stats.ambush++;
  }
  _inCover(u) {
    const g = this.g;
    return !!(u.garrison || g.logi?.coverOf(u) || g.terrain.inForest(u.pos.x, u.pos.z) || g.nearHouse(u.pos.x, u.pos.z));
  }
  _houseList() {
    if (!this.houses) this.houses = this.g.units.filter((h) => h.type.key === 'house');
    return this.houses;
  }
  _garrisonNear(u, R) {
    const g = this.g, own = this.aiOwner();
    if (!own) return false;
    let best = null, bd = R * R;
    for (const h of this._houseList()) {
      if (!h.alive || h.hp < h.maxHp * 0.45 || !canGarrison(h) || shelteredHouse(h)) continue; // K1: keine Schutz-/Zivilhäuser
      const d = d2(h.pos.x, h.pos.z, u.pos.x, u.pos.z);
      if (d > bd) continue;
      if (h.occupants?.length && h.garrisonSide !== u.side) continue;
      const pend = g.gar?.pending?.filter((e) => e.house === h).length || 0;
      if ((h.occupants?.length || 0) + pend >= houseCap(h.houseDef || h)) continue;
      bd = d; best = h;
    }
    if (!best) return false;
    const ok = g.command(own.id, { t: 'garrison', ids: [u.id], target: best.id });
    if (ok) this.stats.garrison++;
    return ok;
  }
  // Deckungspunkt im Umkreis R um (x, z): Wald, Hauswand, eigene Gräben/Schützenlöcher, höher gelegen; fern der Bedrohung
  coverPoint(u, x, z, R, threat, reserved = []) {
    const g = this.g, T = g.terrain;
    const h0 = T.height(x, z);
    const covers = g.logi?.covers || [];
    let best = null, bs = 1.6;
    const ux = u.pos.x, uz = u.pos.z;
    const dt0 = threat ? Math.hypot(ux - threat[0], uz - threat[1]) : 0;
    for (let ri = 1; ri <= 4; ri++) {
      const r = R * ri / 4;
      for (let k = 0; k < 12; k++) {
        const a = (k + ri * 0.5) * Math.PI / 6;
        const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
        if (!T.inBounds(px, pz, 6)) continue;
        const ci = T.cellIndex(px, pz);
        if (ci < 0 || T.gBlocked?.[ci] || T.isWater(px, pz)) continue;
        let s = 0;
        if (T.inForest(px, pz)) s += 3;
        if (g.nearHouse(px, pz)) s += 2;
        for (const c of covers) if (c.side === u.side && d2(c.pos.x, c.pos.z, px, pz) < (c.radius + 0.5) ** 2) { s += 4; break; }
        s += clamp((T.height(px, pz) - h0) * 0.35, -1.5, 2);
        s -= Math.hypot(px - ux, pz - uz) * 0.04;
        if (threat) s += clamp((Math.hypot(px - threat[0], pz - threat[1]) - dt0) * 0.08, -2, 1.5);
        for (const q of reserved) if (d2(q[0], q[1], px, pz) < 9) { s -= 3; break; }
        if (s > bs) { bs = s; best = [px, pz]; }
      }
    }
    return best;
  }

  // ---- Verteidiger: Stellungswechsel, Kontakt ----
  _defend(s, pl, plVis) {
    if (!this.L.relocate) return;
    const T = this.g.time;
    for (const u of s.units) {
      if (!u.type.infantry || u.garrison || u.garrisonGoal || u.retreat || u.panicT > 0 || u.cantMove || (u._maiR || 0) > T || (u.ai && MOB.has(u.ai.mode))) continue;
      const pinned = u.supp >= 50 && u.hp < u.maxHp * 0.95;
      const blind = T - (u.lastHit ?? -99) < this.L.tick + 0.2 && !plVis.some((e) => d2(e.pos.x, e.pos.z, u.pos.x, u.pos.z) < 55 * 55);
      if (!pinned && !blind) continue;
      u._maiR = T + 18 + srandom() * 6;
      const th = u.suppX !== undefined ? [u.suppX, u.suppZ] : null;
      const p = this.coverPoint(u, u.pos.x, u.pos.z, 18, th);
      if (!p) continue;
      u.moveTo(p[0], p[1]); this._hold(u, false, s.opts?.hold);
      if (u.ai?.mode === 'guard') u.ai.home = [p[0], p[1]];
      this.stats.relocate++;
    }
  }

  // ---- Nachbarhilfe: ruhiger Nachbartrupp schickt die Hälfte seiner beweglichen Infanterie zur bedrängten Stellung ----
  _support(s) {
    const T = this.g.time, R = this.L.supportR || 110;
    let best = null, bd = R * R;
    for (const o of this.squads) {
      if (o === s || o.done || o.state === 'retreat' || (o.role !== 'def' && o.role !== 'reserve') || T - o.contactT < 15 || o.units.length < 2) continue;
      const d = d2(o.cx, o.cz, s.cx, s.cz);
      if (d < bd) { bd = d; best = o; }
    }
    if (!best) return;
    s.helped = true;
    const mov = best.units.filter((u) => u.type.infantry && !u.garrison && !u.garrisonGoal && !u.cantMove && u.speed > 0 && !this.g.logi?.coverOf(u));
    const send = mov.filter((u, i) => i % 2 === 0 || best.role === 'reserve');
    if (!send.length) return;
    for (const u of send) {
      this._detach(u); s.units.push(u); this.sq.set(u.id, s); s.w0 += WGT(u);
      const x = s.cx + srand(-10, 10), z = s.cz + srand(-10, 10);
      u.moveMode = null; u._maiHold = false;
      u.ai = { mode: 'attackMove', points: [[x, z]], after: 'guard', aggressive: true, aggroRadius: 35, radius: 30 };
      u.order = null; u.ai.t = srandom() * this.L.react;
    }
    this.stats.support = (this.stats.support || 0) + send.length;
  }

  // ---- Angriff: Sprünge von Deckung zu Deckung, Umfassung bei Feindkontakt ----
  _assault(s, plVis) {
    const T = this.g.time;
    const inf = s.units.filter((u) => u.type.infantry && !u.carrier && u.ai && MOB.has(u.ai.mode) && u.ai.mode !== 'convoy');
    if (!inf.length || T - s.contactT > 4) return;
    // Umfassung (einmal je Trupp): die Hälfte der Infanterie geht seitlich ausholend gegen den nächsten erkannten Gegner vor
    if (!s.flanked && inf.length >= 4) {
      const e = nearestOf(plVis, s.cx, s.cz);
      if (e && d2(e.pos.x, e.pos.z, s.cx, s.cz) < 140 * 140) {
        s.flanked = true;
        const dx = e.pos.x - s.cx, dz = e.pos.z - s.cz, L = Math.hypot(dx, dz) || 1, side = srandom() < 0.5 ? -1 : 1;
        const fx = e.pos.x - dx / L * 15 + (-dz / L) * side * 40, fz = e.pos.z - dz / L * 15 + (dx / L) * side * 40;
        if (this.g.terrain.inBounds(fx, fz, 10)) {
          for (const u of inf.filter((q, i) => i % 2 === 1)) { u.ai.points = [[fx + srand(-6, 6), fz + srand(-6, 6)], [e.pos.x, e.pos.z]]; u.ai.i = 0; u.order = null; u.ai.t = 0.2; }
          this.stats.flank = (this.stats.flank || 0) + 1;
        }
      }
    }
    // niedergehaltene Angreifer springen in die nächste Deckung (Richtung Feind) statt im offenen Feld liegen zu bleiben
    for (const u of inf) {
      if (u.supp < 40 || (u._maiB || 0) > T || u.panicT > 0 || this._inCover(u)) continue;
      u._maiB = T + 14;
      const p = this.coverPoint(u, u.pos.x, u.pos.z, 14, null);
      if (!p) continue;
      u.moveTo(p[0], p[1]); u.ai.t = 4 + srandom() * 2; // kurz in Deckung feuern, dann weiter
      this.stats.bound = (this.stats.bound || 0) + 1;
    }
  }
  // ---- Bataillonsmörser (außerhalb der Karte, Normal+): auf erkannte Ansammlungen, mit Vorwarnung ----
  _mortar(ai, plVis) {
    const M = this.L.mortar, T = this.g.time;
    if (!plVis.length || T < (this._mortT ?? M.first)) return;
    let best = null, bs = M.min - 0.01;
    for (const e of plVis) {
      if (e.type.air) continue;
      let sc = 0; for (const f of plVis) if (d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 144) sc += WGT(f);
      if (T - (e.lastFired ?? -99) < 8 && !e.moving) sc += 2;
      if (e.bridgeJob) sc += 4;
      if (sc <= bs) continue;
      if (ai.some((a) => d2(a.pos.x, a.pos.z, e.pos.x, e.pos.z) < 22 * 22)) continue; // eigene Truppen zu nah
      bs = sc; best = e;
    }
    if (!best) { this._mortT = T + 6; return; }
    this._mortT = T + M.cd * (0.85 + srandom() * 0.3);
    this.g.alertTo(this.playerSide, '⚠ Feindliches Mörserfeuer – auseinanderziehen!', 3);
    barrage(this.g, best.pos.x, best.pos.z, { side: this.aiSide, shells: M.shells, weapon: 'mortar', spread: 13, delay: 5 });
    this.stats.mortar = (this.stats.mortar || 0) + 1;
  }

  // ---- Begleitschutz: Panzer warten auf Infanterie ----
  _escort(s, plVis) {
    const inf = s.units.filter((u) => u.type.infantry && !u.carrier);
    if (!inf.length) return;
    let ix = 0, iz = 0; for (const u of inf) { ix += u.pos.x; iz += u.pos.z; } ix /= inf.length; iz /= inf.length;
    const g = this.g;
    for (const v of s.units) {
      if (!v.type.vehicle || v.cargo?.length || !v.weapons.length || v.cantMove || !v.ai || v.order?.type === 'attack') continue;
      if (d2(v.pos.x, v.pos.z, ix, iz) < 28 * 28) continue;
      const town = g.nearHouse(v.pos.x, v.pos.z);
      const foe = plVis.some((e) => d2(e.pos.x, e.pos.z, v.pos.x, v.pos.z) < 90 * 90);
      if (!town && !foe) continue;
      // nur anhalten, wenn der Panzer vor der Infanterie liegt (Richtung Ziel)
      const pts = v.ai.points, tp = pts?.[Math.min(v.ai.i || 0, (pts?.length || 1) - 1)];
      if (tp && d2(v.pos.x, v.pos.z, tp[0], tp[1]) > d2(ix, iz, tp[0], tp[1])) continue;
      v.order = null; v.path = null; v.moving = false;
      v.ai.t = this.L.tick + 0.4;
      this.stats.escort++;
    }
  }

  // ---- Rückzug bei hohen Verlusten zur nächsten Linie ----
  _checkRetreat(s, pl) {
    if (!s.w0 || s.w / s.w0 > (s.opts?.retreatAt ?? this.L.retreatAt) || s.units.length < 1) return;
    if (this.g.time - s.contactT > 8) return;
    if (s.opts?.noRetreat) return;
    let dest = null;
    if (s.line && s.lineI < s.line.length) dest = s.line[s.lineI++];
    else {
      // nächste eigene Linie: Trupp, der weiter vom Spieler entfernt ist als wir
      const near = nearestOf(pl, s.cx, s.cz);
      if (!near) return;
      const dMe = d2(s.cx, s.cz, near.pos.x, near.pos.z);
      let bd = 260 * 260;
      for (const o of this.squads) {
        if (o === s || o.done || o.state === 'retreat' || o.role === 'mob' || o.units.length < 2) continue;
        const dd = d2(o.cx, o.cz, s.cx, s.cz);
        if (dd > bd || dd < 30 * 30) continue;
        const n2 = nearestOf(pl, o.cx, o.cz);
        if (n2 && d2(o.cx, o.cz, n2.pos.x, n2.pos.z) <= dMe) continue;
        bd = dd; dest = [o.cx, o.cz]; s.joinTo = o;
      }
    }
    if (!dest) return;
    const movers = s.units.filter((u) => !u.cantMove && u.speed > 0 && !u.garrison);
    if (!movers.length) return;
    s.state = 'retreat'; s.dest = dest;
    if (s.role === 'def' && s.home && this.L.auto) this.lost.add({ home: s.home }); // geräumte Stellung → Gegenangriff, wenn der Spieler sie besetzt
    for (const u of movers) {
      const x = dest[0] + srand(-8, 8), z = dest[1] + srand(-8, 8);
      u.moveMode = null; if (u.ambush) u.ambush.on = false; u._maiHold = false;
      if (this.L.retreatMode === 'fight') { u._maiRt = this.g.time + 45; u._maiRx = x; u._maiRz = z; } else u.retreat = { x, z }; // fight: weicht feuernd aus
      u.moveTo(x, z);
      if (u.ai) { u.ai.mode = 'guard'; u.ai.home = [x, z]; u.ai.points = null; } else u.ai = { mode: 'guard', home: [x, z], radius: 25 };
    }
    this.stats.retreat++;
    if (this.g.time - (this._rzMsg || -99) > 20) { this._rzMsg = this.g.time; this.g.alertTo(this.playerSide, 'Der Gegner setzt sich ab – Vorsicht vor der nächsten Linie!', 3); }
  }
  _arrive(s) {
    s.state = 'idle'; s.contactT = -99;
    if (s.joinTo && !s.joinTo.done) { for (const u of s.units) { s.joinTo.units.push(u); this.sq.set(u.id, s.joinTo); } s.done = true; s.joinTo.w0 += s.w || 0; return; }
    s.home = s.dest || [s.cx, s.cz]; s.w0 = s.w || s.w0; s.setup = false; s.setupI = undefined; // neu Deckung beziehen
    if (this.L.dig) for (const u of s.units) if (u.type.infantry && !u.garrison) this.g.command(u.owner, { t: 'dig', ids: [u.id] });
  }

  // ---- Verlorene Stellung → Gegenangriff ----
  _onSquadGone(s, pl) {
    if (s.role !== 'def' || !this.autoOn || !this.L.auto || this.counters >= this.L.counter || !s.home) return;
    const [hx, hz] = s.home;
    if (pl.filter((u) => d2(u.pos.x, u.pos.z, hx, hz) < 35 * 35).length < 2) { s.pendingLost = true; this.lost.add(s); return; }
    this.counters++;
    counterattack(this.g, { at: [hx, hz], delay: this.L.counterDelay, units: 'auto', max: this.L.counterMax, radius: this.L.counterR, artyPrep: this.L.prep, auto: true });
  }
  // Stellung später besetzt (Trupp schon vorher gefallen) → ebenfalls Gegenangriff
  _lostLater(pl) {
    for (const s of this.lost) {
      if (this.counters >= this.L.counter || !this.autoOn || !this.L.auto) { this.lost.clear(); return; }
      const [hx, hz] = s.home;
      if (pl.filter((u) => d2(u.pos.x, u.pos.z, hx, hz) < 35 * 35).length >= 2) { this.lost.delete(s); this.counters++; counterattack(this.g, { at: [hx, hz], delay: this.L.counterDelay, units: 'auto', max: this.L.counterMax, radius: this.L.counterR, artyPrep: this.L.prep, auto: true }); }
    }
  }

  // ---- Beschädigte Fahrzeuge ziehen zurück ----
  _withdraw(u, pl) {
    if (!u.type.vehicle || u._maiW || u.cantMove || !u.weapons.length || u.type.towed || u.retreat) return;
    if (!(u.hp < u.maxHp * this.L.vehWithdraw || u.mods?.gun || u.mods?.eng === 2)) return;
    const e = nearestOf(pl, u.pos.x, u.pos.z);
    if (!e || d2(e.pos.x, e.pos.z, u.pos.x, u.pos.z) > 140 * 140) return;
    u._maiW = true;
    const a = Math.atan2(u.pos.x - e.pos.x, u.pos.z - e.pos.z), T = this.g.terrain;
    let x = u.pos.x + Math.sin(a) * 45, z = u.pos.z + Math.cos(a) * 45;
    if (!T.inBounds(x, z, 10)) { x = u.pos.x - Math.sin(a) * 10; z = u.pos.z; }
    u.retreat = { x, z }; u.moveTo(x, z); u.moveMode = null;
    if (u.ai) { u.ai.mode = 'guard'; u.ai.home = [x, z]; u.ai.points = null; }
    this.stats.withdraw++;
  }

  // ---- Steilfeuer auf Ansammlungen / erkannte Stellungen ----
  _artillery(ai, plVis) {
    const T = this.g.time;
    for (const u of ai) {
      if (u.moving || !isIndirect(u)) continue;
      const ot = u.order?.type === 'attack' ? u.order.target : null;
      if (ot?.alive && (u._maiA || 0) > T) continue;
      const w = u.weapons.find((q) => q.def.indirect && q.stock >= 1).def;
      const R = w.range * u.rangeMul(), mn = w.minRange || 0;
      let best = null, bs = this.L.artyMin - 0.01;
      for (const e of plVis) {
        const d = Math.hypot(e.pos.x - u.pos.x, e.pos.z - u.pos.z);
        if (d > R || d < mn) continue;
        let s = 0;
        for (const f of plVis) if (d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 144) s += WGT(f) * ((w.vs?.[f.armor] ?? 0.5) > 0.3 ? 1 : 0.5);
        if (T - (e.lastFired ?? -99) < 8 && !e.moving) s += 2;  // erkannte Stellung
        if (e.bridgeJob) s += 6;
        if (s > bs) { bs = s; best = e; }
      }
      if (best && best !== ot) { u.attack(best); u._maiA = T + 12; this.stats.arty++; }
    }
  }

  // ---- Feuer auf Pioniere beim Brückenbau ----
  _bridgeFire(ai, plVis) {
    const eng = plVis.filter((e) => e.bridgeJob?.kind === 'build' && e.bridgeJob.phase === 'work');
    if (!eng.length) return;
    let n = 0;
    for (const u of ai) {
      if (n >= 6 || u.order?.type === 'attack' || u.garrison) continue;
      const e = nearestOf(eng, u.pos.x, u.pos.z);
      const ws = u.weapons.find((w) => w.stock >= 1 && u.canWeaponTarget(w.def, e));
      if (!ws || !(u.inRange(ws.def, e) || (ws.def.indirect && Math.hypot(e.pos.x - u.pos.x, e.pos.z - u.pos.z) < ws.def.range))) continue;
      if (u.ambush?.on) u.ambush.on = false;
      u.attack(e); n++;
    }
    if (n) this.stats.bridge += n;
  }
}
function nearestOf(list, x, z) { let b = null, bd = Infinity; for (const u of list) { const d = d2(u.pos.x, u.pos.z, x, z); if (d < bd) { bd = d; b = u; } } return b; }

// ---------------------------------------------------------------- Installation (aus difficulty.js)
export function installMissionKit(game) {
  if (game.__maiInstalled) return;
  game.__maiInstalled = true;
  game.kit = KIT;
  // neue KI je Mission (vor mission.setup, damit Bausteine sich anmelden können)
  game.on('preSetup', () => { game.mai = new MissionAI(game); });
  game.on('beginLoad', () => { game.mai = null; });
  // V7-E: nach dem Missionsaufbau keine Bodeneinheit im Wasser (Kampagnenmissionen; z. B. Gruppen, die ein Skript in einen Fluss
  // gesetzt hat) – nur betroffene Einheiten werden auf das nächste Ufer gerückt (Ringsuche, deterministisch, alle anderen unverändert)
  game.on('loaded', () => { if (!game.demo && game.mission?.campaignId && !game.net?.isClient) onLand(game, game.units.filter((u) => u.alive && !u.garrison)); });
  // Trupp = ein spawnGroup-Aufruf
  const sg = game.spawnGroup;
  game.spawnGroup = function (list, side, x, z, opts = {}) {
    const out = sg.call(this, list, side, x, z, opts);
    const m = this.mai;
    if (m && side === m.aiSide && out.length && !opts.noSquad) m.adopt(out.filter((u) => m.isAIUnit(u)), opts.squadRole || null, opts.squad || {});
    return out;
  };
  // Takt im Simulationsschritt (Host / Einzelspieler / Wiederholung – nie auf Online-Clients)
  const ss = game.stepSim;
  game.stepSim = function (dt) {
    const r = ss.call(this, dt);
    if (this.mai && !this.net?.isClient && this.active) this.mai.update(dt);
    return r;
  };
}
// ======================================================================= Baukasten
const mai = (g) => g.mai || (g.mai = new MissionAI(g));
const T_ = (g) => mai(g).L;
/** Wert je Schwierigkeit: byDiff(g, { easy: 1, normal: 2, hard: 3 }) (veteran → hard, fehlend → normal). */
export function byDiff(g, o) { const id = g.diff?.id || 'normal'; return o[id] ?? (id === 'veteran' ? o.hard : undefined) ?? o.normal; }
/** Parameter der Missions-KI für den aktiven Schwierigkeitsgrad (AI_TUNE). */
export function tune(g) { return T_(g); }
const sideOf = (g, s) => s || mai(g).aiSide;
// Einheitenliste: Unit[] | [[typ, n], …] (gespawnt bei (x, z); Anzahl über g.diff.n skaliert, wenn scale) | 'tag:<name>'
function unitsFrom(g, spec, x, z, side, opts = {}) {
  if (!spec) return [];
  if (typeof spec === 'string' && spec.startsWith('tag:')) { const t = spec.slice(4); return g.units.filter((u) => u.alive && u.tags?.has(t) && !u.type.structure); }
  if (Array.isArray(spec) && spec.length && Array.isArray(spec[0])) {
    const list = opts.scale ? spec.map(([k, n]) => [k, g.diff?.n ? g.diff.n(n) : n]) : spec;
    return onLand(g, g.spawnGroup(list, side, x, z, { spacing: opts.spacing || 3.6, cols: opts.cols || 4, heading: opts.heading, ai: opts.ai, tags: opts.tags, noSquad: true })); // V7-E: nie im Wasser
  }
  return Array.isArray(spec) ? spec.filter((u) => u && u.alive) : [];
}
// V7-E: Bodeneinheiten aus Bausteinen (ambush, defendZone, holdHeight, reserve …) nie im Wasser absetzen: liegt eine gespawnte
// Einheit auf einer Wasserzelle (Brückenfahrbahn zählt als Land), rückt sie auf die nächste trockene, nicht gesperrte Zelle
// (Ringsuche in fester Reihenfolge → deterministisch; Einheiten an Land bleiben unverändert).
function onLand(g, us) {
  const T = g.terrain;
  if (!T?.gWater) return us;
  const wet = (x, z) => { const k = T.cellIndex(x, z); return k < 0 || T.gWater[k] === 1; };
  const ok = (x, z) => { const k = T.cellIndex(x, z); return k >= 0 && !T.gWater[k] && !T.gBlocked[k] && T.inBounds(x, z, 4); };
  for (const u of us) {
    if (!u?.alive || u.type.naval || u.type.air || u.type.structure || u.type.build || u.carrier || !wet(u.pos.x, u.pos.z)) continue;
    search: for (let r = 2; r <= 80; r += 2) for (let a = 0; a < 16; a++) {
      const x = u.pos.x + Math.cos(a * Math.PI / 8) * r, z = u.pos.z + Math.sin(a * Math.PI / 8) * r;
      if (ok(x, z)) { u.pos.x = x; u.pos.z = z; u.pos.y = T.height(x, z); u.root?.position.set(x, u.pos.y, z); u.root?.updateMatrix?.(); break search; }
    }
  }
  return us;
}
const faceTo = (x, z, f) => (f ? Math.atan2(f[0] - x, f[1] - z) : undefined);
// Auslöser: fn(g) | { objective, state='done' } | { zone: {x,z,r}, side='UA', min=2 } | { time } | { killed: tag, count } | { never: true }
function trig(g, t) {
  if (!t) return () => true;
  if (typeof t === 'function') return () => !!t(g);
  if (t.objective) return () => g.objState?.(t.objective) === (t.state || 'done') || g.objectives?.find((o) => o.id === t.objective)?.state === (t.state || 'done');
  if (t.zone) { const s = t.side || mai(g).playerSide, n = t.min ?? 2; return () => g.units.filter((u) => u.alive && u.side === s && !u.type.structure && !u.type.air && d2(u.pos.x, u.pos.z, t.zone.x, t.zone.z) < t.zone.r * t.zone.r).length >= n; }
  if (t.time !== undefined) { const t0 = g.time; return () => g.time - t0 >= t.time; }
  if (t.killed) { const tag = t.killed; return () => !g.units.some((u) => u.alive && u.tags?.has(tag)) || (t.count !== undefined && g.units.filter((u) => u.alive && u.tags?.has(tag)).length <= t.count); }
  return () => false;
}

/**
 * Stellung verteidigen: spawnt (oder übernimmt) Einheiten, die Deckung beziehen (Häuser zu `garrison` Anteil, Gräben, Wald,
 * Hauswände, Höhen) und halten. Panzerabwehr/Panzer lauern im Hinterhalt (ambushK × Reichweite), optional getarnt.
 * o = { x, z, r=30, units, side, cover=true, garrison (0..1, Standard je Schwierigkeit), hold=true, dig=false, camo, ambushK,
 *       retreatAt, line: [[x,z],…] (Ausweichstellungen), noRetreat, tag, face: [x,z] } → Trupp
 */
export function defendZone(g, o) {
  const m = mai(g), side = sideOf(g, o.side);
  const us = unitsFrom(g, o.units, o.x, o.z, side, { ai: { mode: 'guard', radius: o.r || 30 }, tags: o.tag ? [o.tag] : undefined, heading: faceTo(o.x, o.z, o.face), scale: o.scale });
  for (const u of us) if (u.ai) u.ai.radius = Math.max(u.ai.radius || 0, o.r || 30); else if (!u.cantMove) u.ai = { mode: 'guard', radius: o.r || 30 };
  const s = m.adopt(us, 'def', { cover: o.cover ?? true, hold: o.hold ?? true, garrison: o.garrison, dig: !!o.dig, camo: o.camo, ambushK: o.ambushK, retreatAt: o.retreatAt, noRetreat: o.noRetreat, line: o.line });
  return s;
}
/**
 * Hinterhalt: Einheiten verdeckt platzieren; sie schießen erst, wenn der Feind näher als `range` m ist (oder sie getroffen werden).
 * o = { x, z, units, range=35, camo=true, face, tag, side } → Einheiten
 */
export function ambush(g, o) {
  const side = sideOf(g, o.side), L = T_(g);
  const us = unitsFrom(g, o.units, o.x, o.z, side, { ai: { mode: 'hold' }, tags: o.tag ? [o.tag] : undefined, heading: faceTo(o.x, o.z, o.face), spacing: o.spacing || 5 });
  const k = L.auto ? (L.react < 1 ? 0.85 : 1) : 1.3;   // Leicht: Feuer früher (Vorwarnung), Schwer: näher heran
  const range = clamp((o.range || 35) * k, 8, 60);
  for (const u of us) {
    u.ambush = { on: true, range };
    if (o.camo !== false && u.setCamo) u.setCamo(true);
    if (u.type.infantry) u.prone = true;
  }
  const s = mai(g).adopt(us, 'def', { cover: false, ambushK: 0 });
  if (s) s.setup = true;
  mai(g).stats.ambush += us.length;
  return us;
}
/** Reserve: wartet verdeckt und wird bevorzugt für Gegenangriffe genutzt. o = { x, z, units, tag, side, radius=20 } → Trupp */
export function reserve(g, o) {
  const side = sideOf(g, o.side);
  const us = unitsFrom(g, o.units, o.x, o.z, side, { ai: { mode: 'guard', radius: o.radius || 20 }, tags: o.tag ? [o.tag] : ['reserve'], heading: faceTo(o.x, o.z, o.face), scale: o.scale });
  const s = mai(g).adopt(us, 'reserve', { cover: true, garrison: 0 });
  return s;
}
/**
 * Gegenangriff: wenn `trigger` eintritt, nach `delay` s (Schwierigkeit skaliert) Kräfte sammeln (Sammelpunkt 50 m vor dem Ziel),
 * Feuervorbereitung (Mörser/Artillerie auf der Karte, optional Feuerüberfall `artyPrep: { shells, weapon, spread }`),
 * dann gemeinsam auf `at` angreifen. units: Unit[] | [[typ,n]] (dann bei `from` gespawnt) | 'tag:x' | 'reserve' | 'auto'
 * (Reserven + ruhige Trupps im Umkreis `radius`, höchstens `max`). o = { trigger, at:[x,z], units, from:[x,z], delay=40,
 * artyPrep, msg, max=8, radius=180, side, onStart(units) } → Steuerobjekt { state }
 */
export function counterattack(g, o) {
  const m = mai(g), L = m.L, side = sideOf(g, o.side);
  const fire = trig(g, o.trigger);
  const c = { state: 'wait', t: 0, units: [], o };
  const delay = (o.delay ?? 40) * (o.auto ? 1 : L.react);
  m.ctl.push({
    step(mm, dt, pl, plVis) {
      const T = g.time;
      if (c.state === 'wait') { if (fire()) { c.state = 'delay'; c.t = T + delay; } return true; }
      if (c.state === 'delay') {
        if (T < c.t) return true;
        c.units = pickForce(g, mm, o, side);
        if (c.units.length < (o.auto ? 3 : 1)) { c.state = 'off'; return false; }
        const [ax, az] = o.at;
        let fx = 0, fz = 0; for (const u of c.units) { fx += u.pos.x; fz += u.pos.z; } fx /= c.units.length; fz /= c.units.length;
        const dd = Math.hypot(fx - ax, fz - az) || 1, rd = Math.min(55, dd * 0.6);
        c.rally = [ax + (fx - ax) / dd * rd, az + (fz - az) / dd * rd];
        const s = mm.adopt(c.units, 'counter'); if (s) s.setup = true;
        for (const u of c.units) {
          u.moveMode = null; u.retreat = null; if (u.ambush) u.ambush.on = false;
          if (u.garrison) g.command(u.owner, { t: 'ungarrison', ids: [u.id] });
          u.ai = { mode: 'attackMove', points: [[c.rally[0] + srand(-6, 6), c.rally[1] + srand(-6, 6)]], after: 'guard', aggressive: false };
          u.order = null; u.ai.t = srandom();
        }
        c.state = 'gather'; c.t = T + 45;
        mm.stats.counter++; mm.stats.counterUnits += c.units.length;
        if (o.onStart) o.onStart(c.units);
        return true;
      }
      c.units = c.units.filter((u) => u.alive);
      if (!c.units.length) { c.state = 'done'; return false; }
      if (c.state === 'gather') {
        const near = c.units.filter((u) => d2(u.pos.x, u.pos.z, c.rally[0], c.rally[1]) < 30 * 30).length;
        if (near >= c.units.length * 0.7 || T > c.t) {
          c.state = 'prep'; c.t = T + 9;
          // Feuervorbereitung: Mörser/Artillerie der KI auf Spielertruppen im Ziel, optional Feuerüberfall
          const tgt = pl.filter((u) => d2(u.pos.x, u.pos.z, o.at[0], o.at[1]) < 40 * 40);
          if (tgt.length) {
            for (const u of g.units) if (mm.isAIUnit(u) && isIndirect(u)) { const e = nearestOf(tgt, u.pos.x, u.pos.z); if (e?.visibleTo(side) || (o.artyPrep && e)) u.attack(e); }
            if (o.artyPrep) barrage(g, o.at[0], o.at[1], { side, shells: o.artyPrep.shells || byDiff(g, { easy: 4, normal: 6, hard: 8 }), weapon: o.artyPrep.weapon || 'mortar', spread: o.artyPrep.spread || 14, delay: 3 });
          } else c.t = T;
          if (o.msg !== false) g.alertTo(mm.playerSide, o.msg || '⚠ Feindlicher Gegenangriff formiert sich!', 4);
        }
        return true;
      }
      if (c.state === 'prep') {
        if (T < c.t) return true;
        for (const u of c.units) { u.ai = { mode: 'attackMove', points: [[o.at[0] + srand(-8, 8), o.at[1] + srand(-8, 8)]], after: 'guard', aggressive: true, aggroRadius: 45, radius: 35 }; u.order = null; u.ai.t = srandom() * 0.5; }
        c.state = 'assault'; c.t = T + 240;
        return true;
      }
      if (c.state === 'assault') { if (T > c.t) { c.state = 'done'; return false; } return true; }
      return false;
    },
  });
  return c;
}
function pickForce(g, m, o, side) {
  if (o.units === 'auto' || o.units === 'reserve' || o.units === undefined) {
    const R = o.radius || 180, max = o.max || 8, [ax, az] = o.at, T = g.time;
    const cand = [];
    for (const s of m.squads) {
      if (s.done || s.state === 'retreat' || !s.units.length) continue;
      if (o.units === 'reserve' && s.role !== 'reserve') continue;
      if (s.role !== 'reserve' && (s.role !== 'def' || T - s.contactT < 20)) continue;
      const d = d2(s.cx, s.cz, ax, az);
      if (d > R * R) continue;
      cand.push([s.role === 'reserve' ? d * 0.25 : d, s]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const [, s] of cand) {
      // ruhige Verteidiger: höchstens die Hälfte abziehen, Reserven ganz
      const take = s.role === 'reserve' ? s.units : s.units.filter((u, i) => i % 2 === 0);
      for (const u of take) { if (out.length >= max) break; if (!u.cantMove && u.speed > 0 && !u.type.towed && !u.garrison) out.push(u); }
      if (out.length >= max) break;
    }
    return out;
  }
  const from = o.from || o.at;
  return unitsFrom(g, o.units, from[0], from[1], side, { scale: o.scale !== false, ai: { mode: 'guard', radius: 20 }, tags: ['counter'] });
}
/** Ausweichlinien: Trupp(s) weichen bei Verlusten (Anteil `at` übrig) nacheinander zu den Punkten aus. o = { squads|squad|tag, lines: [[x,z],…], at=0.45 } */
export function retreatLine(g, o) {
  const m = mai(g);
  const list = o.squads || (o.squad ? [o.squad] : []);
  if (o.tag) for (const s of m.squads) if (s.units.some((u) => u.tags?.has(o.tag)) && !list.includes(s)) list.push(s);
  for (const s of list) { if (!s) continue; s.line = o.lines; s.lineI = 0; s.opts.retreatAt = o.at ?? 0.45; }
  // Ausweichen auch auf Leicht (Missionsabsicht); Prüfung im Takt
  if (!m.L.auto) m.ctl.push({ step(mm, dt, pl) { for (const s of list) if (s && !s.done && s.state !== 'retreat') mm._checkRetreat(s, pl); for (const s of list) if (s && !s.done && s.state === 'retreat' && s.units.every((u) => !u.retreat)) mm._arrive(s); return list.some((s) => s && !s.done); } });
  return list;
}
/**
 * Angriffswelle mit Begleitschutz: Aufklärer voraus (scouts, Abstand `lead` s), Panzer warten auf die Infanterie.
 * o = { units: [[typ,n]], from:[x,z], path: [[x,z],…], scouts=1, lead=20, delay=0, artyPrep, tag, msg, side, after='guard' } → Einheiten
 */
export function wave(g, o) {
  const m = mai(g), side = sideOf(g, o.side);
  const out = [];
  const go = () => {
    if (g.ended) return;
    const us = unitsFrom(g, o.units, o.from[0], o.from[1], side, { scale: o.scale !== false, tags: o.tag ? [o.tag] : ['wave'], spacing: 5, cols: 5, heading: faceTo(o.from[0], o.from[1], o.path?.[0]) });
    const ai = { mode: 'attackMove', points: o.path, aggressive: true, aggroRadius: 45, after: o.after || 'guard' };
    const sc = [...us].filter((u) => !u.cargo?.length).sort((a, b) => (a.type.infantry ? 0 : a.type.armor === 'heavy' ? 2 : 1) - (b.type.infantry ? 0 : b.type.armor === 'heavy' ? 2 : 1) || b.type.speed - a.type.speed).slice(0, o.scouts ?? 1);
    for (const u of us) { u.ai = JSON.parse(JSON.stringify(ai)); if (!sc.includes(u)) u.ai.t = (o.lead ?? 20) * m.L.react; }
    m.adopt(us, 'mob');
    if (o.msg) g.alertTo(m.playerSide, o.msg, 4);
    if (o.artyPrep && o.path?.length) { const p = o.path[o.path.length - 1]; barrage(g, p[0], p[1], { side, shells: o.artyPrep.shells || 6, weapon: o.artyPrep.weapon || 'howitzer', spread: o.artyPrep.spread || 16, delay: 4 }); }
    // Aufklärer melden Sichtkontakt → kurze Aufdeckung für das KI-Team
    m.ctl.push({ step(mm) { const a = sc.filter((u) => u.alive); if (!a.length) return false; for (const u of a) g.addReveal(u.pos.x, u.pos.z, 45, mm.L.tick + 0.5, side); return true; } });
    out.push(...us);
  };
  if (o.delay) g.later(o.delay, go); else go();
  return out;
}
/** Feuerüberfall (sofort): shells Granaten auf (x, z). o = { side, shells=6, weapon='mortar'|'howitzer'|'rocket'|Waffe, spread=12, delay=4 } */
export function barrage(g, x, z, o = {}) {
  const side = sideOf(g, o.side), m = mai(g);
  const w = typeof o.weapon === 'object' ? o.weapon : KIT_SHELLS[o.weapon || 'mortar'] || KIT_SHELLS.mortar;
  const n = o.shells || 6, sp = o.spread || 12, own = m.aiOwner()?.id ?? null;
  for (let i = 0; i < n; i++) g.combat.incomingShell(x + srand(-sp, sp), z + srand(-sp, sp), w, side, (o.delay ?? 4) + i * 0.4, null, w === KIT_SHELLS.mortar ? 1.0 : 1.3, own);
  m.stats.offmap++;
}
/**
 * Artillerie/Mörser (außerhalb der Karte) auf Ansammlungen: alle `interval` s (Schwierigkeit skaliert) auf die größte für das
 * KI-Team sichtbare Ansammlung (≥ min Gewicht in 12 m; Fahrzeug 2–3, Infanterie 1; feuernde Stellungen +2).
 * o = { side, interval=45, shells=6, weapon='mortar', spread=12, min=4, zone: {x,z,r}, spotter: 'tag' (nur solange ein
 * KI-Beobachter mit diesem Tag lebt), until: fn(g)|{objective}, warn=true, first=20 } → Steuerobjekt { stop() }
 */
export function artilleryOnCluster(g, o = {}) {
  const m = mai(g), side = sideOf(g, o.side);
  const c = { next: g.time + (o.first ?? 20) * m.L.react, on: true, stop() { this.on = false; } };
  const until = o.until ? trig(g, o.until) : () => false;
  m.ctl.push({
    step(mm, dt, pl, plVis) {
      if (!c.on || until()) return false;
      if (g.time < c.next) return true;
      if (o.spotter && !g.units.some((u) => u.alive && u.side === side && u.tags?.has(o.spotter))) return true;
      const vis = plVis.filter((u) => !o.zone || d2(u.pos.x, u.pos.z, o.zone.x, o.zone.z) < o.zone.r * o.zone.r);
      let best = null, bs = (o.min ?? 4) * (mm.L.auto ? 1 : 1.25) - 0.01;
      for (const e of vis) {
        let s = 0; for (const f of vis) if (d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 144) s += WGT(f);
        if (g.time - (e.lastFired ?? -99) < 8 && !e.moving) s += 2;
        if (e.bridgeJob) s += 4;
        if (s > bs) { bs = s; best = e; }
      }
      if (!best) { c.next = g.time + 4; return true; }
      if (o.warn !== false) g.alertTo(mm.playerSide, '⚠ Feindliches Artilleriefeuer im Anflug!', 3);
      barrage(g, best.pos.x, best.pos.z, { side, shells: Math.max(2, Math.round((o.shells || 6) * byDiff(g, { easy: 0.7, normal: 1, hard: 1.15 }))), weapon: o.weapon, spread: o.spread, delay: 4.5 });
      c.next = g.time + (o.interval || 45) * mm.L.offmapK;
      return true;
    },
  });
  return c;
}
/** Minenfeld (für den Spieler verborgen): Fläche um (x, z) mit Radius r bzw. Rechteck w×h, density 0..1 (1 = dicht).
 *  kind 'at' (Panzer), 'ap' (Schützen), 'mixed'; side Standard KI. → Minen-Bauwerke */
export function minefield(g, o) {
  const side = sideOf(g, o.side), era = g.mission?.era || 'modern';
  const W = o.w || (o.r || 15) * 2, H = o.h || (o.r || 15) * 2;
  const n = Math.max(1, Math.round(W * H / 81 * (o.density ?? 0.5)));
  const out = [];
  for (let i = 0; i < n; i++) {
    let x = o.x + srand(-W / 2, W / 2), z = o.z + srand(-H / 2, H / 2);
    if (o.r && !o.w) { const a = srand(0, Math.PI * 2), rr = Math.sqrt(srandom()) * o.r; x = o.x + Math.sin(a) * rr; z = o.z + Math.cos(a) * rr; }
    const kind = o.kind === 'mixed' ? (i % 2 ? 'ap' : 'at') : o.kind || 'at';
    const key = era === 'ww2' ? (kind === 'ap' ? 'ww2_mines_ap' : 'ww2_mines_at') : era === 'afghan' && kind !== 'at' && UNIT_TYPES.af_ied ? 'af_ied' : 'minefield';
    if (!UNIT_TYPES[key]) continue;
    out.push(g.spawn(key, side, x, z, { build: { progress: 1, time: 0 } }));
  }
  return out;
}
/** Stacheldraht entlang einer Linie pts [[x,z],…] (alle ~4 m). → Bauwerke */
export function wire(g, pts, o = {}) {
  const side = sideOf(g, o.side), era = g.mission?.era || 'modern';
  const key = era === 'afghan' && UNIT_TYPES.af_concertina ? 'af_concertina' : 'ww2_barbedwire';
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az), rot = Math.atan2(bx - ax, bz - az) + Math.PI / 2;
    for (let s = 0; s < L; s += o.step || 4.2) out.push(g.spawn(key, side, ax + (bx - ax) * s / L, az + (bz - az) * s / L, { build: { progress: 1, time: 0 }, rot }));
  }
  return out;
}
/** Verstärkung als Belohnung: wenn trigger (z. B. { objective: 'brücke' }) eintritt, kommen units bei at an.
 *  o = { trigger, units: [[typ,n]], at:[x,z], to:[x,z] (Marschziel), side (Spieler), msg, delay=0, heading } */
export function reinforceOnObjective(g, o) {
  const m = mai(g), fire = trig(g, o.trigger);
  m.ctl.push({
    step() {
      if (!fire()) return true;
      g.later(o.delay || 0, () => {
        if (g.ended) return;
        const us = g.spawnGroup(o.units, o.side || m.playerSide, o.at[0], o.at[1], { spacing: 4, cols: 4, heading: o.heading ?? faceTo(o.at[0], o.at[1], o.to) });
        if (o.to) for (const u of us) u.moveTo(o.to[0] + srand(-8, 8), o.to[1] + srand(-8, 8));
        g.say?.(o.speaker || 'Funk', o.msg || 'Verstärkung ist eingetroffen!', 4);
        o.onArrive?.(us);
      });
      return false;
    },
  });
}
/**
 * Schlüsselhöhe/Hangstellung: sucht den höchsten Punkt im Umkreis r und eine Stellung am Vorderhang Richtung `face`
 * (2–5 m unter dem Kamm: freies Schussfeld bergab), setzt dort einen Verteidigungstrupp (defendZone).
 * o = { x, z, r=50, face:[x,z], units, side, dig, camo, garrison=0, tag } → { top:[x,z,h], pos:[x,z], squad }
 */
export function holdHeight(g, o) {
  const T = g.terrain, R = o.r || 50;
  let top = [o.x, o.z, T.height(o.x, o.z)];
  for (let dx = -R; dx <= R; dx += 6) for (let dz = -R; dz <= R; dz += 6) {
    if (dx * dx + dz * dz > R * R) continue;
    const x = o.x + dx, z = o.z + dz;
    if (!T.inBounds(x, z, 8) || T.isWater(x, z)) continue;
    const h = T.height(x, z);
    if (h > top[2]) top = [x, z, h];
  }
  let pos = [top[0], top[1]];
  if (o.face) {
    const a = Math.atan2(o.face[0] - top[0], o.face[1] - top[1]);
    for (let s = 4; s <= 40; s += 3) {
      const x = top[0] + Math.sin(a) * s, z = top[1] + Math.cos(a) * s;
      pos = [x, z];
      if (top[2] - T.height(x, z) >= 2.5) break;
    }
  }
  const squad = defendZone(g, { ...o, x: pos[0], z: pos[1], r: Math.max(18, (o.r || 50) * 0.5), garrison: o.garrison ?? 0, units: o.units, face: o.face });
  return { top, pos, squad };
}
const bridgeRef0 = (g, b) => (b && typeof b === 'object' && b.pts ? b : (typeof b === 'object' && b ? g.mapobj?.nearestBridge(b.x, b.z, b.r || 60) : g.mapobj?.bridgeById(b)));
// V7-E: Hinweis für Missionsautoren, wenn eine Brückenangabe ins Leere geht (einmal je Angabe und Mission, sonst stilles Nichtstun)
const bridgeRef = (g, b) => {
  const r = bridgeRef0(g, b);
  if (!r && g.mapobj) {
    const key = (g.mission?.id || '?') + '|' + (typeof b === 'object' && b ? `${b.x},${b.z},${b.r || 60}` : String(b));
    const seen = (g.__kitBridgeWarn ||= new Set());
    if (!seen.has(key)) { seen.add(key); console.warn(`[missionkit] Keine Brücke gefunden für ${typeof b === 'object' && b ? `{x:${b.x}, z:${b.z}, r:${b.r || 60}}` : `id ${b}`} (Mission ${g.mission?.id || '?'}) – Baustein wirkungslos.`); }
  }
  return r;
};
/** Brücke zu Missionsbeginn gesprengt (Umweg, Furt oder Pionierbrücke nötig). b = Brücken-id | { x, z, r } | Brückenobjekt */
export function bridgeDestroyed(g, b) {
  const br = bridgeRef(g, b);
  if (!br || br.state === 'destroyed') return null;
  g.mapobj.destroyBridge(br, 'mission');
  return br;
}
/**
 * Gegner sprengt die Brücke beim Rückzug: sobald trigger eintritt (Standard: ≥ 2 Spielereinheiten näher als 70 m an der Brücke),
 * laufen KI-Pioniere in der Nähe zur Brücke (blowbridge – abschießbar), sonst zündet eine vorbereitete Ladung nach fuse s;
 * erreicht ein Spieler-Pionier vorher die Brückenmitte (< 12 m), ist die Zündleitung gekappt.
 * o = { bridge, trigger, fuse=20 (Schwierigkeit skaliert), msg, side } → Steuerobjekt { state }
 */
export function blowBridgeOnRetreat(g, o) {
  const m = mai(g), side = sideOf(g, o.side);
  const c = { state: 'armed' };
  const br = () => bridgeRef(g, o.bridge);
  const fire = o.trigger ? trig(g, o.trigger) : () => { const b = br(); return !!b && g.units.filter((u) => u.alive && u.side === m.playerSide && !u.type.structure && !u.type.air && d2(u.pos.x, u.pos.z, b.cx, b.cz) < 70 * 70).length >= 2; };
  m.ctl.push({
    step(mm) {
      const b = br();
      if (!b || b.state === 'destroyed') { c.state = 'done'; return false; }
      if (c.state === 'armed') {
        if (!fire()) return true;
        const engs = g.units.filter((u) => mm.isAIUnit(u) && u.type.engineer && d2(u.pos.x, u.pos.z, b.cx, b.cz) < 120 * 120);
        if (engs.length && mm.aiOwner()) g.command(mm.aiOwner().id, { t: 'blowbridge', ids: engs.map((u) => u.id), target: b.id });
        c.state = 'fuse'; c.t = g.time + (o.fuse || 20) * (mm.L.auto ? Math.max(0.75, mm.L.react) : 1.4);
        g.alertTo(mm.playerSide, o.msg || `⚠ Der Gegner bereitet die Sprengung der Brücke vor!`, 4);
        g.markerTo?.(mm.playerSide, b.cx, b.cz, 0xff3030, 6, Math.max(6, b.width || 8));
        return true;
      }
      if (c.state === 'fuse') {
        if (g.units.some((u) => u.alive && u.side === mm.playerSide && u.type.engineer && d2(u.pos.x, u.pos.z, b.cx, b.cz) < 144)) { c.state = 'defused'; g.alertTo(mm.playerSide, '✔ Pioniere haben die Zündleitung gekappt – die Brücke steht!', 4); g.emit('bridgeSaved', b); return false; }
        if (g.time >= c.t) { g.mapobj.destroyBridge(b, 'charge'); c.state = 'blown'; return false; }
        return true;
      }
      return false;
    },
  });
  return c;
}
/** KI bekämpft Brücken-/Pontonbau des Spielers an einer Brücke gezielt (auch auf Leicht, mit `units`/`tag` als Schützen).
 *  o = { bridge, units|tag, side } */
export function bridgeWatch(g, o) {
  const m = mai(g);
  m.ctl.push({
    step(mm, dt, pl, plVis) {
      const b = bridgeRef(g, o.bridge);
      if (!b) return false;
      const eng = plVis.filter((e) => e.bridgeJob && d2(e.pos.x, e.pos.z, b.cx, b.cz) < 60 * 60);
      if (!eng.length) return true;
      const sh = o.tag ? g.units.filter((u) => u.alive && u.tags?.has(o.tag)) : (o.units || []).filter((u) => u.alive);
      for (const u of sh) {
        if (u.order?.type === 'attack' && u.order.target?.alive) continue;
        const e = nearestOf(eng, u.pos.x, u.pos.z);
        if (u.weapons.some((w) => w.stock >= 1 && u.canWeaponTarget(w.def, e) && (u.inRange(w.def, e) || w.def.indirect))) { if (u.ambush) u.ambush.on = false; u.attack(e); mm.stats.bridge++; }
      }
      return true;
    },
  });
}
/**
 * V7-E (aus afghan_isaf/_l2.js von V7-L2 übernommen): zerstörte Brücke als Missionsphase. Brücke bei (x, z) zu Beginn sprengen
 * (Gegner hat sie gesprengt); Pioniere (Befehl „Brücke bauen“, Notbrücke ~40 s) stellen sie wieder her. Damit die Mission auch
 * ohne Pionierbefehl lösbar bleibt, schlägt der Pionierzug des Trosses die Notbrücke nach `wait` s selbst (mit eigenem Pionier
 * vor Ort nach höchstens 25 s), sobald ≥ 2 eigene Einheiten ≤ 30 m an der Brücke stehen und kein Gegner ≤ 70 m ist.
 * o = { r=40, wait=70, side (Spielerseite), speaker, msg, auto=false } – auto: true → der Baustein taktet sich selbst
 * (sonst ruft die Mission step(dt) in ihrem update auf, wie bisher). Rückgabe: { ok() → Brücke befahrbar (oder keine), step(dt), b }.
 */
export function brokenBridge(g, x, z, { r = 40, wait = 70, side = 'UA', speaker = 'Pioniere', msg, auto = false } = {}) {
  const b = bridgeDestroyed(g, { x, z, r });
  const st = { b, t: 0, built: false, said: false };
  if (b) g.on('bridgeBuilt', (bb) => { if (bb === b) { st.built = true; g.say(speaker, msg || 'Notbrücke steht – befahrbar!', 4); } });
  Object.assign(st, {
    ok() { return !st.b || st.b.state !== 'destroyed'; },
    step(dt) {
      const bb = st.b;
      if (!bb || bb.state !== 'destroyed') return;
      const own = g.units.filter((u) => u.alive && u.side === side && !u.type.structure && !u.type.air && Math.hypot(u.pos.x - bb.cx, u.pos.z - bb.cz) < 30);
      const foe = g.units.some((u) => u.alive && u.side !== side && u.side !== 'N' && !u.type.structure && Math.hypot(u.pos.x - bb.cx, u.pos.z - bb.cz) < 70);
      const eng = own.some((u) => u.type.engineer);
      st.t = own.length >= 2 && !foe ? st.t + dt : Math.max(0, st.t - dt * 0.5);
      if (own.length >= 2 && !st.said) { st.said = true; g.say(speaker, 'Brücke gesprengt. Pioniere: „Brücke bauen“ befehlen – sonst setzt der Trosspionierzug nach gut einer Minute eine Notbrücke, solange hier Ruhe herrscht.', 6); }
      if (st.t >= (eng ? Math.min(wait, 25) : wait)) { st.t = 0; g.mapobj.buildBridge(bb); }
    },
  });
  if (auto && b) g.every(0.5, () => { if (st.ok()) return false; st.step(0.5); });
  return st;
}
/** Drohnenaufklärung (moderne Epoche): Aufklärungsdrohne (Orlan) kreist über (x, z) und deckt dem KI-Team auf, solange sie fliegt.
 *  o = { x, z, r=60, side, type='orlan', respawn=0 (s, 0 = nein) } → Steuerobjekt { drone } */
export function droneRecon(g, o) {
  const m = mai(g), side = sideOf(g, o.side);
  const key = o.type ? (UNIT_TYPES[o.type] ? o.type : null) : (g.mission?.era || 'modern') === 'modern' && UNIT_TYPES.orlan ? 'orlan' : null;
  const c = { drone: null, next: 0 };
  const launch = () => {
    if (!key) return;
    const a = side === 'RU' ? -1 : 1, edge = g.terrain.half - 15;
    c.drone = g.spawn(key, side, o.x, a * edge, { ai: { mode: 'loiter', center: [o.x, o.z], radius: o.r || 60 } });
    m.stats.recon++;
  };
  launch();
  m.ctl.push({
    step(mm) {
      if (c.drone?.alive) { g.addReveal(c.drone.pos.x, c.drone.pos.z, (o.r || 60) * 0.7, mm.L.tick + 0.5, side); return true; }
      if (!o.respawn) return false;
      if (!c.next) c.next = g.time + o.respawn * mm.L.offmapK;
      if (g.time >= c.next) { c.next = 0; launch(); }
      return true;
    },
  });
  return c;
}
/** FPV-/Lancet-Angriffe (moderne Epoche): alle interval s count Kamikazedrohnen auf sichtbare Spielerfahrzeuge (sonst
 *  Ansammlungen). EloKa des Spielers (Fähigkeit ew) holt sie herunter. o = { from:[x,z], interval=60, count=2, type, zone, until, side } */
export function fpvStrikes(g, o = {}) {
  const m = mai(g), side = sideOf(g, o.side);
  const modern = (g.mission?.era || 'modern') === 'modern';
  const key = o.type ? (UNIT_TYPES[o.type] ? o.type : null) : modern ? [side === 'RU' ? 'm_kvn' : 'm_fiberfpv', side === 'RU' ? 'lancet' : 'fpv', 'fpv'].find((k) => UNIT_TYPES[k]) : null;
  const c = { next: g.time + (o.first ?? 30) * m.L.react, on: true, stop() { this.on = false; } };
  const until = o.until ? trig(g, o.until) : () => false;
  m.ctl.push({
    step(mm, dt, pl, plVis) {
      if (!c.on || until() || !key) return false;
      if (g.time < c.next) return true;
      const vis = plVis.filter((u) => !u.type.air && (!o.zone || d2(u.pos.x, u.pos.z, o.zone.x, o.zone.z) < o.zone.r * o.zone.r));
      if (!vis.length) { c.next = g.time + 5; return true; }
      vis.sort((a, b) => WGT(b) - WGT(a));
      const n = Math.max(1, Math.round((o.count || 2) * byDiff(g, { easy: 0.5, normal: 1, hard: 1.5 })));
      const from = o.from || [0, (side === 'RU' ? -1 : 1) * (g.terrain.half - 12)];
      for (let i = 0; i < n; i++) {
        const t = vis[i % Math.min(vis.length, 3)];
        g.later(i * 0.6, () => {
          if (!g.active || !t.alive) return;
          const d = g.spawn(key, side, from[0] + srand(-6, 6), from[1] + srand(-6, 6), { startAlt: 1 });
          d.ai = null; d.attack(t);
          mm.stats.fpv++;
        });
      }
      g.alertTo(mm.playerSide, '⚠ FPV-Drohnen im Anflug!', 3);
      c.next = g.time + (o.interval || 60) * mm.L.offmapK;
      return true;
    },
  });
  return c;
}
/** EloKa-Störzone der KI: Spielerdrohnen im Umkreis stürzen ab (game.jamZones). Endet mit `until` oder wenn die Einheit
 *  mit Tag `unitTag` (Störsender) zerstört ist. o = { x, z, r=45, side, until, unitTag } */
export function ewZone(g, o) {
  const m = mai(g), side = sideOf(g, o.side), until = o.until ? trig(g, o.until) : () => false;
  m.stats.ew++;
  m.ctl.push({
    step(mm) {
      if (until()) return false;
      let x = o.x, z = o.z;
      if (o.unitTag) { const u = g.units.find((q) => q.alive && q.tags?.has(o.unitTag)); if (!u) return false; x = u.pos.x; z = u.pos.z; }
      g.jamZones.push({ x, z, r: o.r || 45, t: mm.L.tick + 0.2, team: side });
      return true;
    },
  });
}
export const KIT = { defendZone, ambush, reserve, counterattack, retreatLine, wave, barrage, artilleryOnCluster, minefield, wire, reinforceOnObjective, holdHeight, bridgeDestroyed, blowBridgeOnRetreat, bridgeWatch, brokenBridge, droneRecon, fpvStrikes, ewZone, byDiff, tune };

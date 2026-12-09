// Speichern/Laden (V3-X): deterministische Wiederholung (Seed + dt-Protokoll + Spielerkommandos) mit Prüf-Snapshot.
//
// Warum kein reiner Zustands-Snapshot? Missionsskripte arbeiten mit Closures (g.later(t, () => …), u.ai.onArrive, Einheiten-
// referenzen in this.*). Diese lassen sich nicht serialisieren – Wellen/Ereignisse gingen nach dem Laden verloren. Stattdessen:
//   • V3-R1: Spielzustand nutzt ausschließlich den Sim-Strom (util.js srandom/srand/spick/sshuffle, Missionen g.rng()); er läuft
//     nur während Laden, Simulationsschritt, Spielerkommando und Spielwirkung von Flugzeug-Hooks und wird hier geseedet.
//     Optik/Audio/Modelle/Caches nutzen Math.random und können den Sim-Strom nicht verschieben. Math.random selbst wird während der
//     Simulation nur noch als Sicherheitsnetz auf einen getrennten Altstrom gelegt (siehe VISUAL_CALLER, Prüfmodus rec.audit).
//   • game.update quantisiert dt auf 1/240 s (mit Übertrag) und protokolliert es lauflängenkodiert; Spielerkommandos
//     (game.issueCommand) werden mit Schrittindex protokolliert.
//   • Laden = Mission mit demselben Seed neu laden und das Protokoll ohne Rendern vorspulen.
//   • Zusätzlich ein kompakter Prüf-Snapshot (Einheiten, Ziele, Statistik, Fähigkeiten, Missions-Primitivvariablen; V3-R1: Häuser
//     inkl. Schadensstufe/Zerstörung/Besatzung, Brücken, Züge, Bauten/Minenfelder, Satellitennetz, Wetter/Uhrzeit, Stand des
//     Sim-Stroms). Nach dem Vorspulen wird verglichen; Abweichungen werden korrigiert (Drift-Schutz).
//
// API: const rec = new SimRecorder(game) (game.recorder)
//   rec.runLoad(ctx, seed, fn)      – Mission laden (fn ruft game.load/startSkirmish) und Aufzeichnung starten
//   rec.canSave() / rec.serialize() – Spielstand-Objekt (ohne Vorschaubild/Meta)
//   await rec.replay(save, onProgress) – nach runLoad(…, save.seed) das Protokoll vorspulen, danach Snapshot prüfen/korrigieren
//   store: listSaves(), readSave(slot), writeSave(slot, data), deleteSave(slot)
// Hooks in game.js: emit('preSetup') vor mission.setup, emit('postLoad') nach 'loaded', game.update → rec.quantize/enter/exit,
//   issueCommand → rec.onCommand. Während des Vorspulens: game.replaying = true (Erfolge/Sprachfunk ignorieren Ereignisse).
import { Effects } from '../engine/effects.js';
import { SIM_RNG } from '../engine/util.js';
import { UNIT_TYPES } from './unitTypes.js';
import { restTags, wakeTags } from './logistics.js'; // K1: Tags verlassenen Geräts

const NATIVE = Math.random;
const Q = 240;          // dt-Raster (1/240 s)
const VERSION = 3;      // V3-R1: 2 = getrennter Sim-Zufall (srandom/g.rng); V7-K2: 3 = Wegsuche mit Minenraster je Team und gebündelter Neuplanung. Ältere Stände (1, 2) laden weiter, Abweichungen korrigiert der Prüf-Snapshot
const IDX_KEY = 'steppensturm.saves.v1';
const SLOT_KEY = (s) => 'steppensturm.save.v1.' + s;
export const SAVE_SLOTS = ['1', '2', '3', 'quick', 'auto'];
export const AUTOSAVE_EVERY = 300; // Spielsekunden

// V3-R1: Der Spielzustand zieht seinen Zufall ausschließlich aus dem Sim-Strom (util.js: srandom/srand/spick, Missionen g.rng()),
// der nur während Laden/Simulationsschritt/Spielerkommando läuft (SIM_RNG.on). Math.random bleibt für Optik/Audio/UI zuständig und
// beeinflusst den Sim-Strom nie – gleich, wie viele Zufallszahlen Modelle, Effekte oder Caches (warm/kalt, Vorgeschichte der Seite,
// Qualitätsstufe) verbrauchen. Als Sicherheitsnetz für (künftigen) Sim-Code, der noch Math.random ruft, wird Math.random während
// der Simulation weiterhin auf einen ZWEITEN, getrennten Seed-Strom („Altstrom“) gelegt; Optik-Aufrufer erkennt die Aufrufstelle und
// erhalten den nativen Zufall. Prüfmodus (window.__rngAudit = true): Aufrufer des Altstroms außerhalb der Optik werden gezählt
// (rec.audit) – im Projekt sollte die Liste leer sein.
// Aufrufer, deren Zufallsverbrauch nur die Optik betrifft (Dateipfade im Stacktrace)
const VISUAL_CALLER = /vendor\/three\/|three\.module|\/models\.js|\/effects\.js|\/audio\.js|\/music\.js|\/settlement\.js|\/terrain\.js|\/landmarks\.js|\/eras\/[^/]+\/(mod_|models)[^/]*\.js|\/aircraft\.js|\/weather\.js|\/renderer\.js|\/housebatch\.js|\/hud(ext)?\.js|\/speech\.js/;
// Erster Aufrufer außerhalb von savegame.js/util.js (rand) – V8: strukturierte Aufrufstellen, sonst Stack-Text
const SKIP_FILE = /savegame\.js|\/util\.js/;
const visualCaller = (() => {
  if (typeof Error.captureStackTrace === 'function') {
    const holder = {}, prep = (_, cs) => cs;
    return function visualCaller() {
      const pst = Error.prepareStackTrace, lim = Error.stackTraceLimit;
      Error.prepareStackTrace = prep; Error.stackTraceLimit = 6;
      Error.captureStackTrace(holder, visualCaller);
      const cs = holder.stack;
      Error.prepareStackTrace = pst; Error.stackTraceLimit = lim;
      if (!Array.isArray(cs)) return false;
      for (const c of cs) { const f = c.getFileName(); if (!f || SKIP_FILE.test(f)) continue; return VISUAL_CALLER.test(f); } // ohne Datei: eingebaute Funktionen (Array.map …)
      return false;
    };
  }
  return function visualCaller() {
    const lim = Error.stackTraceLimit; Error.stackTraceLimit = 6;
    const st = new Error().stack || ''; Error.stackTraceLimit = lim;
    for (const l of st.split('\n')) { if (!l || l === 'Error' || SKIP_FILE.test(l) || /visualCaller/.test(l)) continue; return VISUAL_CALLER.test(l); }
    return false;
  };
})();
// Prüfmodus: erste Aufrufstelle außerhalb savegame/util als „datei:zeile“
function callerSite() {
  const lim = Error.stackTraceLimit; Error.stackTraceLimit = 8;
  const st = new Error().stack || ''; Error.stackTraceLimit = lim;
  for (const l of st.split('\n').slice(1)) { if (SKIP_FILE.test(l) || /callerSite|probeNext/.test(l)) continue; const m = l.match(/([\w.-]+\.js):(\d+)/); return m ? m[1] + ':' + m[2] : l.trim(); }
  return '?';
}
const hashSeed = (a, b) => { let h = (a >>> 0) ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) || 1; };

// Alle Methoden eines Objekts (Instanz + Prototypkette) so umhüllen, dass darin der native Zufall gilt (auch srandom → nativ)
export function isolateRandom(obj, names = null) {
  if (!obj || obj.__isoRnd) return obj;
  const list = new Set(names || []);
  if (!names) for (let p = obj; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) for (const k of Object.getOwnPropertyNames(p)) if (k !== 'constructor') list.add(k);
  for (const k of list) {
    let f; try { f = obj[k]; } catch (e) { continue; }
    if (typeof f !== 'function' || f.__iso) continue;
    const w = function (...a) { const prev = Math.random, on = SIM_RNG.on; Math.random = NATIVE; SIM_RNG.on = false; try { return f.apply(this, a); } finally { Math.random = prev; SIM_RNG.on = on; } };
    w.__iso = true;
    try { obj[k] = w; } catch (e) { /* schreibgeschützt */ }
  }
  try { Object.defineProperty(obj, '__isoRnd', { value: true, enumerable: false }); } catch (e) { /* */ }
  return obj;
}

const r2 = (v) => Math.round(v * 100) / 100;

export class SimRecorder {
  constructor(game) {
    this.game = game;
    game.recorder = this;
    this.on = false; this.armed = null; this.replaying = false;
    this.state = 1; this.stack = []; this.inSim = 0;
    this.audit = null; // Prüfmodus: { 'datei:zeile': Anzahl } – Altstrom-Aufrufer außerhalb der Optik
    this.next = () => {
      // Altstrom (Math.random während der Simulation). Optik-Aufrufer (three.js-UUIDs neuer Objekte, Modelle, Effekte, Audio)
      // nutzen den nativen Zufall: ihre Anzahl hängt von Caches/Pools/Qualität ab und würde den Strom verschieben.
      if (visualCaller()) return NATIVE();
      if (this.audit || (typeof window !== 'undefined' && window.__rngAudit)) { const a = (this.audit ||= {}), k = callerSite(); a[k] = (a[k] || 0) + 1; }
      let a = (this.state = (this.state + 0x6d2b79f5) >>> 0);
      a = Math.imul(a ^ (a >>> 15), a | 1);
      a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
      return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
    };
    this._reset();
    isolateRandom(game.audio);
    game.on('beginLoad', () => {
      if (!this.armed) { this.on = false; this.ctx = null; }
      // Satellitennetz beim nächsten Zugriff neu aufsetzen – auch wenn dieselbe Mission erneut geladen wird (Schnellladen)
      if (game.satnet && '_mission' in game.satnet) game.satnet._mission = null;
    });
    game.on('preSetup', () => this._preSetup());
    game.on('postLoad', () => this._postLoad());
  }
  _reset() { this.dq = []; this.dn = []; this.cmds = []; this.steps = 0; this.carry = 0; this.lastAuto = 0; }
  // ---------- RNG ----------
  // a: Basis-Seed, k: Abschnitt (1 = vor mission.setup, 2 = nach dem Laden). Sim-Strom und Altstrom getrennt geseedet.
  seed(n, k = 0) { this.state = (k ? hashSeed(n, k) : n >>> 0) || 1; SIM_RNG.s = (k ? hashSeed(n, 100 + k) : hashSeed(n, 100)) || 1; SIM_RNG.n = 0; }
  push(sim) { this.stack.push([Math.random, SIM_RNG.on]); Math.random = sim ? this.next : NATIVE; SIM_RNG.on = !!sim; }
  pop() { const e = this.stack.pop(); Math.random = e ? e[0] : NATIVE; SIM_RNG.on = e ? e[1] : false; }
  sim(fn) { this.push(true); try { return fn(); } finally { this.pop(); } }
  enter() { this.push(true); this.inSim++; }
  exit() { this.inSim--; this.pop(); }
  get active() { return this.on && !this.replaying; }
  // ---------- Laden ----------
  runLoad(ctx, seed, fn) {
    const g = this.game;
    seed = (seed >>> 0) || ((NATIVE() * 0x7fffffff) | 0) + 1;
    this.on = false; this.armed = { ctx, seed };
    this.seed(seed);
    this.push(true);
    let ok = false, r;
    try { r = fn(); ok = true; } finally {
      this.pop();
      const live = ok && g.active && !g.demo && (!g.net || g.net.isHost) && r !== null; // V3-RS: Online-Host zeichnet für Wiederholungen auf
      this._reset();
      this.on = !!live;
      this.ctx = live ? ctx : null; this.seedV = seed; this.speedMul = g.speedMul || 1;
      this.quality = g.settings?.quality; this.difficulty = g.difficulty || 'normal';
      this.armed = null;
    }
    return r;
  }
  _preSetup() {
    const g = this.game;
    isolateRandom(g.effects); isolateRandom(g.effects?.smoke); isolateRandom(g.effects?.fire);
    if (g.weather) isolateRandom(g.weather, ['_look', '_particles', '_markers', '_hud', '_buildParticles', '_buildMarkers', '_buildFlare', '_buildHud', '_patchSky', '_patchTerrain', 'describe']);
    if (this.armed) this.seed(this.armed.seed, 1);
  }
  _postLoad() {
    const g = this.game;
    this._patchAir();
    if (!this.armed) return;
    try { g.satnet?._sync?.(); } catch (e) { /* */ }
    this.seed(this.armed.seed, 2);
  }
  // AirShow (aircraft.js): Flugoptik nativ, Spielwirkung der Flüge (Hooks) im Simulations-RNG
  _patchAir() {
    const air = this.game.air;
    if (!air || air.__recPatched) return;
    isolateRandom(air, ['update', 'ambient', '_ambientFlight', 'dropBomb']);
    const play = air.play, self = this;
    air.play = function (spec, hooks) {
      if (hooks && self.on) {
        const h = {};
        for (const k of Object.keys(hooks)) { const f = hooks[k]; h[k] = typeof f === 'function' ? function (...a) { return self.sim(() => f.apply(this, a)); } : f; }
        hooks = h;
      }
      return play.call(this, spec, hooks);
    };
    air.__recPatched = true;
  }
  // ---------- Aufzeichnung (aus game.update) ----------
  quantize(dt) {
    this._patchAir();
    const u = dt * Q + this.carry;
    let q = Math.round(u);
    if (q < 0) q = 0; else if (q > 60) q = 60;
    this.carry = u - q;
    if (q > 0) {
      const n = this.dq.length;
      if (n && this.dq[n - 1] === q) this.dn[n - 1]++; else { this.dq.push(q); this.dn.push(1); }
      this.steps++;
    }
    return q / Q;
  }
  // pid (V3-RS): Spieler-id fremder Kommandos (Online-Host: Kommandos der Mitspieler) – Eintrag [schritt, cmd, pid]
  onCommand(cmd, pid) {
    if (!this.on || this.replaying || this.inSim || !cmd || typeof cmd !== 'object') return;
    let c; try { c = JSON.parse(JSON.stringify(cmd)); } catch (e) { return; }
    if (pid !== undefined && pid !== null && String(pid) !== String(this.game.localPlayerId)) this.cmds.push([this.steps, c, pid]);
    else this.cmds.push([this.steps, c]);
  }
  canSave() { const g = this.game; return this.on && !this.replaying && g.active && !g.ended && !g.demo && !g.net && !g.replayDriver; }
  // ---------- Prüf-Snapshot ----------
  snapshot() {
    const g = this.game, u = [], h = [], hx = [], gr = [], bd = [], cg = [], an = [], mn = [], cm = [], fc = []; // V7-R: fc = Blickrichtung; V6-E: mn = Minenvorrat; V7-T: cm = Tarnung
    for (const x of g.units) {
      if (x.type.key === 'house') {
        if (!x.alive) continue;
        if (x.hp < x.maxHp || x.damageStage) h.push([x.id, Math.round(x.hp), x.damageStage | 0]);
        if (x.occupants?.length) gr.push([x.id, x.garrisonSide || null, x.occupants.filter((o) => o.alive).map((o) => o.id).sort((p, q) => p - q)]);
        continue;
      }
      if (!x.alive) continue;
      if (x.type.cp) continue;
      u.push([x.id, x.type.key, x.side, x.owner ?? null, r2(x.pos.x), r2(x.pos.z), Math.round(x.hp * 10) / 10, Math.round(x.maxHp)]);
      if (x.build) bd.push([x.id, r3(x.build.progress ?? 1), x.mines !== undefined ? r3(x.mines) : null]); // V3-R1: Bauten/Minenfelder
      // V6-A: Insassen (nicht in g.units) und verlassenes Gerät (Vorbesitzer)
      if (x.cargo?.length) cg.push([x.id, x.cargo.map((q) => [q.id, q.type.key, Math.round(q.hp * 10) / 10])]);
      if (x.abandoned) an.push([x.id, x.prevSide ?? null, x.prevOwner ?? null]);
      if (x.facing !== null && x.facing !== undefined) fc.push([x.id, r3(x.facing)]); // V7-R: gesetzte Blickrichtung
      if (x.camo || x.camoWork > 0) cm.push([x.id, x.camo ? 1 : 0, r2(x.camoWork || 0)]); // V7-T: Tarnnetz
      // V6-E: Minenvorrat der Pioniere (Legen) und aufgenommene Minen (Reserve)
      if (x.type.engineer || x.mineStock) mn.push([x.id, r2(x.minesAT || 0), r2(x.minesAP || 0), r2(x.mineStock || 0)]);
    }
    // zerstörte Häuser: Häuser erhalten beim Laden die ids 1..H (resetUnitIds, vor allen anderen Einheiten); fehlende = zerstört
    const H = g.terrain?.objects?.houses?.length || 0;
    for (let id = 1; id <= H; id++) { const x = g.unitById(id); if (!x || !x.alive) hx.push(id); }
    const mv = {};
    const m = g.mission;
    if (m) for (const k of Object.keys(m)) { const v = m[k]; if ((typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean' || (typeof v === 'string' && v.length < 80 && !['id', 'title', 'place', 'date', 'victory', 'summary', 'era', 'campaignId'].includes(k))) mv[k] = v; }
    return {
      t: g.time, n: this.steps, u, h, mv,
      o: g.objectives.map((o) => [o.id, o.state, o.text, o.hidden ? 1 : 0]),
      st: g.players.map((p) => [p.id, p.stats.kills, p.stats.lost, p.stats.shots, p.stats.intercepts | 0]),
      ab: g.players.map((p) => [p.id, p.abilities.map((a) => [a.id, r2(a.cd), a.charges === Infinity ? -1 : a.charges])]),
      cd: g.countdown ? [r2(g.countdown.t), g.countdown.label] : null,
      // V3-R1: Welt- und Systemzustände
      hx, gr, bd, cg, an, mn, cm, fc,
      br: (g.bridges || []).map((b) => [b.id, b.state, Math.round(b.hp || 0), r3(b.build || 0)]),
      tr: (g.rail?.trains || []).map((t) => [t.id, t.alive ? 1 : 0, r3(t.s), r3(t.v), t.target === null || t.target === undefined ? null : r3(t.target), r2(t.stopT || 0), t.cars.map((c) => c.id), plainOf(t.load)]),
      sn: satnetState(g),
      wx: weatherState(g),
      rs: SIM_RNG.s >>> 0,
    };
  }
  serialize() {
    const g = this.game;
    return {
      v: VERSION, ctx: this.ctx, seed: this.seedV, sm: this.speedMul, q: this.quality, diff: this.difficulty,
      d: this.dq.map((q, i) => q + (this.dn[i] > 1 ? '*' + this.dn[i] : '')).join(','),
      c: this.cmds, n: this.steps, carry: this.carry, lastAuto: this.lastAuto, snap: this.snapshot(), time: g.time,
    };
  }
  // ---------- Vorspulen ----------
  async replay(save, onProgress = null) {
    const g = this.game;
    if (!save || (save.v !== VERSION && save.v !== 1 && save.v !== 2)) throw new Error('Spielstand-Version nicht unterstützt'); // v1/v2: Vorspulen ungenau, Snapshot korrigiert
    const runs = String(save.d || '').split(',').filter(Boolean).map((s) => { const [q, n] = s.split('*'); return [+q, n ? +n : 1]; });
    const cmds = save.c || [], total = Math.max(1, save.n | 0), sm = save.sm || 1;
    const wasPaused = g.paused, vol = g.audio?.volume;
    this.replaying = true; g.replaying = true; g.paused = true;
    try { g.audio?.setVolume?.(0); } catch (e) { /* */ }
    const t0 = performance.now();
    let step = 0, ci = 0, eacc = 0, tc = performance.now();
    const applyCmds = () => { while (ci < cmds.length && cmds[ci][0] <= step) { const c = cmds[ci++][1]; try { this.sim(() => g.command(g.localPlayerId, c)); } catch (e) { console.warn('[savegame] Kommando', e); } } };
    try {
      for (const [q, cnt] of runs) {
        const edt = q / Q, sdt = edt * sm;
        for (let k = 0; k < cnt; k++) {
          if (!g.active) throw new Error('Mission beendet');
          applyCmds();
          g.frame = (g.frame || 0) + 1;
          this.enter();
          try { g.time += sdt; g.weather?.update(sdt); g.stepSim(sdt); } finally { this.exit(); }
          this._patchAir();
          if (g.air && g.air._fx === g.effects) g.air.update(edt * sm);
          eacc += edt;
          if (eacc >= 0.5) { try { Effects.prototype.update.call(g.effects, eacc); } catch (e) { /* Optik */ } eacc = 0; }
          step++;
          if (performance.now() - tc > 45) {
            onProgress?.(step / total);
            await new Promise((res) => setTimeout(res, 0));
            tc = performance.now();
          }
        }
      }
      applyCmds();
      while (ci < cmds.length) { const c = cmds[ci++][1]; try { this.sim(() => g.command(g.localPlayerId, c)); } catch (e) { /* */ } }
    } finally {
      this.replaying = false; g.replaying = false; g.paused = wasPaused;
      try { g.audio?.setVolume?.(vol ?? 0.7); } catch (e) { /* */ }
    }
    // Protokoll übernehmen, damit spätere Spielstände die ganze Vorgeschichte enthalten
    this.dq = runs.map((r) => r[0]); this.dn = runs.map((r) => r[1]);
    this.cmds = cmds.map((c) => [c[0], c[1]]); this.steps = step; this.carry = save.carry || 0; this.lastAuto = save.lastAuto || 0;
    this.seedV = save.seed; this.speedMul = sm;
    const report = this.verify(save.snap);
    report.ms = Math.round(performance.now() - t0); report.steps = step;
    this.lastReport = report;
    onProgress?.(1);
    return report;
  }
  // Vergleich mit dem Prüf-Snapshot; Abweichungen korrigieren
  verify(s) {
    const g = this.game, rep = { units: 0, moved: 0, hp: 0, spawned: 0, removed: 0, maxDist: 0, objectives: 0, exact: true };
    if (!s) return rep;
    const want = new Map(s.u.map((r) => [r[0], r]));
    for (const u of [...g.units]) {
      if (!u.alive || u.type.key === 'house' || u.type.cp) continue;
      if (!want.has(u.id) || want.get(u.id)[1] !== u.type.key) {
        if (u.type.structure && u.side === 'N') continue;
        rep.removed++;
        if (u.garrison) g.gar?.onRemove?.(u);
        u.alive = false; g.scene.remove(u.root); g.removeUnit(u);
      }
    }
    for (const r of s.u) {
      const [id, key, side, owner, x, z, hp, maxHp] = r;
      let u = g.unitById(id);
      rep.units++;
      if (!u || !u.alive || u.type.key !== key) {
        const T = UNIT_TYPES[key];
        if (T && (T.structure || T.build)) { rep.skipped = (rep.skipped || 0) + 1; continue; } // Bauten nicht ohne Bauzustand nachbilden
        try {
          u = g.spawn(key, side, x, z, { owner: owner ?? undefined, ...(g.unitById(id)?.alive ? {} : { id }) }); // V6-A: gleiche id wie im Snapshot (Insassen/Verlassen/Kommandos)
          rep.spawned++;
        } catch (e) { continue; }
      }
      const d = Math.hypot(u.pos.x - x, u.pos.z - z);
      rep.maxDist = Math.max(rep.maxDist, d);
      if (d > 0.05) { rep.moved++; this._place(u, x, z); }
      if (Math.abs(u.hp - hp) > 0.5 || Math.abs(u.maxHp - maxHp) > 1) { rep.hp++; u.maxHp = maxHp; u.hp = hp; }
    }
    // Häuser: Schaden/Stufe, zerstörte Häuser
    for (const [id, hp, stage] of s.h || []) {
      const u = g.unitById(id); if (!u || !u.alive) continue;
      if (Math.abs(u.hp - hp) > 1) { u.hp = hp; rep.hp++; }
      if (stage !== undefined && (stage | 0) > (u.damageStage | 0)) { try { g.setHouseDamage(u, stage); } catch (e) { /* Optik */ } rep.houses = (rep.houses || 0) + 1; }
    }
    if (s.hx) {
      const dead = new Set(s.hx);
      for (const u of [...g.units]) if (u.type.key === 'house' && u.alive && dead.has(u.id)) { u.hp = 0; try { g.killUnit(u, null, true); } catch (e) { u.alive = false; } rep.houses = (rep.houses || 0) + 1; }
    }
    if (s.gr) this._fixGarrison(s, rep);
    if (s.bd) for (const [id, prog, mines] of s.bd) {
      const u = g.unitById(id); if (!u || !u.alive || !u.build) continue;
      let fix = false;
      if (Math.abs((u.build.progress ?? 1) - prog) > 1e-3) { try { g.logi?.setProgress ? g.logi.setProgress(u, prog) : (u.build.progress = prog); } catch (e) { u.build.progress = prog; } fix = true; }
      if (mines !== null && mines !== undefined && Math.abs((u.mines ?? 0) - mines) > 1e-3) { u.mines = mines; fix = true; }
      if (fix) rep.builds = (rep.builds || 0) + 1;
    }
    if (s.cg || s.an) this._fixCargo(s, rep); // V6-A
    if (s.mn) for (const [id, at, ap, st] of s.mn) { // V6-E: Minenvorrat
      const u = g.unitById(id); if (!u || !u.alive) continue;
      if (Math.abs((u.minesAT || 0) - at) > 0.01 || Math.abs((u.minesAP || 0) - ap) > 0.01 || Math.abs((u.mineStock || 0) - st) > 0.01) { u.minesAT = at; u.minesAP = ap; u.mineStock = st; rep.mines = (rep.mines || 0) + 1; }
    }
    { // V7-T: Tarnung wie im Snapshot (Fehlendes setzen, Überzähliges entfernen)
      const want = new Map((s.cm || []).map((r) => [r[0], r]));
      for (const u of g.units) {
        if (!u.alive || !u.type.vehicle) continue;
        const w = want.get(u.id), c = w ? !!w[1] : false, wk = w ? w[2] : 0;
        if (!!u.camo !== c || Math.abs((u.camoWork || 0) - wk) > 0.05) { u.camo = c; u.camoWork = wk; rep.camo = (rep.camo || 0) + 1; }
      }
    }
    { // V7-R: Blickrichtung wie im Snapshot
      const want = new Map((s.fc || []).map((r) => [r[0], r[1]]));
      for (const u of g.units) {
        if (!u.alive || u.type.structure) continue;
        const w = want.has(u.id) ? want.get(u.id) : null;
        if ((w === null) !== (u.facing === null || u.facing === undefined) || (w !== null && Math.abs(Math.atan2(Math.sin(w - u.facing), Math.cos(w - u.facing))) > 0.01)) u.facing = w;
      }
    }
    if (s.br) this._fixBridges(s.br, rep);
    if (s.tr) this._fixTrains(s.tr, rep);
    if (s.sn) this._fixSatnet(s.sn, rep);
    if (s.wx) this._fixWeather(s.wx, rep);
    for (const [id, state, text, hidden] of s.o || []) {
      const o = g.objectives.find((q) => q.id === id);
      if (!o) { g.objectives.push({ id, text, state, optional: false, hidden: !!hidden }); rep.objectives++; continue; }
      if (o.state !== state || o.text !== text) { o.state = state; o.text = text; rep.objectives++; }
    }
    g.emit('objectives');
    for (const [id, k, l, sh, ic] of s.st || []) { const p = g.playerById(id); if (p) Object.assign(p.stats, { kills: k, lost: l, shots: sh, intercepts: ic }); }
    for (const [id, list] of s.ab || []) {
      const p = g.playerById(id); if (!p) continue;
      for (const [aid, cd, ch] of list) { const a = p.abilities.find((q) => q.id === aid); if (a) { a.cd = cd; a.charges = ch < 0 ? Infinity : ch; } }
    }
    g.emit('abilities');
    if (s.mv && g.mission) for (const [k, v] of Object.entries(s.mv)) if (g.mission[k] !== v && typeof g.mission[k] !== 'function') { g.mission[k] = v; rep.mv = (rep.mv || 0) + 1; }
    if (Math.abs(g.time - s.t) > 1e-6) { rep.dt = r2(g.time - s.t); g.time = s.t; }
    // Sim-Zufallsstrom: gleicher Stand ⇔ gleicher Verbrauch; danach auf den gespeicherten Stand setzen (Fortsetzung identisch)
    if (s.rs !== undefined && (SIM_RNG.s >>> 0) !== s.rs) { rep.rng = 1; SIM_RNG.s = s.rs; }
    rep.exact = !(rep.moved || rep.hp || rep.spawned || rep.removed || rep.objectives || rep.mv || rep.dt || rep.houses || rep.garrison || rep.builds || rep.bridges || rep.trains || rep.satnet || rep.weather || rep.rng || rep.cargo || rep.abandoned || rep.mines || rep.camo); // V6-E: mines
    if (!rep.exact) console.info('[savegame] Abweichung nach dem Vorspulen korrigiert', JSON.stringify(rep));
    return rep;
  }
  // V6-A: Insassen und verlassenes Gerät wie im Snapshot (fehlende Insassen neu einladen, überzählige entfernen)
  _fixCargo(s, rep) {
    const g = this.game, T = g.trans;
    const wantAb = new Map((s.an || []).map((r) => [r[0], r]));
    for (const u of g.units) {
      if (!u.alive || !u.type.vehicle) continue;
      const w = wantAb.get(u.id);
      if (w && !u.abandoned) {
        u.abandoned = true; u.prevSide = w[1]; u.prevOwner = w[2]; u.side = 'N'; u.owner = null; u.ai = null; u.crew = 0; restTags(g, u, w[2]); // K1
        u.order = null; u.path = null; u.moving = false; u.job = null; u.seenBy = { UA: true, RU: true }; if (u.root) u.root.visible = true;
        u.holdFire = false; if (u.ring) u.ring.visible = false; if (g.selected?.includes(u)) g.select(g.selected.filter((q) => q !== u)); // V6-E: wie logistics.bailOut
        for (const ws of u.weapons) ws.target = null;
        rep.abandoned = (rep.abandoned || 0) + 1;
      } else if (!w && u.abandoned) {
        const r = s.u.find((q) => q[0] === u.id);
        if (r && r[2] !== 'N') { wakeTags(u, r[2]); u.abandoned = false; u.side = r[2]; u.owner = r[3]; u.crew = 1; u.seenBy = { UA: u.side === 'UA', RU: u.side === 'RU' }; if (u.ring && g.ringMatFor) u.ring.material = g.ringMatFor(u); rep.abandoned = (rep.abandoned || 0) + 1; } // V6-E: Ringfarbe der neuen Seite
      }
    }
    if (!T) return;
    const wantCg = new Map((s.cg || []).map(([vid, list]) => [vid, list]));
    for (const v of [...g.units]) {
      if (!v.alive) continue;
      const list = wantCg.get(v.id) || [];
      const have = v.cargo || [];
      const ids = new Set(list.map((q) => q[0]));
      const extra = have.filter((q) => !ids.has(q.id));
      if (extra.length) { v.cargo = have.filter((q) => ids.has(q.id)); for (const q of extra) { q.carrier = null; q.alive = false; g.unitMap.delete(q.id); } rep.cargo = (rep.cargo || 0) + extra.length; }
      for (const [id, key, hp] of list) {
        let q = (v.cargo || []).find((c) => c.id === id);
        if (!q) {
          if (!UNIT_TYPES[key]?.infantry || !T.canCarry(v)) continue;
          try { const old = g.unitById(id); if (old && old.alive) continue; q = g.spawn(key, v.side, v.pos.x, v.pos.z, { owner: v.owner ?? undefined, id }); T.board(q, v); } catch (e) { continue; }
          rep.cargo = (rep.cargo || 0) + 1;
        }
        if (Math.abs(q.hp - hp) > 0.5) { q.hp = hp; rep.cargo = (rep.cargo || 0) + 1; }
      }
    }
  }
  _place(u, x, z) {
    const g = this.game;
    u.pos.x = x; u.pos.z = z;
    if (!u.type.air && g.terrain) { const y = g.terrain.surface(x, z); if (!u.type.naval && Math.abs(u.pos.y - y) < 6) u.pos.y = y; }
    u.root?.position.set(u.pos.x, u.pos.y, u.pos.z); u.root?.updateMatrix?.();
    if (u.path?.length) u.path = null;
  }
  // Besetzte Häuser: Insassen wie im Snapshot (betreten/verlassen über Garrison, damit Abzeichen/Sicht stimmen)
  _fixGarrison(s, rep) {
    const g = this.game, G = g.gar;
    if (!G) return;
    const want = new Map(s.gr.map(([hid, side, ids]) => [hid, new Set(ids)]));
    const inHouse = new Map(); // Einheit-id → Haus-id laut Snapshot
    for (const [hid, ids] of want) for (const id of ids) inHouse.set(id, hid);
    let n = 0;
    for (const u of g.units) {
      if (!u.alive || u.type.key === 'house') continue;
      const cur = u.garrison ? u.garrison.id : null, tgt = inHouse.get(u.id) ?? null;
      if (cur === tgt) continue;
      if (u.garrison) G.leave(u);
      if (tgt !== null) { const h = g.unitById(tgt); if (h && h.alive) G.enter(u, h); }
      else { const r = s.u.find((q) => q[0] === u.id); if (r) this._place(u, r[4], r[5]); }
      n++;
    }
    if (n) rep.garrison = n;
  }
  _fixBridges(list, rep) {
    const g = this.game, B = g.mapobj?.br;
    if (!B) return;
    let n = 0;
    for (const [id, state, hp, build] of list) {
      const b = B.byId(id); if (!b) continue;
      if (b.state !== state) {
        n++;
        try {
          if (state === 'destroyed') B.destroy(b, 'net', true);
          else if (state === 'repaired') { if (b.state === 'intact') B.destroy(b, 'net', true); B.repair(b, true); }
          else { // intact wiederherstellen (Vorspulen hatte die Brücke fälschlich gesprengt)
            b.state = 'intact'; b.maxHp = b.maxHp || hp;
            B._grid(b, b.gA - 0.5, b.gB + 0.5, b.width / 2, 'land');
            if (b.parts?.mid) b.parts.mid.visible = true;
            if (b.wreck) b.wreck.visible = false;
            if (b.repairVis) b.repairVis.visible = false;
            g.rail?.onBridgeChange?.(b);
          }
        } catch (e) { console.warn('[savegame] Brücke', e); }
      }
      if (Math.abs((b.hp || 0) - hp) > 1) { b.hp = hp; n++; }
      if (Math.abs((b.build || 0) - build) > 1e-3) { b.build = build; n++; }
    }
    if (n) rep.bridges = n;
  }
  _fixTrains(list, rep) {
    const g = this.game, R = g.rail;
    if (!R) return;
    let n = 0;
    for (const [id, alive, sPos, v, target, stopT, cars, load] of list) {
      const t = R.trains.find((q) => q.id === id); if (!t) continue;
      const same = (t.alive ? 1 : 0) === alive && Math.abs(t.s - sPos) < 2e-3 && Math.abs(t.v - v) < 2e-3 && ((t.target ?? null) === null ? target === null : target !== null && Math.abs(t.target - target) < 2e-3)
        && Math.abs((t.stopT || 0) - stopT) < 0.02 && JSON.stringify(t.cars.map((c) => c.id)) === JSON.stringify(cars) && JSON.stringify(plainOf(t.load)) === JSON.stringify(load);
      if (same) continue;
      n++;
      t.alive = !!alive; t.s = sPos; t.v = v; t.target = target; t.stopT = stopT;
      if (load && t.load) Object.assign(t.load, load);
      const keep = new Set(cars);
      if (t.cars.some((c) => !keep.has(c.id))) { const k = t.cars.findIndex((c) => !keep.has(c.id)); for (const c of t.cars.slice(k)) c.train = null; t.offs = t.offs.slice(0, k); t.cars = t.cars.slice(0, k); }
      try { if (t.alive) R._placeCars(t, 0); } catch (e) { /* */ }
    }
    if (n) rep.trains = n;
  }
  _fixSatnet(sn, rep) {
    const g = this.game, S = g.satnet;
    if (!S || !S.teams) return;
    if (JSON.stringify(satnetState(g)) === JSON.stringify(sn)) return;
    for (const [t, en, out, random, rnd, status] of sn.t) {
      const T = S.teams[t]; if (!T) continue;
      T.enabled = en; T.random = random; T.rnd = rnd; T.status = status;
      T.out = out ? { t: out[0], total: out[1], reason: out[2] } : null;
    }
    if (sn.rg) S.regions = sn.rg.map((r) => ({ ...r }));
    if (sn.jm) S.jams = sn.jm.map((r) => ({ ...r }));
    S.tickT = 0;
    rep.satnet = 1;
  }
  _fixWeather(wx, rep) {
    const g = this.game, W = g.weather;
    if (!W) return;
    if (JSON.stringify(weatherState(g)) === JSON.stringify(wx)) return;
    W.hours = wx.h; W.speed = wx.s; W.type = wx.ty; W.intensity = wx.i; W.changeIdx = wx.ci;
    if (wx.cur) Object.assign(W.cur, wx.cur);
    if (wx.tgt) Object.assign(W.tgt, wx.tgt);
    if (wx.fc) Object.assign(W.flareCd, wx.fc);
    if (wx.fs !== undefined) W.flareScan = wx.fs;
    if (wx.fl) W.flares = wx.fl.map(([id, x, z, t, team]) => ({ id, x, z, team, t, t0: 20, r: 40 }));
    rep.weather = 1;
  }
}

// V3-R1: Hilfen für den Prüf-Snapshot
function r3(v) { return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : v ?? null; }
// flache Kopie mit gerundeten Zahlen (nur Zahlen/Texte/Wahrheitswerte/null)
function plainOf(o) {
  if (!o || typeof o !== 'object') return null;
  const r = {};
  for (const k of Object.keys(o).sort()) { const v = o[k]; if (typeof v === 'number') r[k] = r3(v); else if (typeof v === 'string' || typeof v === 'boolean' || v === null) r[k] = v; }
  return r;
}
function satnetState(g) {
  const S = g.satnet;
  if (!S || !S.teams || !S._mission) return null;
  return {
    t: Object.keys(S.teams).sort().map((k) => { const T = S.teams[k]; return [k, T.enabled ?? null, T.out ? [r3(T.out.t), r3(T.out.total), T.out.reason ?? null] : null, !!T.random, r3(T.rnd), T.status ?? null]; }),
    rg: (S.regions || []).map(plainOf), jm: (S.jams || []).map(plainOf),
  };
}
function weatherState(g) {
  const W = g.weather;
  if (!W || W.idle) return null;
  const num = (o) => { const r = {}; for (const k of Object.keys(o || {}).sort()) if (typeof o[k] === 'number') r[k] = r3(o[k]); return r; };
  return {
    h: r3(W.hours), s: W.speed ?? 0, ty: W.type ?? null, i: r3(W.intensity), ci: W.changeIdx | 0, cur: num(W.cur), tgt: num(W.tgt),
    fc: num(W.flareCd), fs: r3(W.flareScan), fl: (W.flares || []).map((f) => [f.id, r3(f.x), r3(f.z), r3(f.t), f.team ?? null]),
  };
}

// ================= Ablage (localStorage) =================
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { localStorage.setItem(k, v); }
function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } }
export function listSaves() {
  let idx = {};
  try { idx = JSON.parse(lsGet(IDX_KEY) || '{}') || {}; } catch (e) { idx = {}; }
  return idx;
}
export function readSave(slot) {
  const raw = lsGet(SLOT_KEY(slot));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
// data = { meta, ...serialize() }; wirft bei vollem Speicher (nach einem Versuch, den Autosave zu opfern)
export function writeSave(slot, data) {
  const s = JSON.stringify(data);
  const idx = listSaves();
  const put = () => { lsSet(SLOT_KEY(slot), s); idx[slot] = { ...data.meta, size: s.length }; lsSet(IDX_KEY, JSON.stringify(idx)); };
  try { put(); }
  catch (e) {
    if (slot !== 'auto' && idx.auto) { lsDel(SLOT_KEY('auto')); delete idx.auto; try { put(); return s.length; } catch (e2) { /* weiter unten */ } }
    throw e;
  }
  return s.length;
}
export function deleteSave(slot) {
  lsDel(SLOT_KEY(slot));
  const idx = listSaves(); delete idx[slot];
  try { lsSet(IDX_KEY, JSON.stringify(idx)); } catch (e) { /* */ }
}

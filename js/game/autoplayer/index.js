// Universeller Missions-Kommandeur (Spielerseite).
//
// Liest den Spielzustand so, wie ihn ein Spieler sieht (Ziele samt Text/Zustand, Missionsmarker, sichtbare Gegner, eigene
// Einheiten und ihre Fähigkeiten, Brücken, Unterstützungsfeuer), plant daraus selbstständig und führt den Plan ausschließlich
// über game.command aus. Kein Eingriff in die Simulation, kein Wissen über verdeckte Gegner, kein Zufall (deterministisch).
//
//   import { createCommander } from './game/autoplayer/index.js';
//   const cmdr = createCommander(game, { player: game.localPlayerId, period: 2 });
//   … im Simulationsschritt:  cmdr.update(dt);
//
// Aufbau:  sense.js (Lagebild) → classify.js (Zielklassifikation, optional hints.js) → makePlan (Kräftezuteilung, Phasen)
//          → tactics.js (taktische Ausführung) → Neubewertung in jedem Takt (Ziel erfüllt/neu, Verluste, Gegenstoß).
// Nicht ins Spiel-UI eingebunden; wird nur vom Testharness (tools/autoplayer) geladen.
import { sense, roleOf, SCRIPTED_TAGS } from './sense.js';
import { KIND, taskFor } from './classify.js';
import { HINTS } from './hints.js';
import { Tactics } from './tactics.js';
import { d2, clamp, skey } from './util.js';

export { KIND } from './classify.js';
export { HINTS } from './hints.js';

export function createCommander(game, opts = {}) { return new Commander(game, opts); }


export class Commander {
  constructor(g, o = {}) {
    this.g = g;
    this.o = Object.assign({ period: 2, hints: true }, o);
    this.me = this.o.player ?? g.localPlayerId;
    this.side = g.playerById(this.me)?.team || g.localSide;
    this.acc = this.o.period;                 // erster Takt sofort
    this.us = new Map();                      // Einheit → Merkzettel (Rolle, letzter Befehl, Platz)
    this.spots = new Map();                   // Ort → Zustand (gesichert, Besatzung …)
    this.asg = new Map();                     // Einheit → { key, spot, why } (fest zugeteilte Besatzungen)
    this.implicit = new Map();                // Halteziel ohne Marker → Ort (Standort bei Auftragsbeginn)
    this.taskCache = new Map();
    this.seen = [];                           // zuletzt gesehene Gegner (für Blickrichtung/Bedrohung)
    this.stats = { cmds: 0, ticks: 0, abil: 0 };
    this.hint = this.o.hints ? HINTS[g.mission?.id] || null : null;
    this.hinted = !!this.hint;
    this.passiveTags = [...SCRIPTED_TAGS, ...(this.hint?.passive || [])];
    this.home = null;
    this.plan = null;
    this.tac = new Tactics(this);
  }

  // im Simulationsschritt aufrufen; Entscheidungen nur alle `period` Spielsekunden
  update(dt) {
    this.acc += dt;
    if (this.acc < this.o.period) return;
    this.acc = 0;
    this.tick();
  }

  unit(u) {
    let st = this.us.get(u.id);
    if (!st) { st = { role: roleOf(u), key: null, t: -99, born: [u.pos.x, u.pos.z], since: this.g.time }; this.us.set(u.id, st); }
    return st;
  }
  spot(s) {
    const k = skey(s);
    let st = this.spots.get(k);
    if (!st) { st = { key: k, held: 0, secured: false, slots: 0, comb0: null, engT: 0 }; this.spots.set(k, st); }
    return st;
  }
  // Befehl wie ein Spieler absetzen
  cmd(c) { const ok = this.g.command(this.me, c); if (ok) this.stats.cmds++; return ok; }

  tick() {
    const g = this.g;
    if (!g.active || g.ended) return;
    const W = this.W = sense(g, this);
    this.stats.ticks++;
    if (!W.units.length) return;
    if (!this.home) {
      const b = W.fighters.length ? W.fighters : W.units;
      let x = 0, z = 0; for (const u of b) { x += u.pos.x; z += u.pos.z; }
      this.home = [x / b.length, z / b.length];
    }
    for (const e of W.vis) if (!e.type.air && (e.id + this.stats.ticks) % 3 === 0) this.seen.push([e.pos.x, e.pos.z, W.t]);
    if (this.seen.length > 60) this.seen.splice(0, this.seen.length - 60);
    const tasks = this.readTasks(W);
    const plan = this.plan = this.makePlan(W, tasks);
    this.tac.execute(W, plan);
  }

  // ---------------------------------------------------------------- Zielklassifikation
  readTasks(W) {
    const out = [];
    const hints = this.hint?.objectives || {};
    for (const o of this.g.objectives) {
      if (o.hidden || o.state !== 'open') continue;
      const h = hints[o.id] || null;
      if (h && h.kind === 'ignore') continue;
      const ck = o.id + '|' + o.text.replace(/[\d:]+/g, '#') + '|' + W.markers.length;
      let t = this.taskCache.get(ck);
      if (!t) { t = taskFor(o, W.markers, h, W); this.taskCache.set(ck, t); }
      out.push(t);
    }
    if (this.hint?.order) { const ord = this.hint.order; out.sort((a, b) => (ord.indexOf(a.id) + 1 || 99) - (ord.indexOf(b.id) + 1 || 99)); }
    this.tasks = out;
    return out;
  }

  // ---------------------------------------------------------------- Aufgabenplanung
  centroid(list) {
    if (!list.length) return this.home.slice();
    let x = 0, z = 0; for (const u of list) { x += u.pos.x; z += u.pos.z; }
    return [x / list.length, z / list.length];
  }
  convoyOf(W) { return W.passive.filter((u) => !u.type.air && u.speed > 0); }

  makePlan(W, tasks) {
    const req = tasks.filter((t) => (!t.optional || t.hint?.force) && t.kind !== KIND.LIMIT && (t.kind !== KIND.UNKNOWN || t.spots.length));
    const holds = req.filter((t) => t.kind === KIND.HOLD);
    const seq = req.filter((t) => t.kind !== KIND.HOLD);
    const F = W.fighters;
    const alive = new Set(F.map((u) => u.id));
    for (const id of [...this.asg.keys()]) if (!alive.has(id)) this.asg.delete(id);
    let strike = F.filter((u) => !this.asg.has(u.id));
    let c = this.centroid(strike.length ? strike : F);

    // gesicherte Orte neu bewerten (wieder verloren?)
    for (const [k, st] of this.spots) {
      if (!st.secured || !st.s) continue;
      const own = F.filter((u) => d2(u.pos.x, u.pos.z, st.s.x, st.s.z) < (st.s.r + 6) ** 2).length;
      if (own === 0 && W.visNear(st.s.x, st.s.z, st.s.r).length >= 2) { st.secured = false; st.held = 0; }
    }

    // aktive Angriffs-/Marschaufgabe: erste offene Pflichtaufgabe in Zielreihenfolge
    let active = null, fallback = null;
    for (const t of seq) {
      if (t.kind === KIND.ESCORT) {
        const conv = this.convoyOf(W);
        if (conv.length) { active = { task: t, mode: 'escort', conv, spot: t.spots[0] || null }; break; }
        if (!t.spots.length) continue;
      }
      if (!t.spots.length) { active = { task: t, mode: 'search', spot: null }; break; }
      const open = t.spots.filter((s) => !this.spot(s).secured);
      const retreat = t.kind === KIND.REACH && /ruckzug|sammelpunkt|sammelraum|entkommen|ausbruch|abholpunkt|zuruck|westrand/i.test(t.text.toLowerCase().replace(/ü/g, 'u'));
      if (open.length) {
        open.sort((a, b) => d2(a.x, a.z, c[0], c[1]) - d2(b.x, b.z, c[0], c[1]) || a.x - b.x || a.z - b.z);
        // angefangenes Ziel beibehalten (kein Pendeln zwischen zwei gleich weiten Orten)
        const cur = this.plan?.active?.spot;
        const keep = cur && open.find((s) => skey(s) === skey(cur));
        active = { task: t, mode: retreat ? 'move' : 'attack', spot: keep || open[0] };
        break;
      }
      // alle Orte gesichert, Ziel noch offen: Orte durchkämmen (verborgene Gegner), nach 100 s weiter zur nächsten Aufgabe
      const cs = this.spot(t.spots[0]);
      if (cs.comb0 === null) cs.comb0 = W.t;
      const i = Math.floor((W.t - cs.comb0) / 45) % t.spots.length;
      const cand = { task: t, mode: retreat ? 'move' : 'comb', spot: t.spots[i] };
      if (W.t - cs.comb0 < 100 || retreat) { active = cand; break; }
      if (!fallback) fallback = cand;
    }
    if (!active && fallback) active = fallback;

    // Halteorte: Marker der Halteziele; ohne Marker der eigene Standort; dazu gesicherte Orte mit Besatzung
    const holdSpots = [];
    const named = holds.some((t) => t.spots.length);
    for (const t of holds) {
      let sp = t.spots;
      if (!sp.length) {
        if (named) continue;
        if (!this.implicit.has(t.id)) this.implicit.set(t.id, { x: c[0], z: c[1], r: 28, label: 'Standort' });
        sp = [this.implicit.get(t.id)];
      }
      for (const s of sp) if (!holdSpots.some((h) => skey(h) === skey(s))) holdSpots.push(s);
    }
    const keepSpots = [];
    for (const st of this.spots.values()) if (st.secured && st.keep && st.s && !holdSpots.some((h) => skey(h) === st.key)) keepSpots.push(st.s);

    // feste Besatzungen: wer zu Beginn an einem Halteort steht, bleibt dort
    for (const u of F) {
      const us = this.unit(u);
      if (us.bornChecked) continue;
      us.bornChecked = true;
      if (!active) continue;
      for (const s of holdSpots) if (d2(us.born[0], us.born[1], s.x, s.z) < (s.r + 30) ** 2) { this.asg.set(u.id, { key: skey(s), spot: s, why: 'born' }); break; }
    }
    // Rückzug/Ausbruch: alles mitnehmen; neue Angriffsaufgabe: verteilte Halter wieder einsammeln
    if (active) {
      for (const [id, a] of [...this.asg]) {
        if (active.mode === 'move' || a.why === 'dist') this.asg.delete(id);
        else if (a.why === 'detach' && !this.spot(a.spot).secured) this.asg.delete(id);
      }
    }
    strike = F.filter((u) => !this.asg.has(u.id));
    if (active && !strike.length && this.asg.size) { this.asg.clear(); strike = F.slice(); }
    c = this.centroid(strike.length ? strike : F);

    if (!active) {
      // reine Haltephase: alle Kämpfer auf die Halteorte verteilen (nächster Ort mit freiem Platz)
      const all = holdSpots.concat(keepSpots);
      if (!all.length) all.push(this.implicit.get('_') || (this.implicit.set('_', { x: c[0], z: c[1], r: 28, label: 'Standort' }), this.implicit.get('_')));
      const cap = Math.ceil(F.length / all.length * 1.25) + 1;
      const cnt = new Map(all.map((s) => [skey(s), 0]));
      for (const a of this.asg.values()) if (cnt.has(a.key)) cnt.set(a.key, cnt.get(a.key) + 1);
      for (const u of strike.slice().sort((a, b) => a.id - b.id)) {
        let best = null, bd = Infinity;
        for (const s of all) { if (cnt.get(skey(s)) >= cap) continue; const d = d2(u.pos.x, u.pos.z, s.x, s.z); if (d < bd) { bd = d; best = s; } }
        if (!best) best = all[0];
        cnt.set(skey(best), (cnt.get(skey(best)) || 0) + 1);
        this.asg.set(u.id, { key: skey(best), spot: best, why: 'dist' });
      }
      strike = [];
    }

    // Sicherung des aktiven Orts bewerten
    if (active && active.spot && (active.mode === 'attack' || active.mode === 'comb' || active.mode === 'move')) {
      const s = active.spot, st = this.spot(s);
      st.s = s;
      const R = Math.max(s.r, 14);
      const own = strike.filter((u) => d2(u.pos.x, u.pos.z, s.x, s.z) < R * R);
      const need = Math.min(3, strike.length);
      let ok = own.length >= need && need > 0;
      if (ok && active.mode !== 'move' && (W.anyVisNear(s.x, s.z, s.r + 10) || W.visStruct.some((e) => e.weapons.length && d2(e.pos.x, e.pos.z, s.x, s.z) < (s.r + 6) ** 2))) ok = false;
      if (ok && active.task.kind === KIND.ENG && W.eng.length) {
        const er = Math.max(5, Math.min(8, s.r * 0.5));
        if (W.eng.some((e) => d2(e.pos.x, e.pos.z, s.x, s.z) < er * er)) st.engT += this.o.period; else ok = false;
        if (st.engT < 16) ok = false;
      }
      st.held = ok ? st.held + 1 : 0;
      if (!st.secured && st.held >= 3) {
        st.secured = true;
        // Besatzung zurücklassen, wenn der Ort genommen (nicht nur durchquert) werden soll
        const k = active.task.kind;
        if ((k === KIND.CAPTURE || active.task.flags.hold) && active.mode === 'attack') {
          st.keep = true;
          const inf = strike.filter((u) => this.unit(u).role === 'inf').sort((a, b) => d2(a.pos.x, a.pos.z, s.x, s.z) - d2(b.pos.x, b.pos.z, s.x, s.z) || a.id - b.id);
          const more = seq.some((t) => t.spots.some((q) => !this.spot(q).secured));
          const n = more ? clamp(Math.round(inf.length * 0.25), 2, 6) : 0;
          if (strike.length - n >= 3) for (const u of inf.slice(0, n)) this.asg.set(u.id, { key: st.key, spot: s, why: 'detach' });
          strike = strike.filter((u) => !this.asg.has(u.id));
        }
      }
    }
    return { active, strike, holdSpots, keepSpots, c, tasks, req };
  }

  // kurze Lagezeile für Protokolle
  describe() {
    const p = this.plan;
    if (!p) return '-';
    const a = p.active;
    const h = new Map();
    for (const v of this.asg.values()) h.set(v.key, (h.get(v.key) || 0) + 1);
    return (a ? `${a.mode}[${a.task.id}]→${a.spot ? (a.spot.label || '') + '@' + skey(a.spot) : '?'} n${p.strike.length}` : 'halten')
      + (h.size ? ' H{' + [...h].map(([k, n]) => k + '=' + n).join(' ') + '}' : '')
      + ' T{' + p.tasks.map((t) => t.id + ':' + t.kind[0] + (t.spots.length || '')).join(' ') + '}';
  }
}

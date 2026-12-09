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
import { KIND, taskFor, cleanText } from './classify.js';
import { HINTS } from './hints.js';
import { Tactics } from './tactics.js';
import { d2, clamp, skey, overlap } from './util.js';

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
    this.holdOK = new Set();                  // als Halteort anerkannte Orte
    this.counts = new Map();                  // Zielzähler „(n/m)“ je Ziel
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
    if (!this.places) {
      // benannte Kartenobjekte (Ortschaften, Höhen, Brücken, Straßen) als Ortsverzeichnis – steht dem Spieler auf der Karte
      this.places = [];
      for (const f of this.g.mission?.map?.features || []) {
        if (!f.name) continue;
        if (Number.isFinite(f.x) && Number.isFinite(f.z)) this.places.push({ name: f.name, x: f.x, z: f.z, r: Math.min(40, f.r || Math.max(f.w || 0, f.d || 0) || 20) });
        else if (Array.isArray(f.pts) && f.pts.length) { const q = f.pts[f.pts.length >> 1]; this.places.push({ name: f.name, x: q[0], z: q[1], r: 20 }); }
      }
    }
    const world = { half: W.half, places: this.places, assets: W.assets, near: (x, z, r) => W.fighters.some((u) => d2(u.pos.x, u.pos.z, x, z) < r * r) || W.statics.some((u) => d2(u.pos.x, u.pos.z, x, z) < r * r) };
    for (const o of this.g.objectives) {
      if (o.hidden || o.state !== 'open') continue;
      let h = hints[o.id] || null;
      if (Array.isArray(h)) h = h.find((v) => !v.text || new RegExp(v.text, 'i').test(o.text)) || null;   // Varianten je Zieltext (Phasen)
      if (h && h.kind === 'ignore') continue;
      const ck = o.id + '|' + o.text.replace(/[\d:]+/g, '#') + '|' + W.markers.length;
      let t = this.taskCache.get(ck);
      if (!t) { t = taskFor(o, W.markers, h, world); this.taskCache.set(ck, t); }
      // Zähler im Zieltext gestiegen („(1/3)“ → „(2/3)“): der gerade bearbeitete Ort ist erledigt
      const cn = /(\d+)\s*\/\s*(\d+)/.exec(o.text);
      if (cn) {
        const v = +cn[1], old = this.counts.get(o.id);
        if (old !== undefined && v > old) { const a = this.plan?.active; if (a && a.task.id === o.id && a.spot) { const st = this.spot(a.spot); st.secured = true; st.done = true; st.s = a.spot; } }
        this.counts.set(o.id, v);
      }
      out.push(t);
    }
    if (this.hint?.order) { const ord = this.hint.order; out.sort((a, b) => (ord.indexOf(a.id) + 1 || 99) - (ord.indexOf(b.id) + 1 || 99)); }
    // Begleitaufgabe ohne von der Mission geführte Kolonne: die im Ziel genannten eigenen Einheiten („Lkw“, „Verwundete“)
    // sind Schützlinge – sie kämpfen nicht vorn mit, sondern folgen der Truppe und ziehen nach, wenn der Zielort frei ist
    const esc = out.find((t) => t.kind === KIND.ESCORT && !t.optional);
    if (esc && !this.convoyOf(W).length) {
      const txt = cleanText(esc.text);
      let any = false;
      for (const u of W.units) { const st = this.unit(u); if (st.wardT !== esc.id) { st.wardT = esc.id; st.ward = overlap(txt, u.name) >= 1 || (u.tags.has('wounded') && /verwundet/i.test(txt)); } if (st.ward) any = true; }
      if (!any) for (const u of W.units) { const st = this.unit(u); if (st.role === 'truck') st.ward = true; }
    } else if (!esc) for (const u of W.units) { const st = this.unit(u); if (st.ward) { st.ward = false; st.wardT = null; } }
    this.tasks = out;
    return out;
  }

  // ---------------------------------------------------------------- Aufgabenplanung
  centroid(list) {
    if (!list.length) return this.home.slice();
    let x = 0, z = 0; for (const u of list) { x += u.pos.x; z += u.pos.z; }
    return [x / list.length, z / list.length];
  }
  hasKeep() { for (const st of this.spots.values()) if (st.secured && st.keep && st.s) return true; return false; }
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
        if (conv.length) {
          // steht die Kolonne länger und ist eine frühere Aufgabe noch offen (Strecke nicht frei), erst diese weiter abarbeiten
          const cc = this.centroid(conv), cm = this.convM || (this.convM = { x: cc[0], z: cc[1], t: W.t });
          if (d2(cm.x, cm.z, cc[0], cc[1]) > 9) { cm.x = cc[0]; cm.z = cc[1]; cm.t = W.t; }
          if (fallback && W.t - cm.t > 40) continue;
          active = { task: t, mode: 'escort', conv, spot: t.spots[0] || null }; break;
        }
        if (!t.spots.length) continue;
      }
      if (!t.spots.length) {
        // Ort unbekannt: der Gegner steht am ehesten auf dem Weg zum nächsten bekannten Zielort – dorthin vorgehen
        const nx = seq.find((q) => q !== t && q.spots.length);
        active = { task: t, mode: 'search', spot: null, via: nx ? nx.spots[0] : null };
        break;
      }
      let open = t.spots.filter((s) => !this.spot(s).secured);
      const fresh = open.filter((s) => !(this.spot(s).defer > W.t));
      if (fresh.length) open = fresh;
      // Rückzug (weg vom Gegner): schneller Marsch. Ausbruch (durch den Gegner): kämpfend wie ein Angriff.
      const tl = t.text.toLowerCase().replace(/ü/g, 'u');
      const breakout = /ausbruch|ausbrechen|entkommen/.test(tl);
      const retreat = t.kind === KIND.REACH && (breakout || /ruckzug|sammelpunkt|sammelraum|abholpunkt|zuruck|nachziehen|nachhut/.test(tl));
      if (open.length) {
        open.sort((a, b) => d2(a.x, a.z, c[0], c[1]) - d2(b.x, b.z, c[0], c[1]) || a.x - b.x || a.z - b.z);
        // angefangenes Ziel beibehalten (kein Pendeln zwischen zwei gleich weiten Orten)
        const cur = this.plan?.active?.spot;
        const keep = cur && open.find((s) => skey(s) === skey(cur));
        const sp = keep || open[0], sst = this.spot(sp);
        // festgefahren: nach 4 min ohne Erfolg erst einen anderen offenen Ort derselben Aufgabe versuchen
        if (sst.since === undefined || this.lastSpot !== sst.key) sst.since = W.t;
        this.lastSpot = sst.key;
        if (W.t - sst.since > 240 && open.length > 1) { sst.defer = W.t + 200; sst.since = undefined; }
        active = { task: t, mode: retreat ? 'move' : 'attack', spot: sp, breakout };
        break;
      }
      // alle Orte gesichert, Ziel noch offen: Orte durchkämmen (verborgene Gegner), nach 100 s weiter zur nächsten Aufgabe
      const cs = this.spot(t.spots[0]);
      if (cs.comb0 === null) cs.comb0 = W.t;
      const i = Math.floor((W.t - cs.comb0) / 45) % t.spots.length;
      const cand = { task: t, mode: retreat ? 'move' : 'comb', spot: t.spots[i], breakout, grow: Math.min(4, Math.floor((W.t - cs.comb0) / 100)) };
      if (W.t - cs.comb0 < 100 || retreat) { active = cand; break; }
      if (!fallback) fallback = cand;
    }
    // alles Bekannte ist gesichert, aber ein Ziel bleibt offen (verborgene Reste): abwechselnd die Orte in wachsendem
    // Umkreis durchkämmen und das Gelände nach Gegnern abstreifen
    if (!active && fallback) active = Math.floor(W.t / 120) % 2 === 0 ? fallback : { task: fallback.task, mode: 'search', spot: null, via: null };
    // Halteziel, das zugleich Vernichtung verlangt („Kolonne aufreiben“): ist es am Halteort länger ruhig, Reste aufspüren
    if (!active) {
      const hd = holds.find((t) => t.flags.hunt);
      if (hd) {
        if (W.vis.some((e) => !e.type.air && F.some((u) => d2(u.pos.x, u.pos.z, e.pos.x, e.pos.z) < 70 * 70))) this.quietT = W.t;
        if (this.quietT === undefined) this.quietT = W.t;
        if (W.t - this.quietT > 60 && W.t > 240) active = { task: hd, mode: 'search', spot: null };
      }
    }

    // Halteorte: Marker der Halteziele; ohne Marker der eigene Standort; dazu gesicherte Orte mit Besatzung
    const holdSpots = [];
    // Halten kann man nur, wo man steht (oder was man genommen hat): Marker fern der eigenen Truppe zählen nicht als Halteort
    // (z. B. „… bis der Entsatz eintrifft“ ↔ Marker „Entsatz“); dann die blau markierten eigenen Schlüsselpunkte, sonst der Standort.
    const nearOwn = (s, r) => F.some((u) => d2(u.pos.x, u.pos.z, s.x, s.z) < r * r) || W.statics.some((u) => d2(u.pos.x, u.pos.z, s.x, s.z) < r * r);
    const plausible = (t) => {
      if (t.hint?.at || t.hint?.marker) return t.spots;
      // blass markierte Orte sind Hinweise (Entsatzrichtung, Landezone), keine Stellungen: nur wenn die Truppe dort steht
      let sp = t.spots.filter((s) => this.holdOK.has(skey(s)) || this.spot(s).secured || nearOwn(s, s.r + (/^#(ffe9a8|e8e0c8)$/i.test(s.color || '') ? 50 : 200)));
      if (!sp.length && !active) sp = W.markers.filter((m) => /^#5db8ff$/i.test(m.color || '') && nearOwn(m, (m.r || 16) + 110)).map((m) => ({ x: m.x, z: m.z, r: m.r || 16, label: m.label || '' }));
      for (const s of sp) this.holdOK.add(skey(s));
      return sp;
    };
    const hsp = new Map(holds.map((t) => [t.id, plausible(t)]));
    const named = holds.some((t) => hsp.get(t.id).length);
    for (const t of holds) {
      let sp = hsp.get(t.id);
      if (!sp.length) {
        if (named || active || this.hasKeep()) continue;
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
    // Steht ein Halteziel an erster Stelle (laufende Haltephase), geht für Nebenaufgaben nur ein Kommando hinaus
    // (Pioniere + Sicherung, höchstens ein Drittel) – die Masse bleibt in der Stellung
    const holdFirst = !!active && active.mode !== 'move' && req[0]?.kind === KIND.HOLD && holdSpots.length > 0;
    if (holdFirst) {
      const T = active.spot || active.via || { x: c[0], z: c[1] };
      const want = Math.max(3, Math.round(F.length * 0.3));
      const engTask = active.task.kind === KIND.ENG || active.task.flags.eng;
      const pool = F.filter((u) => !this.asg.has(u.id) || this.asg.get(u.id).why === 'guard');
      const sc = (u) => (this.unit(u).det ? -1e9 : 0) + (engTask && this.unit(u).role === 'eng' ? -1e6 : 0) + d2(u.pos.x, u.pos.z, T.x, T.z);
      pool.sort((a, b) => sc(a) - sc(b) || a.id - b.id);
      pool.forEach((u, i) => {
        const us = this.unit(u);
        if (i < want) { us.det = true; this.asg.delete(u.id); return; }
        us.det = false;
        if (this.asg.has(u.id)) return;
        let best = holdSpots[0], bd = Infinity;
        for (const h of holdSpots) { const d = d2(u.pos.x, u.pos.z, h.x, h.z); if (d < bd) { bd = d; best = h; } }
        this.asg.set(u.id, { key: skey(best), spot: best, why: 'guard' });
      });
    } else for (const [id, a] of [...this.asg]) if (a.why === 'guard') this.asg.delete(id);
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

    // Mehrere offene Orte derselben Aufgabe und verstreute Kräfte (Luftlandung, getrennte Gruppen): jede Einheit nimmt
    // den Ort, der ihr deutlich näher liegt als der Hauptort – die Gruppen greifen gleichzeitig an
    if (active && active.spot && (active.mode === 'attack' || active.mode === 'comb' || active.mode === 'move')) {
      const parts = new Map([[skey(active.spot), { spot: active.spot, units: [], mode: active.mode }]]);
      const open = active.mode === 'attack' ? active.task.spots.filter((s) => !this.spot(s).secured && s !== active.spot) : [];
      for (const u of strike) {
        let tgt = active.spot;
        if (open.length) {
          const us = this.unit(u), da = d2(u.pos.x, u.pos.z, active.spot.x, active.spot.z);
          let n = open.find((s) => skey(s) === us.sub) || null;
          if (!n) { let bd = da * 0.36; for (const s of open) { const d = d2(u.pos.x, u.pos.z, s.x, s.z); if (d < bd) { bd = d; n = s; } } }
          us.sub = n ? skey(n) : null;
          if (n) tgt = n;
        }
        const k = skey(tgt);
        if (!parts.has(k)) parts.set(k, { spot: tgt, units: [], mode: 'attack' });
        parts.get(k).units.push(u);
      }
      active.parts = [...parts.values()].filter((p) => p.units.length);
      for (const p of active.parts) this.secure(W, active, p, seq);
      strike = strike.filter((u) => !this.asg.has(u.id));
      for (const p of active.parts) p.units = p.units.filter((u) => !this.asg.has(u.id));
    }
    return { active, strike, holdSpots, keepSpots, c, tasks, req };
  }

  // Sicherung eines Orts bewerten: eigene Kräfte darin, einige Takte kein Gegner zu sehen → gesichert (Besatzung bleibt zurück)
  secure(W, active, part, seq) {
    const s = part.spot, st = this.spot(s), G = part.units;
    st.s = s;
    const R = Math.max(s.r, 14);
    const own = G.filter((u) => d2(u.pos.x, u.pos.z, s.x, s.z) < R * R);
    const need = Math.min(3, G.length);
    let ok = own.length >= need && need > 0;
    if (ok && active.mode !== 'move' && (W.anyVisNear(s.x, s.z, s.r + 10) || W.visStruct.some((e) => e.weapons.length && d2(e.pos.x, e.pos.z, s.x, s.z) < (s.r + 6) ** 2))) ok = false;
    if (ok && active.task.kind === KIND.ENG && W.eng.length + W.engCarried > 0) {
      // Pionierarbeit: erst fertig, wenn der Zielzähler steigt (st.done) – ohne Zähler nach 24 s Arbeit, spätestens nach 150 s
      const er = Math.max(9, Math.min(14, s.r * 0.8));
      if (W.eng.some((e) => d2(e.pos.x, e.pos.z, s.x, s.z) < er * er)) st.engT += this.o.period;
      if (st.engT < (active.task.count ? 150 : 24)) ok = false;
    }
    if (ok && active.task.count && active.task.spots.length > 1 && part.mode === 'attack' && !st.done) {
      // Zähler-Ziel mit mehreren Orten: am Ort bleiben und durchkämmen, bis der Zähler steigt (höchstens 90 s)
      st.waitT = (st.waitT || 0) + this.o.period;
      if (st.waitT < 90) { ok = false; part.mode = 'comb'; }
    }
    st.held = ok ? st.held + 1 : 0;
    if (st.secured || st.held < 3) return;
    st.secured = true;
    // Besatzung zurücklassen, wenn der Ort genommen (nicht nur durchquert) werden soll
    const k = active.task.kind;
    if ((k === KIND.CAPTURE || active.task.flags.hold) && active.mode !== 'move') {
      st.keep = true;
      const inf = G.filter((u) => this.unit(u).role === 'inf').sort((a, b) => d2(a.pos.x, a.pos.z, s.x, s.z) - d2(b.pos.x, b.pos.z, s.x, s.z) || a.id - b.id);
      const more = seq.some((t) => t.spots.some((q) => !this.spot(q).secured));
      const n = more ? clamp(Math.round(inf.length * 0.25), 2, 6) : 0;
      if (G.length - n >= 3 || active.parts.length > 1) for (const u of inf.slice(0, n)) this.asg.set(u.id, { key: st.key, spot: s, why: 'detach' });
    }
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

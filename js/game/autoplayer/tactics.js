// Taktische Ausführung des Plans – alles über Spielerbefehle (game.command):
//   Angriff:  Infanterie voraus, Panzer dahinter (überwachen und nachziehen), kein Vorfahren in erkannte Panzerabwehr,
//             Feuerunterstützung auf erkannte Stellungen, Aufklärung vor dem Vorrücken, Pioniere für Minen/Sperren/Brücken,
//             Versorgung/Sanitäter/Instandsetzung folgen, beschädigte Fahrzeuge weichen aus.
//   Halten:   Plätze am Ort beziehen, eingraben, Blickrichtung zur Bedrohung, Eindringlinge im Ort bekämpfen.
//   Marsch:   geschlossen zum Ort (Rückzug/Ausbruch), Eskorte: vor der geführten Kolonne sichern.
import { canDo } from '../canDo.js';
import { KIND } from './classify.js';
import { rangeOf, isAtThreat } from './sense.js';
import { d2, dist, clamp, GOLD, skey, overlap } from './util.js';

const STRIKE_RX = /arty|artiller|himars|tornado|storm|airstrike|_cas|su25|mig|hind|grad|katyusha|nebelwerfer|mortar|fpv|lancet|bomb|stuka|jabo/;
const RECON_RX = /scan|drone|recon|flare|aufkl/;
const DROP_RX = /airdrop|paradrop/;

export class Tactics {
  constructor(C) { this.C = C; this.g = C.g; this.abT = -99; this.brT = -99; this.reconT = -99; this.mines = new Map(); }

  // Befehl nur absetzen, wenn er sich vom letzten unterscheidet (oder die Einheit untätig liegen geblieben ist)
  order(u, key, c, redo = 8) {
    const st = this.C.unit(u), t = this.g.time;
    if (st.key === key && (u.order || t - st.t < redo)) return false;
    st.key = key; st.t = t;
    c.ids = [u.id];
    return this.C.cmd(c);
  }
  moveTo(u, key, x, z, attackMove = true, near = 4) {
    if (d2(u.pos.x, u.pos.z, x, z) < near * near) { const st = this.C.unit(u); if (st.key !== key) { st.key = key; st.t = this.g.time; } return false; }
    const v = this.via(u, x, z);
    if (v) return this.order(u, key + '~' + v[2], { t: 'move', x: v[0], z: v[1], attackMove: attackMove && u.weapons.length > 0 }, 4);
    return this.order(u, key, { t: 'move', x, z, attackMove: attackMove && u.weapons.length > 0 });
  }
  // erkannte (markierte) Minenfelder umgehen: liegt eines auf der Geraden zum Ziel, erst seitlich daran vorbei
  via(u, x, z) {
    const ms = this.mineMarks;
    if (!ms || !ms.length || this.C.unit(u).role === 'eng') return null;
    const px = u.pos.x, pz = u.pos.z, dx = x - px, dz = z - pz, L = Math.hypot(dx, dz);
    if (L < 6) return null;
    for (const m of ms) {
      const R = m.r + 7;
      const tt = clamp(((m.x - px) * dx + (m.z - pz) * dz) / (L * L), 0, 1);
      const cx = px + dx * tt, cz = pz + dz * tt;
      const off = Math.hypot(m.x - cx, m.z - cz);
      if (off >= R || d2(x, z, m.x, m.z) < R * R && d2(px, pz, m.x, m.z) < R * R) continue;
      // seitlicher Wegpunkt auf der Seite, auf der die Gerade ohnehin vorbeiführt
      let nx = cx - m.x, nz = cz - m.z; const nl = Math.hypot(nx, nz);
      if (nl < 0.5) { nx = -dz / L; nz = dx / L; } else { nx /= nl; nz /= nl; }
      const wx = m.x + nx * (R + 8), wz = m.z + nz * (R + 8);
      if (d2(px, pz, wx, wz) < 36) continue;
      return [wx, wz, Math.round(m.x) + ':' + Math.round(m.z)];
    }
    return null;
  }
  halt(u, key) {
    const st = this.C.unit(u);
    if (st.key === key) return;
    st.key = key; st.t = this.g.time;
    if (u.order) this.C.cmd({ t: 'stop', ids: [u.id] });
  }
  attack(u, e) {
    const st = this.C.unit(u), key = 'a' + e.id;
    if (st.key === key && (u.order || this.g.time - st.t < 6)) return;
    st.key = key; st.t = this.g.time;
    if (!this.C.cmd({ t: 'attack', ids: [u.id], target: e.id })) this.C.cmd({ t: 'move', ids: [u.id], x: e.pos.x, z: e.pos.z, attackMove: true });
  }
  nearestVis(W, x, z, r, f) {
    let best = null, bd = r * r;
    for (const e of W.vis) { if (e.type.air || (f && !f(e))) continue; const d = d2(e.pos.x, e.pos.z, x, z); if (d < bd) { bd = d; best = e; } }
    if (best || f) return best;
    // kein beweglicher Gegner in der Nähe: erkundete Anlagen (Bunker, MG-Nester, Zielobjekte)
    bd = Math.min(r, 60) ** 2;
    for (const e of W.visStruct) { const d = d2(e.pos.x, e.pos.z, x, z); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  // Munition leer: zum Versorgungs-Lkw gehen und auffüllen
  resupply(W) {
    const C = this.C;
    const trucks = W.support.filter((u) => u.supply && u.supply.ammo > 0);
    if (!trucks.length) return;
    for (const u of W.fighters.concat(W.arty)) {
      const ai = u.ammoInfo?.();
      if (!ai || !(ai.max > 0)) continue;
      const us = C.unit(u), f = ai.cur / ai.max;
      if (!us.rs && f < 0.1) us.rs = true; else if (us.rs && f > 0.6) us.rs = false;
      if (!us.rs) continue;
      let tr = null, bd = 160 * 160;
      for (const q of trucks) { const d = d2(q.pos.x, q.pos.z, u.pos.x, u.pos.z); if (d < bd) { bd = d; tr = q; } }
      if (!tr) { us.rs = false; continue; }
      this.busy.add(u.id);
      const rad = (tr.type.supply?.radius || 15) * 0.6;
      const a = u.id * GOLD;
      if (bd > rad * rad) this.moveTo(u, 'rs' + tr.id, tr.pos.x + Math.sin(a) * rad * 0.6, tr.pos.z + Math.cos(a) * rad * 0.6, false, 3);
    }
  }
  slotAt(s, u, k = 0.5) {
    const a = u.id * GOLD, rr = Math.min(s.r * k, 14) * (0.35 + ((u.id * 7) % 10) / 15);
    return [s.x + Math.sin(a) * rr, s.z + Math.cos(a) * rr];
  }
  threatDir(s) {
    const C = this.C, t = this.g.time;
    let x = 0, z = 0, n = 0;
    for (const q of C.seen) if (t - q[2] < 150 && d2(q[0], q[1], s.x, s.z) < 220 * 220) { x += q[0]; z += q[1]; n++; }
    if (n >= 2) { x = x / n - s.x; z = z / n - s.z; if (Math.hypot(x, z) > 8) return Math.atan2(x, z); }
    const hx = s.x - C.home[0], hz = s.z - C.home[1];
    if (Math.hypot(hx, hz) > 25) return Math.atan2(hx, hz);
    return null;
  }

  // ================================================================== Hauptablauf je Takt
  execute(W, plan) {
    const C = this.C, a = plan.active;
    this.busy = new Set();
    this.mineMarks = W.markers.filter((m) => /minen|sprengfalle|ied/i.test(m.label || '') && !(this.mines.get(skey(m))?.t > 14));
    this.transports(W, plan);
    this.resupply(W);
    this.engineers(W, plan);
    // Besatzungen der Halteorte
    const groups = new Map();
    for (const u of W.fighters) { const as = C.asg.get(u.id); if (as) { if (!groups.has(as.key)) groups.set(as.key, { spot: as.spot, units: [] }); groups.get(as.key).units.push(u); } }
    for (const gq of groups.values()) this.hold(W, gq.units, gq.spot);
    // Stoßgruppe
    let T = null;
    if (a && plan.strike.length) {
      if (a.parts) {
        T = a.spot;
        for (const p of a.parts) {
          if (p.mode === 'comb') this.comb(W, p.units, p.spot);
          else if (p.mode === 'move') this.march(W, p.units, p.spot);
          else this.advance(W, p.units, p.spot, a);
        }
      }
      else if (a.mode === 'escort') { T = this.escortPoint(W, plan, a); this.advance(W, plan.strike, T, a); }
      else if (a.mode === 'search') { T = this.searchPoint(W, plan); if (T) this.advance(W, plan.strike, T, a); }
    }
    plan.T = T;
    this.artillery(W, plan, T);
    this.interceptors(W);
    this.followers(W, plan, T);
    this.airNaval(W, plan, T);
    this.abilities(W, plan, T);
  }

  // ================================================================== Angriff: überwachen und vorrücken
  advance(W, G, T, a) {
    const C = this.C;
    const c = C.centroid(G);
    let ax = T.x - c[0], az = T.z - c[1];
    const L = Math.hypot(ax, az) || 1; ax /= L; az /= L;
    const proj = (u) => (u.pos.x - c[0]) * ax + (u.pos.z - c[1]) * az;
    const inf = [], arm = [];
    for (const u of G) { if (this.busy.has(u.id)) continue; (u.type.infantry ? inf : arm).push(u); }
    const ps = inf.map(proj).sort((p, q) => p - q);
    const med = ps.length ? ps[ps.length >> 1] : 0, lead = ps.length ? ps[Math.floor(ps.length * 0.75)] : 0;
    const tk = 'g' + skey(T);
    const structs = W.visStruct.filter((q) => d2(q.pos.x, q.pos.z, T.x, T.z) < (T.r + 30) ** 2);
    for (const u of inf) {
      const r = rangeOf(u);
      // Sprengladungen (Pioniere, Kommandos) gehören an die Anlage am Zielort – die anderen decken
      if (structs.length && (u.type.engineer || u.weapons.some((w) => w.def.kind === 'charge'))) {
        let sb = structs[0], sd = Infinity;
        for (const q of structs) { const d = d2(q.pos.x, q.pos.z, u.pos.x, u.pos.z); if (d < sd) { sd = d; sb = q; } }
        this.attack(u, sb); continue;
      }
      const e = this.nearestVis(W, u.pos.x, u.pos.z, Math.max(50, r + 12));
      if (e) { if (r >= 38 || e.type.structure) this.attack(u, e); else this.moveTo(u, 'e' + e.id, e.pos.x, e.pos.z, true, 3); continue; }
      const p = proj(u), dT = dist(u.pos.x, u.pos.z, T.x, T.z);
      if (inf.length >= 4 && p > med + 30 && dT > T.r + 12 && L > 40) { this.halt(u, 'w' + tk); continue; }   // Spitze wartet auf den Trupp
      const [x, z] = this.slotAt(T, u);
      this.moveTo(u, tk, x, z, true);
    }
    for (const u of arm) {
      if (u.hp < u.maxHp * 0.3 && dist(u.pos.x, u.pos.z, C.home[0], C.home[1]) > 30) { this.moveTo(u, 'back', C.home[0], C.home[1], false); continue; }
      const r = rangeOf(u);
      const threat = u.type.armor === 'heavy' || u.type.vehicle ? this.nearestVis(W, u.pos.x, u.pos.z, 90, (e) => !e.type.infantry && isAtThreat(e)) : null;
      if (threat && inf.length >= 3) {
        // erkannte Pak/Panzer: nur aus der eigenen Reichweite bekämpfen, nicht davor auffahren
        const dd = dist(u.pos.x, u.pos.z, threat.pos.x, threat.pos.z);
        if (dd <= r + 2) this.attack(u, threat); else this.halt(u, 'ov' + threat.id);
        continue;
      }
      const e = this.nearestVis(W, u.pos.x, u.pos.z, r + 30);
      if (e) { this.attack(u, e); continue; }
      const p = proj(u), dT = dist(u.pos.x, u.pos.z, T.x, T.z);
      if (inf.length >= 3 && p > lead - 10 && dT > T.r + 14) { this.halt(u, 'w' + tk); continue; }              // Panzer hinter der Infanteriespitze
      const [x, z] = this.slotAt(T, u, 0.8);
      this.moveTo(u, tk, x, z, true, 6);
    }
  }
  // gesicherten Ort durchkämmen: verborgene Gegner aufstöbern
  comb(W, G, T) {
    const ph = Math.floor(this.g.time / 24);
    for (const u of G) {
      if (this.busy.has(u.id)) continue;
      const e = this.nearestVis(W, u.pos.x, u.pos.z, Math.max(50, rangeOf(u) + 10));
      if (e) { if (!u.type.infantry) this.attack(u, e); else this.moveTo(u, 'e' + e.id, e.pos.x, e.pos.z, true, 3); continue; }
      const a = (u.id + ph * 3) * GOLD, rr = (T.r * 0.9 + 12 * (1 + (this.C.plan?.active?.grow || 0))) * (0.25 + ((u.id + ph) % 4) * 0.25);   // Umkreis wächst, solange nichts gefunden wird
      this.moveTo(u, 'c' + skey(T) + ':' + ph, T.x + Math.sin(a) * rr, T.z + Math.cos(a) * rr, true, 3);
    }
  }
  // geschlossener Marsch (Rückzug, Ausbruch): schnell, Gegner nur in der Nähe bekämpfen
  march(W, G, T) {
    for (const u of G) {
      if (this.busy.has(u.id)) continue;
      const [x, z] = this.slotAt(T, u, 0.7);
      const hot = W.anyVisNear(u.pos.x, u.pos.z, 28);
      this.moveTo(u, 'm' + skey(T) + (hot ? 'h' : ''), x, z, hot, 5);
    }
  }
  // Eskorte: Sicherungsraum vor der Spitze der geführten Kolonne
  escortPoint(W, plan, a) {
    const conv = a.conv, dst = a.spot;
    let lead = conv[0], bd = Infinity;
    if (dst) for (const v of conv) { const d = d2(v.pos.x, v.pos.z, dst.x, dst.z); if (d < bd) { bd = d; lead = v; } }
    let dx, dz;
    if (dst) { dx = dst.x - lead.pos.x; dz = dst.z - lead.pos.z; } else { dx = Math.sin(lead.heading); dz = Math.cos(lead.heading); }
    const L = Math.hypot(dx, dz) || 1;
    // steht die Kolonne, liegt vorn etwas im Weg: Sicherungsraum schrittweise weiter voraus schieben
    const e = this.esc || (this.esc = { x: lead.pos.x, z: lead.pos.z, t: this.g.time, look: 45 });
    if (d2(e.x, e.z, lead.pos.x, lead.pos.z) > 36) { e.x = lead.pos.x; e.z = lead.pos.z; e.t = this.g.time; e.look = Math.max(45, e.look - 30); }
    else if (this.g.time - e.t > 16) {
      const c = plan.c, ahead = (c[0] - lead.pos.x) * dx / L + (c[1] - lead.pos.z) * dz / L;
      if (ahead > e.look - 25) e.look += 20;          // Stoßgruppe ist am Sicherungsraum angekommen → weiter voraus
    }
    const s = Math.min(e.look, L);
    return { x: lead.pos.x + dx / L * s, z: lead.pos.z + dz / L * s, r: 16, label: 'Kolonne' };
  }
  // kein Ort bekannt: nächsten sichtbaren Gegner angehen, sonst das Gelände abstreifen
  searchPoint(W, plan) {
    const C = this.C, c = plan.c;
    const e = this.nearestVis(W, c[0], c[1], 9999);
    if (e) return { x: e.pos.x, z: e.pos.z, r: 14, label: 'Gegner' };
    // erkundete gegnerische Anlagen (Kampfstände, Bunker, Zielobjekte): die nächste angehen
    let sb = null, sd = Infinity;
    for (const q of W.visStruct) { const d = d2(q.pos.x, q.pos.z, c[0], c[1]); if (d < sd) { sd = d; sb = q; } }
    if (sb) return { x: sb.pos.x, z: sb.pos.z, r: 12, label: sb.name || 'Anlage' };
    const via = plan.active?.via;
    if (via && d2(via.x, via.z, c[0], c[1]) > (via.r + 12) ** 2) return via;
    const h = W.half * 0.62;
    if (!this.pat) {
      this.pat = [];
      for (const [i, j] of [[0, 0], [0, -1], [1, 0], [-1, 0], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]]) this.pat.push({ x: i * h, z: j * h, r: 30, label: 'Suche', seen: false });
      this.pat.sort((p, q) => d2(q.x, q.z, C.home[0], C.home[1]) - d2(p.x, p.z, C.home[0], C.home[1]));   // fern vom Start zuerst (dort steht der Gegner)
    }
    for (const p of this.pat) if (!p.seen && d2(p.x, p.z, c[0], c[1]) < 35 * 35) p.seen = true;
    let cur = this.pat.find((p) => !p.seen);
    if (!cur) { for (const p of this.pat) p.seen = false; cur = this.pat[0]; }      // Runde beendet: von vorn
    // kein Vorankommen (Fluss, Sperre): Punkt auslassen
    const sp = this.patS || (this.patS = { x: c[0], z: c[1], t: this.g.time, p: cur });
    if (sp.p !== cur || d2(sp.x, sp.z, c[0], c[1]) > 144) { sp.x = c[0]; sp.z = c[1]; sp.t = this.g.time; sp.p = cur; }
    else if (this.g.time - sp.t > 40) { cur.seen = true; sp.t = this.g.time; }
    return cur;
  }

  // ================================================================== Halten
  hold(W, units, s) {
    const C = this.C, st = C.spot(s);
    const dir = this.threatDir(s);
    const zone = W.visNear(s.x, s.z, s.r + 10);
    for (const u of units) {
      if (this.busy.has(u.id)) continue;
      const us = C.unit(u);
      if (us.slotKey !== st.key) {
        const i = st.slots++, veh = !u.type.infantry;
        const r0 = clamp(s.r * 0.5, 6, 20) + (veh ? 5 : 0);
        const a = i * GOLD, rr = r0 * Math.sqrt(((i % 14) + 0.6) / 14);
        us.slotKey = st.key; us.slot = [s.x + Math.sin(a) * rr, s.z + Math.cos(a) * rr]; us.dug = false; us.face = null;
      }
      let e = null, bd = 50 * 50;
      for (const q of zone) { if (q.type.air) continue; const d = d2(q.pos.x, q.pos.z, u.pos.x, u.pos.z); if (d < bd) { bd = d; e = q; } }
      if (e) { if (!u.type.infantry || rangeOf(u) >= 38) this.attack(u, e); else this.moveTo(u, 'e' + e.id, e.pos.x, e.pos.z, true, 3); us.dug = false; continue; }
      const dd = dist(u.pos.x, u.pos.z, us.slot[0], us.slot[1]);
      if (dd > 5) { this.moveTo(u, 'h' + st.key, us.slot[0], us.slot[1], true, 3); us.dug = false; us.face = null; continue; }
      if (u.order) continue;
      if (!us.dug && u.type.infantry && canDo(this.g, 'dig', u) && !W.anyVisNear(u.pos.x, u.pos.z, 35)) { us.dug = true; C.cmd({ t: 'dig', ids: [u.id] }); continue; }
      if (dir !== null && !u.type.infantry && canDo(this.g, 'face', u)) {
        const q = Math.round(dir * 3);
        if (us.face !== q && !W.anyVisNear(u.pos.x, u.pos.z, rangeOf(u) + 5)) { us.face = q; C.cmd({ t: 'face', ids: [u.id], dir }); }
      }
    }
  }

  // ================================================================== Pioniere: Brücken, Sperren, Minen
  engineers(W, plan) {
    const C = this.C, g = this.g, a = plan.active, c = plan.c;
    if (!W.eng.length) return;
    const free = () => W.eng.filter((u) => !u.bridgeJob && !this.busy.has(u.id));
    for (const u of W.eng) if (u.bridgeJob) this.busy.add(u.id);
    // zerstörte Brücke am Weg: Notbrücke/Ponton schlagen
    if (g.time - this.brT >= 8 && a) {
      const T = a.spot || { x: c[0], z: c[1] };
      let bb = null, bd = Infinity;
      for (const b of W.bridges) {
        if (b.state !== 'destroyed') continue;
        const dc = dist(b.cx, b.cz, c[0], c[1]), dT = dist(b.cx, b.cz, T.x, T.z);
        if (dc > 260 && dT > 120) continue;
        if (dc + dT > dist(c[0], c[1], T.x, T.z) * 1.5 + 50) continue;   // nur Brücken am Weg zum Ziel, keine abseits liegenden
        const d = dc + dT; if (d < bd) { bd = d; bb = b; }
      }
      const fr = free();
      if (bb && fr.length) { this.brT = g.time; if (C.cmd({ t: 'buildbridge', ids: fr.map((u) => u.id), target: bb.id })) for (const u of fr) { this.busy.add(u.id); C.unit(u).key = 'bridge'; } }
    }
    // Pionieraufgabe am aktiven Ort (Sperre räumen, Ladung entschärfen, Sprengen): hingehen und dort arbeiten.
    // Erkannte Sperren/Sprengfallen einzeln angehen (stehen bleiben, bis sie geräumt sind), sonst Stationen im Ort abgehen.
    if (a && a.spot && (a.task.kind === KIND.ENG || a.task.flags.eng) && (a.mode === 'attack' || a.mode === 'comb')) {
      const s = a.spot, st = C.spot(s);
      const hot = W.anyVisNear(s.x, s.z, Math.min(22, s.r + 6));
      const near = dist(c[0], c[1], s.x, s.z) < s.r + 50;
      if (!hot && near) {
        const obst = W.obst.filter((o) => d2(o.pos.x, o.pos.z, s.x, s.z) < (s.r + 14) ** 2).sort((p, q) => d2(p.pos.x, p.pos.z, s.x, s.z) - d2(q.pos.x, q.pos.z, s.x, s.z) || p.id - q.id);
        const ph = Math.floor((st.engT || 0) / 10);
        const fr = free().sort((p, q) => d2(p.pos.x, p.pos.z, s.x, s.z) - d2(q.pos.x, q.pos.z, s.x, s.z) || p.id - q.id).slice(0, 4);
        fr.forEach((u, i) => {
          this.busy.add(u.id);
          if (obst.length) {
            const o = obst[i % obst.length], dd = dist(u.pos.x, u.pos.z, o.pos.x, o.pos.z);
            if (dd > 5.5) { const k = (dd - 4) / dd; this.moveTo(u, 'ob' + o.id, u.pos.x + (o.pos.x - u.pos.x) * k, u.pos.z + (o.pos.z - u.pos.z) * k, false, 1.5); }
            else if (u.order) this.halt(u, 'obw' + o.id);
            return;
          }
          const k = (ph + i) % 5, rr = Math.min(7, s.r * 0.45);
          const ox = k === 1 ? rr : k === 3 ? -rr : 0, oz = k === 2 ? rr : k === 4 ? -rr : 0;
          this.moveTo(u, 'eng' + skey(s) + ':' + k, s.x + ox, s.z + oz, false, 1.5);
        });
      }
    }
    // erkannte Minenfelder am Weg räumen
    for (const m of W.markers) {
      if (!/minen/i.test(m.label || '')) continue;
      const k = skey(m), ms = this.mines.get(k) || { t: 0 };
      this.mines.set(k, ms);
      if (ms.t > 14 || dist(m.x, m.z, c[0], c[1]) > 140) continue;
      const fr = free().sort((p, q) => d2(p.pos.x, p.pos.z, m.x, m.z) - d2(q.pos.x, q.pos.z, m.x, m.z) || p.id - q.id);
      if (!fr.length) break;
      const u = fr[0];
      this.busy.add(u.id);
      if (dist(u.pos.x, u.pos.z, m.x, m.z) < Math.max(4, m.r * 0.6)) ms.t += C.o.period;
      this.moveTo(u, 'mine' + k, m.x, m.z, false, 3);
    }
  }

  // ================================================================== Transporter: absitzen, anlanden
  transports(W, plan) {
    const C = this.C, a = plan.active, t = this.g.time;
    for (const v of W.carriers) {
      const us = C.unit(v);
      if (us.role === 'air' || us.role === 'naval') {
        const s = a?.spot || plan.holdSpots[0] || plan.T;
        if (s && (us.ulKey !== skey(s) || (!v.order && t - (us.ulT || -99) > 12))) {
          let x = s.x, z = s.z;
          if (us.role === 'naval') [x, z] = this.beach(v, s);
          us.ulKey = skey(s); us.ulT = t; C.cmd({ t: 'unload', ids: [v.id], x, z });
        }
        this.busy.add(v.id);
        continue;
      }
      const s = a?.spot;
      const close = !a || a.mode === 'comb' || (a.mode !== 'move' && s && dist(v.pos.x, v.pos.z, s.x, s.z) < Math.max(70, s.r + 40))
        || (a.mode !== 'move' && W.anyVisNear(v.pos.x, v.pos.z, 60)) || v.hp < v.maxHp * 0.5 || (a.mode === 'search');
      if (close && t - (us.ulT || -99) > 10) { us.ulT = t; C.cmd({ t: 'unload', ids: [v.id] }); }
    }
  }

  // Anlandepunkt eines Boots: letzter Wasserpunkt auf der Geraden zum Ziel (dort absitzen)
  beach(v, s) {
    const T = this.g.terrain;
    const dx = s.x - v.pos.x, dz = s.z - v.pos.z, L = Math.hypot(dx, dz) || 1;
    let x = v.pos.x, z = v.pos.z;
    for (let d = 3; d <= L; d += 3) {
      const qx = v.pos.x + dx / L * d, qz = v.pos.z + dz / L * d;
      if (!T.isWater(qx, qz)) break;
      x = qx; z = qz;
    }
    return [x, z];
  }

  // ================================================================== eigene Steilfeuerwaffen
  artillery(W, plan, T) {
    const C = this.C, c = plan.c;
    for (const u of W.arty) {
      const r = rangeOf(u);
      let mn = 0; for (const w of u.weapons) if (w.def.indirect && w.def.minRange) mn = Math.max(mn, w.def.minRange);
      let best = null, bs = 0;
      for (const e of W.vis.concat(W.visStruct.filter((q) => q.weapons.length))) {
        if (e.type.air) continue;
        const d = dist(e.pos.x, e.pos.z, u.pos.x, u.pos.z);
        if (d > r || d < mn + 4) continue;
        if (W.units.some((m) => d2(m.pos.x, m.pos.z, e.pos.x, e.pos.z) < 16 * 16)) continue;
        let s = this.weight(e); for (const f of W.vis) if (f !== e && d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 100) s += 1;
        if (s > bs) { bs = s; best = e; }
      }
      if (best) { this.attack(u, best); continue; }
      if (C.asg.size && !plan.active) continue;
      // nachziehen: hinter der Stoßgruppe, in Reichweite des Angriffsziels
      if (T && plan.strike.length) {
        const ax = T.x - c[0], az = T.z - c[1], L = Math.hypot(ax, az) || 1;
        const back = Math.min(40, Math.max(18, r * 0.3));
        const x = c[0] - ax / L * back + ((u.id % 5) - 2) * 4, z = c[1] - az / L * back + (((u.id >> 2) % 5) - 2) * 4;
        if (dist(u.pos.x, u.pos.z, T.x, T.z) > r * 0.8 && dist(u.pos.x, u.pos.z, x, z) > 18) this.moveTo(u, 'ar' + Math.round(x / 15) + ':' + Math.round(z / 15), x, z, false, 6);
      }
    }
  }
  weight(e) {
    if (e.type.structure) return 2.5;
    if (!e.type.infantry && (e.type.towable || !(e.speed > 0) || isAtThreat(e))) return 3;
    if (e.type.vehicle) return 2;
    return 1;
  }

  // ================================================================== Versorger, Sanitäter, Instandsetzung: folgen der Truppe
  followers(W, plan, T) {
    const C = this.C, c = plan.c, a = plan.active;
    if (!W.support.length) return;
    let ax = 0, az = 0;
    if (T) { ax = T.x - c[0]; az = T.z - c[1]; const L = Math.hypot(ax, az) || 1; ax /= L; az /= L; }
    let anchor = c;
    if (!plan.strike.length) {
      // Haltephase: beim stärksten Halteort bleiben
      const cnt = new Map(); let best = null, bn = 0;
      for (const v of C.asg.values()) { const n = (cnt.get(v.key) || 0) + 1; cnt.set(v.key, n); if (n > bn) { bn = n; best = v.spot; } }
      if (best) anchor = [best.x, best.z];
    }
    for (const u of W.support) {
      if (this.busy.has(u.id)) continue;
      // Marsch (Rückzug) – oder der Zielort eines Durchbruchs/Transports ist freigekämpft: Tross zieht nach
      const arrive = a && a.spot && T === a.spot && (a.task.kind === KIND.REACH || a.task.kind === KIND.ESCORT) && dist(c[0], c[1], T.x, T.z) < T.r + 25 && !W.anyVisNear(T.x, T.z, T.r + 30);
      const march = a && T && ((a.mode === 'move' && !a.breakout) || arrive);   // beim Ausbruch bleibt der Tross hinter den Kämpfern
      if (march) { const [x, z] = this.slotAt(T, u, 0.7); this.moveTo(u, 'm' + skey(T), x, z, false, 5); continue; }
      const role = C.unit(u).role;
      const back = role === 'medic' ? 6 : 22;
      const x = anchor[0] - ax * back + ((u.id % 5) - 2) * 3, z = anchor[1] - az * back + (((u.id >> 2) % 5) - 2) * 3;
      if (dist(u.pos.x, u.pos.z, x, z) > 16) this.moveTo(u, 'f' + Math.round(x / 12) + ':' + Math.round(z / 12), x, z, false, 5);
    }
  }

  // Knappe Abfangflugkörper gegen Hyperschallziele aufsparen: „Feuer halten“ lässt solche Starter nur noch auf die
  // Bedrohung schießen, die sonst niemand abfangen kann (Waffe mit threatsOnly)
  interceptors(W) {
    for (const u of W.statics) {
      const us = this.C.unit(u);
      if (us.icpt) continue;
      us.icpt = true;
      if (u.weapons.some((w) => w.def.threatsOnly && (w.def.intercept?.hypersonic || 0) >= 0.5) && !u.holdFire) this.C.cmd({ t: 'hold', ids: [u.id], value: true });
    }
  }

  // ================================================================== Luft- und Seefahrzeuge
  airNaval(W, plan, T) {
    const c = plan.c;
    for (const u of W.air) {
      if (this.busy.has(u.id)) continue;
      if (!u.weapons.length) {
        // Aufklärer: voraus über das nächste Ziel (Aufklären vor Vorrücken), sonst über den Halteort Richtung Bedrohung
        let p = T;
        if (!p && plan.holdSpots.length) { const s = plan.holdSpots[0], dir = this.threatDir(s); p = dir === null ? s : { x: s.x + Math.sin(dir) * 45, z: s.z + Math.cos(dir) * 45 }; }
        if (p) this.moveTo(u, 'sc' + Math.round(p.x / 10) + ':' + Math.round(p.z / 10), p.x, p.z, false, 12);
        continue;
      }
      const P = T || { x: c[0], z: c[1] };
      const e = this.nearestVis(W, P.x, P.z, 160);
      if (e) this.attack(u, e); else if (T) this.moveTo(u, 'sc' + skey(T), c[0], c[1], true, 15);
    }
    for (const u of W.naval) {
      if (this.busy.has(u.id) || !u.weapons.length) continue;
      const e = this.nearestVis(W, u.pos.x, u.pos.z, rangeOf(u) + 40);
      if (e) this.attack(u, e);
    }
  }

  // ================================================================== Unterstützungsfeuer, Aufklärung, Luftlandung
  abilities(W, plan, T) {
    const C = this.C, g = this.g, t = g.time;
    if (t - this.abT < 4) return;
    this.abT = t;
    const pl = g.playerById(C.me);
    if (!pl) return;
    const own = W.units.concat(W.passive);
    const cands = W.vis.filter((e) => !e.type.air).concat(W.visStruct.filter((e) => e.weapons.length));
    for (const a of pl.abilities) {
      if (!g.abilityAvailable(a)) continue;
      const id = a.id, nm = (id + ' ' + (a.def.name || '')).toLowerCase();
      // im Zieltext genannte Fähigkeit („MEDEVAC anfordern“): am Ort dieses Ziels einsetzen, sobald eigene Truppen dort stehen
      const named = plan.tasks.find((q) => q.spots.length && overlap(q.text, (a.def.name || '') + ' ' + id.replace(/_/g, ' ')) >= 1);
      if (named && !STRIKE_RX.test(nm)) {
        const s = named.spots[0];
        if (W.units.filter((u) => d2(u.pos.x, u.pos.z, s.x, s.z) < (s.r + 10) ** 2).length >= 2 && !W.anyVisNear(s.x, s.z, s.r + 15)
          && C.cmd({ t: 'ability', ability: id, x: s.x, z: s.z })) { C.stats.abil++; return; }
        continue;
      }
      if (/smoke|nebel(?!werfer)|medevac|\bew\b|eloka|seadrone|seedrohn/.test(nm)) continue;
      if (DROP_RX.test(nm)) {
        // Verstärkung absetzen: hinter der eigenen Truppe am Ziel bzw. am Halteort
        const s = T || plan.holdSpots[0];
        if (!s) continue;
        const c = plan.c;
        const far = dist(c[0], c[1], s.x, s.z);
        if (plan.active && far > 170) continue;
        const k = far > 30 ? 0.35 : 0;
        if (C.cmd({ t: 'ability', ability: id, x: s.x + (c[0] - s.x) * k, z: s.z + (c[1] - s.z) * k })) { C.stats.abil++; return; }
        continue;
      }
      if (RECON_RX.test(nm) && !STRIKE_RX.test(id)) {
        if (!T || t - this.reconT < 25 || W.anyVisNear(T.x, T.z, (T.r || 16) + 20)) continue;
        if (C.cmd({ t: 'ability', ability: id, x: T.x, z: T.z })) { this.reconT = t; C.stats.abil++; return; }
        continue;
      }
      if (!STRIKE_RX.test(nm)) continue;
      const safe = Math.max(26, (a.def.radius || 12) + 14);
      const need = a.charges === Infinity ? 2 : 3;
      let best = null, bs = need - 0.01;
      for (const e of cands) {
        let s = 0;
        for (const f of cands) if (d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 14 * 14) s += this.weight(f);
        if (T && d2(e.pos.x, e.pos.z, T.x, T.z) < 90 * 90) s *= 1.3;
        if (s <= bs) continue;
        if (own.some((m) => d2(m.pos.x, m.pos.z, e.pos.x, e.pos.z) < safe * safe)) continue;
        bs = s; best = e;
      }
      if (best && C.cmd({ t: 'ability', ability: id, x: best.pos.x, z: best.pos.z })) { C.stats.abil++; return; }
    }
  }
}

// V6-B: Befehlsleiste/Eingabe/Overlay für Minen legen, Formation und Bergepanzer-Reparatur (installiert von HudExt).
//
// Bedienung
//   Minen legen (Pioniere, alle Spielmodi): Knopf „Panzermine n“ / „Schützenmine n“ → Klick/Antippen = eine Mine,
//     Ziehen (Maus links bzw. ein Finger) = Minenreihe von Start- bis Endpunkt. Modus bleibt aktiv, bis Rechtsklick/Esc/Knopf
//     erneut oder der Vorrat leer ist. Kommando {t:'laymines', ids, kind, x, z, x2?, z2?} (logistics.js).
//   Formation: Knöpfe Block/Linie/Keil/Kolonne (aktive hervorgehoben) bzw. Taste K (weiterschalten) → {t:'formation', value, ids}.
//     Rechte Maustaste kurz halten (≈0,2 s) und ziehen = Zielpunkt + Ausrichtung der Formation (Pfeil und Plätze als Vorschau),
//     schnelles Ziehen mit rechts verschiebt wie bisher die Kamera. Kommando {t:'move', ids, x, z, dir}.
//   Reparatur: Bergepanzer/Werkstattwagen gewählt → Rechtsklick/Antippen auf beschädigtes eigenes Fahrzeug oder Knopf
//     „Reparieren“ + Fahrzeug wählen → {t:'repair', ids, target}. Untätige Bergepanzer reparieren auch selbstständig.
//   Gamepad: alle Knöpfe über den Befehlsring (LB+RB); A am Cursor legt eine Mine bzw. wählt das Reparaturziel.
import { ORD, FORMATION_NAMES } from './orders.js';
import { drawIcon } from './icons.js';
import { canDo, able } from './canDo.js'; // V7-C

const LAY = { lay_at: 'at', lay_ap: 'ap' };
const fmOf = (g, list) => g.orders?.formationOf(g.localPlayerId, list) || 'block';

export class HudField {
  constructor(ext) {
    this.ext = ext;
    this.g = ext.g;
    this.hud = ext.hud;
    this.lay = null;     // laufendes Ziehen einer Minenreihe { id, sx, sy, start, cur }
    this.orient = null;  // Rechtsklick-Ziehen { id, sx, sy, t, on, start, cur, ctrl }
    queueMicrotask(() => this.install());
    // einmaliger Bedienhinweis je Sitzung, sobald Pioniere mit Minen bzw. ein Bergepanzer gewählt werden
    this.g.on?.('selection', () => {
      const own = this.g.selected.filter((u) => u.alive && this.g.isOwn(u));
      const touch = this.input?.touch;
      if (!this._hm && own.some((u) => u.type.engineer && (u.minesAT >= 1 || u.minesAP >= 1))) { this._hm = true; this.g.say('Hinweis', `Pioniere: „Panzermine“/„Schützenmine“ in der Befehlsleiste – ${touch ? 'antippen' : 'klicken'} legt eine Mine, Ziehen eine Minenreihe.`, 5); }
      else if (!this._hr && own.some((u) => u.type.repair)) { this._hr = true; this.g.say('Hinweis', `Bergepanzer: ${touch ? 'beschädigtes Fahrzeug antippen' : 'Rechtsklick auf ein beschädigtes Fahrzeug'} = Reparatur (Ketten, Module, Schaden).`, 5); }
    });
  }
  get input() { return this.hud.input; }

  // ---------------- Befehlsleiste ----------------
  sig(own) {
    const g = this.g;
    const eng = own.filter((u) => u.type.engineer);
    const rp = own.filter((u) => u.type.repair).length;
    return [eng.map((u) => Math.floor(u.minesAT || 0) + '/' + Math.floor(u.minesAP || 0)).join(','), rp, fmOf(g, own.filter((u) => !u.type.structure))].join(';');
  }
  formationButtons(mob, btn) {
    if (mob.length < 2) return '';
    const cur = fmOf(this.g, mob);
    // schmale Bildschirme (Handy): ein Umschalter mit aktueller Formation statt vier Knöpfen (Leiste bleibt kompakt)
    if (window.innerWidth < 700 && !(typeof matchMedia === 'function' && matchMedia('(orientation: portrait) and (max-width: 700px)').matches)) return btn('formation', '', 'formation_' + cur, 'Form.: ' + FORMATION_NAMES[cur], false, cur !== 'block');
    return ORD.formations.map((f) => btn('formation', f, 'formation_' + f, FORMATION_NAMES[f], false, f === cur)).join('');
  }
  buttons(own, pend, btn) {
    const g = this.g;
    // V7-C: Minen nur anzeigen, solange ein Pionier Vorrat hat (Vorrat 0 → Knopf weg; Nachschub: Lkw/Minen aufnehmen)
    const engAT = able(g, 'lay_at', own), engAP = able(g, 'lay_ap', own);
    let h = '';
    const at = engAT.reduce((s, u) => s + Math.floor(u.minesAT || 0) + Math.floor(u.mineStock || 0), 0);
    const ap = engAP.reduce((s, u) => s + Math.floor(u.minesAP || 0) + Math.floor(u.mineStock || 0), 0);
    if (engAT.length) h += btn('lay_at', '', 'mine', `Panzermine ${at}`, at < 1, pend?.b6 && pend.mode === 'lay_at');
    if (engAP.length) h += btn('lay_ap', '', 'mine', `Schützenmine ${ap}`, ap < 1, pend?.b6 && pend.mode === 'lay_ap');
    if (own.some((u) => canDo(g, 'face', u))) h += btn('face', '', 'face', 'Blickrichtung', false, pend?.b6 && pend.mode === 'face').replace(/title="[^"]*"/, `title="Blickrichtung (Z): ${this.input?.touch ? 'Karte antippen oder ziehen' : 'Klick oder Ziehen'} – Einheiten drehen sich auf der Stelle"`); // V7-R
    if (own.some((u) => canDo(g, 'repair', u))) h += btn('repair', '', 'repair', 'Reparieren', false, pend?.b6 && pend.mode === 'repair');
    return h;
  }
  // true = Aktion gehört hierher
  onAct(act, own) {
    const g = this.g;
    if (act.startsWith('fm_')) {
      const v = act.slice(3);
      if (!ORD.formations.includes(v)) return true;
      const mob = able(g, 'formation', own); // V7-C: nur fähige (bewegliche) Einheiten, mindestens 2
      if (mob.length < 2) return true;
      g.issueCommand({ t: 'formation', value: v, ids: mob.map((u) => u.id) });
      if (g.net?.isClient) { if (g.localPlayer) g.localPlayer.formation = v; for (const u of mob) u.formation = v; } // Anzeige sofort
      g.alert('Formation: ' + FORMATION_NAMES[v] + (this.input?.touch ? '' : ' – Rechte Maustaste halten und ziehen richtet aus'), 1.6);
      this.hud.refreshBuildbar(true);
      return true;
    }
    if (LAY[act] || act === 'repair' || act === 'face') { this.startTarget(act); return true; } // V7-R: face
    return false;
  }
  formationAct(own, kind) {
    if (kind && ORD.formations.includes(kind)) this.onAct('fm_' + kind, own); else this.cycleFormation(own);
  }
  cycleFormation(own) {
    const mob = able(this.g, 'formation', own); // V7-C
    if (mob.length < 2) return;
    const cur = fmOf(this.g, mob), next = ORD.formations[(ORD.formations.indexOf(cur) + 1) % ORD.formations.length];
    this.onAct('fm_' + next, own);
  }
  startTarget(mode) {
    const inp = this.input;
    if (!inp) return;
    if (inp.pendingBuild?.b6 && inp.pendingBuild.mode === mode) { inp.cancelBuild(); return; }
    inp.cancelAbility();
    if (inp.pendingBuild) inp.cancelBuild();
    inp.pendingBuild = { mode, ext: true, b6: true };
    const touch = inp.touch;
    const txt = mode === 'face' ? `Blickrichtung wählen – ${touch ? 'Karte antippen oder mit dem Finger in die Richtung ziehen' : 'Klick = dorthin schauen, Ziehen = Richtung zeigen'}` // V7-R
      : mode === 'repair' ? 'Beschädigtes Fahrzeug zum Reparieren wählen' + (touch ? ' – antippen' : ' – Klick wählt')
      : `${mode === 'lay_at' ? 'Panzerminen' : 'Schützenminen'} legen – ${touch ? 'antippen = eine Mine, mit dem Finger ziehen = Minenreihe' : 'Klick = eine Mine, Ziehen = Minenreihe'}`;
    this.hud.showTargetHint(txt, () => inp.cancelBuild());
    this.hud.refreshBuildbar(true);
  }
  ownSel() { return this.input.ownSelected(); }
  // Klick/Antippen im Zielmodus (über HudExt.fireTarget)
  fireTarget(x, y) {
    const g = this.g, inp = this.input, pb = inp.pendingBuild, own = this.ownSel();
    if (pb.mode === 'face') { // V7-R: Klick/Antippen = Blick vom Auswahlschwerpunkt zum Punkt
      const p = inp.ground(x, y), f = able(g, 'face', own);
      if (!p || !f.length) { g.audio.ui('fail'); return; }
      const cx = f.reduce((s, u) => s + u.pos.x, 0) / f.length, cz = f.reduce((s, u) => s + u.pos.z, 0) / f.length;
      if (Math.hypot(p.x - cx, p.z - cz) < 1.5) { g.audio.ui('fail'); return; }
      this.issueFace(Math.atan2(p.x - cx, p.z - cz), p.x, p.z);
      return;
    }
    if (pb.mode === 'repair') {
      const u = g.pickUnit(x, y, inp.touch ? 34 : undefined);
      const rps = able(g, 'repair', own);
      const ok = !!u && rps.length && g.issueCommand({ t: 'repair', ids: rps.map((o) => o.id), target: u.id, queue: inp.keys.has('Shift') || undefined });
      if (!ok) { g.audio.ui('fail'); g.alert('Kein beschädigtes eigenes Fahrzeug gewählt.', 1.4); return; }
      inp.cancelBuild();
      return;
    }
    const kind = LAY[pb.mode];
    if (!kind) return;
    const p = inp.ground(x, y);
    if (!p) return;
    this.issueLay(kind, p.x, p.z);
  }
  // V7-R: Blickrichtung auf der Stelle (alle fähigen Einheiten der Auswahl); Modus endet danach
  issueFace(dir, mx, mz) {
    const g = this.g, inp = this.input, f = able(g, 'face', this.ownSel());
    if (!f.length) return false;
    const cmd = { t: 'face', ids: f.map((u) => u.id), dir: Math.round(dir * 1000) / 1000 };
    const ok = g.issueCommand(cmd);
    if (ok === false) { g.audio.ui('fail'); return false; }
    if (mx !== undefined) g.effects.marker(mx, mz, 0x9ec5ff, 0.8, 1.6);
    this.faceFlash = { t: performance.now(), ids: cmd.ids, dir: cmd.dir };
    if (inp.pendingBuild?.mode === 'face') inp.cancelBuild();
    this.hud.refreshBuildbar(true);
    return true;
  }
  // V7-R: Bewegen mit Ausrichtung (Rechtsklick/Finger halten + ziehen): bewegliche Einheiten laufen hin und schauen in Zugrichtung,
  // unbewegliche (aber drehbare) Einheiten drehen sich nur
  issueOrient(start, dir, { ctrl = false, shift = false } = {}) {
    const g = this.g, inp = this.input, own = this.ownSel();
    const mob = own.filter((u) => !u.type.structure && u.speed > 0), stat = able(g, 'face', own).filter((u) => !(u.speed > 0));
    const q = shift || inp.queueMode || undefined;
    if (mob.length) g.issueCommand({ t: 'move', ids: mob.map((u) => u.id), x: start.x, z: start.z, dir, attackMove: ctrl || undefined, queue: q });
    if (stat.length) g.issueCommand({ t: 'face', ids: stat.map((u) => u.id), dir });
    g.effects.marker(start.x, start.z, 0xc8dc96, 0.8, 2);
    this.faceFlash = { t: performance.now(), ids: own.map((u) => u.id), dir };
  }
  // V7-R: Gamepad – rechter Stick zeigt die Richtung im Modus „Blickrichtung“, Loslassen bestätigt
  padFace(rx, ry, rm, dt) {
    const g = this.g, f = able(g, 'face', this.ownSel());
    if (!f.length) { this.faceDrag = null; return; }
    const cx = f.reduce((s, u) => s + u.pos.x, 0) / f.length, cz = f.reduce((s, u) => s + u.pos.z, 0) / f.length;
    if (rm > 0.4) {
      const yaw = g.camera.yaw, c = Math.cos(yaw), s = Math.sin(yaw);
      const wx = rx * c + ry * s, wz = -rx * s + ry * c, dir = Math.atan2(wx, wz);
      this.faceDrag = { pad: true, t: (this.faceDrag?.pad ? this.faceDrag.t : 0) + dt, start: { x: cx, z: cz }, cur: { x: cx + Math.sin(dir) * 14, z: cz + Math.cos(dir) * 14 }, dir };
    } else if (this.faceDrag?.pad) {
      const d = this.faceDrag; this.faceDrag = null;
      if (d.t > 0.12) this.issueFace(d.dir);
    }
  }
  issueLay(kind, x, z, x2, z2) {
    const g = this.g, inp = this.input, own = this.ownSel();
    const eng = able(g, kind === 'at' ? 'lay_at' : 'lay_ap', own); // V7-C
    const cmd = { t: 'laymines', ids: eng.map((u) => u.id), kind, x, z };
    if (x2 !== undefined) { cmd.x2 = x2; cmd.z2 = z2; }
    if (inp.keys.has('Shift') || inp.queueMode) cmd.queue = true;
    const ok = eng.length && g.issueCommand(cmd);
    if (!ok) { g.audio.ui('fail'); g.alert('Hier können keine Minen gelegt werden (Vorrat, Wasser oder Gebäude).', 1.6); return false; }
    g.effects.marker(x, z, kind === 'at' ? 0xc8402c : 0xe0b52a, 0.8, 1.6);
    if (x2 !== undefined) g.effects.marker(x2, z2, kind === 'at' ? 0xc8402c : 0xe0b52a, 0.8, 1.6);
    // Vorrat aufgebraucht → Modus beenden (sonst aktiv lassen für weitere Minen)
    const left = eng.reduce((s, u) => s + (kind === 'at' ? u.minesAT : u.minesAP) + (u.mineStock || 0), 0);
    if (left < 1 || g.net?.isClient) inp.cancelBuild();
    return true;
  }

  // ---------------- Eingabe: Ziehen (Minenreihe, Ausrichtung), Rechtsklick auf beschädigtes Fahrzeug ----------------
  install() {
    const inp = this.input, g = this.g, self = this;
    if (!inp || this.installed) return;
    this.installed = true;
    const baseDown = inp.onDown.bind(inp), baseMove = inp.onMove.bind(inp), baseUp = inp.onUp.bind(inp);
    inp.onDown = function (e) {
      baseDown(e);
      if (!g.active || g.paused) return;
      const pb = inp.pendingBuild;
      if (pb?.b6 && LAY[pb.mode] && (e.button === 0 || e.pointerType === 'touch')) {
        self.lay = { id: e.pointerId, sx: e.clientX, sy: e.clientY, start: inp.ground(e.clientX, e.clientY), cur: null };
      } else if (pb?.b6 && pb.mode === 'face' && (e.button === 0 || e.pointerType === 'touch')) { // V7-R: Blickrichtung ziehen
        self.faceDrag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, start: inp.ground(e.clientX, e.clientY), cur: null };
      } else if (e.pointerType === 'mouse' && e.button === 2 && !pb && !inp.pendingAbility) {
        const own = inp.ownSelected().filter((u) => canDo(g, 'face', u) || (!u.type.structure && u.speed > 0)); // V7-R: auch Einzel-/Geschützauswahl
        const hit = own.length ? g.pickUnit(e.clientX, e.clientY) : null;
        if (own.length && !(hit && hit.side !== g.localSide && !hit.abandoned) && !(hit && hit.type.key === 'house')) self.orient = { id: e.pointerId, sx: e.clientX, sy: e.clientY, t: e.timeStamp || performance.now(), on: false, start: inp.ground(e.clientX, e.clientY), cur: null, ctrl: e.ctrlKey, shift: e.shiftKey, thr: 200 };
      } else if (e.pointerType === 'touch' && !pb && !inp.pendingAbility && inp.pointers.size === 1) { // V7-R Touch: Ziel halten (≈0,28 s), dann ziehen = Bewegen mit Ausrichtung
        const own = inp.ownSelected().filter((u) => canDo(g, 'face', u) || (!u.type.structure && u.speed > 0));
        const hit = own.length ? g.pickUnit(e.clientX, e.clientY, 34) : null;
        if (own.length && !hit && !inp.boxMode) self.orient = { id: e.pointerId, sx: e.clientX, sy: e.clientY, t: e.timeStamp || performance.now(), on: false, start: inp.ground(e.clientX, e.clientY), cur: null, touch: true, thr: 280, queue: inp.queueMode, ctrl: inp.amoveMode };
      }
    };
    inp.onMove = function (e) {
      const L = self.lay, O = self.orient, F = self.faceDrag;
      if (O && inp.pointers.size > 1) self.orient = null; // V7-R: zweiter Finger = Kamerageste
      if (F && !F.pad && e.pointerId === F.id) { // V7-R: Blickrichtung ziehen (Maus links / Finger)
        if (Math.hypot(e.clientX - F.sx, e.clientY - F.sy) > 12) F.cur = inp.ground(e.clientX, e.clientY);
        if (e.pointerType === 'touch') { self._touchPointer(e); return; }
      }
      if (L && e.pointerId === L.id) {
        if (Math.hypot(e.clientX - L.sx, e.clientY - L.sy) > 12) L.cur = inp.ground(e.clientX, e.clientY);
        if (e.pointerType === 'touch') { self._touchPointer(e); return; } // Finger zieht die Reihe statt die Kamera zu schieben
      }
      if (self.orient && e.pointerId === O.id) {
        const far = Math.hypot(e.clientX - O.sx, e.clientY - O.sy) > 8;
        if (!O.on && far) { if ((e.timeStamp || performance.now()) - O.t >= (window.__faceHold || O.thr || 200)) O.on = true; else self.orient = null; } // V7-R: Ereigniszeit (bei niedriger Bildrate zählt die Eingabezeit)
        if (O.on) { O.cur = inp.ground(e.clientX, e.clientY); self._touchPointer(e); return; } // keine Kamerafahrt
      }
      baseMove(e);
    };
    inp.onUp = function (e, cancel) {
      const L = self.lay, O = self.orient, F = self.faceDrag;
      baseUp(e, cancel);
      if (F && !F.pad && e.pointerId === F.id) { // V7-R
        self.faceDrag = null;
        if (!cancel && F.start && Math.hypot(e.clientX - F.sx, e.clientY - F.sy) > 12) {
          const end = inp.ground(e.clientX, e.clientY);
          if (end && Math.hypot(end.x - F.start.x, end.z - F.start.z) > 0.5) self.issueFace(Math.atan2(end.x - F.start.x, end.z - F.start.z), end.x, end.z);
        }
      }
      if (L && e.pointerId === L.id) {
        self.lay = null;
        const pb = inp.pendingBuild;
        if (!cancel && pb?.b6 && LAY[pb.mode] && L.start && Math.hypot(e.clientX - L.sx, e.clientY - L.sy) > 12) {
          const end = inp.ground(e.clientX, e.clientY);
          if (end) self.issueLay(LAY[pb.mode], L.start.x, L.start.z, end.x, end.z);
        }
      }
      if (O && e.pointerId === O.id) {
        self.orient = null;
        if (!cancel && O.on && O.start) {
          const end = inp.ground(e.clientX, e.clientY);
          const own = inp.ownSelected().filter((u) => canDo(g, 'face', u) || (!u.type.structure && u.speed > 0));
          if (end && own.length && Math.hypot(end.x - O.start.x, end.z - O.start.z) > 1.5) {
            const dir = Math.round(Math.atan2(end.x - O.start.x, end.z - O.start.z) * 1000) / 1000;
            self.issueOrient(O.start, dir, { ctrl: O.ctrl, shift: O.shift });
          } else if (end && !O.touch) inp.rightClick(O.sx, O.sy, O.ctrl);
        }
      }
    };
    // Rechtsklick/Antippen auf beschädigtes eigenes Fahrzeug mit gewähltem Bergepanzer = Reparaturbefehl
    const baseOrderAt = inp.orderAt.bind(inp);
    inp.orderAt = function (own, x, y, u, attackMove = false) {
      const rps = own.filter((o) => o.type.repair);
      if (u && u.alive && rps.length && !attackMove && u.type.vehicle && !u.type.structure && !rps.includes(u) && (u.side === g.localSide || u.abandoned) && (u.hp < u.maxHp || g.tac?.damaged(u))) {
        g.issueCommand({ t: 'repair', ids: rps.map((o) => o.id), target: u.id, queue: inp.keys.has('Shift') || inp.queueMode || undefined });
        const rest = own.filter((o) => !rps.includes(o));
        if (rest.length) baseOrderAt(rest, x, y, u, attackMove);
        return;
      }
      return baseOrderAt(own, x, y, u, attackMove);
    };
    // Touch: Antippen eines beschädigten eigenen Fahrzeugs, wenn nur Bergepanzer gewählt sind = Reparatur (statt Auswahlwechsel)
    const baseTap = inp.tap.bind(inp);
    inp.tap = function (x, y) {
      if (!inp.pendingAbility && !inp.pendingBuild) {
        const own = inp.ownSelected(), rps = own.filter((o) => o.type.repair);
        if (rps.length && rps.length === own.length) {
          const u = g.pickUnit(x, y, 34);
          if (u && u.alive && !rps.includes(u) && u.type.vehicle && !u.type.structure && (u.side === g.localSide || u.abandoned) && (u.hp < u.maxHp || g.tac?.damaged(u))) {
            g.issueCommand({ t: 'repair', ids: rps.map((o) => o.id), target: u.id });
            return;
          }
        }
      }
      return baseTap(x, y);
    };
  }
  // Zeigerzustand pflegen, ohne die Basis-Logik (Kamera schieben) auszuführen
  _touchPointer(e) {
    const inp = this.input;
    inp.mouse.x = e.clientX; inp.mouse.y = e.clientY; inp.mouse.inside = true;
    const p = inp.pointers.get(e.pointerId);
    if (p) { p.x = e.clientX; p.y = e.clientY; if (Math.hypot(p.x - p.sx, p.y - p.sy) > 8) { p.moved = true; clearTimeout(inp.longPress); } }
  }

  // ---------------- Overlay ----------------
  drawOverlay(ctx, W, H, cam, v) {
    const g = this.g, ls = g.localSide, T = g.terrain;
    if (!T) return;
    const proj = (x, y, z) => { v.set(x, y, z).project(cam); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return null; return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H]; };
    const near = g.camera?.dist ? g.camera.dist < 260 : true;
    ctx.save();
    ctx.font = '700 10px system-ui'; ctx.textAlign = 'center';
    let nMine = 0;
    for (const u of g.units) {
      if (!u.alive) continue;
      // eigene Minen: kleines Symbol (rot = Panzermine, gelb = Schützenmine/Minenfeld)
      if (u.type.build?.mines && u.type.build.hidden && u.side === ls && near && nMine < 160) {
        const s = proj(u.pos.x, u.pos.y + 0.8, u.pos.z);
        if (s) { nMine++; ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(s[0], s[1], 6.5, 0, 6.29); ctx.fill(); drawIcon(ctx, 'mine', s[0], s[1], 10, u.type.build.mineKind === 'at' ? '#ff6a50' : '#ffd24a'); }
        continue;
      }
      if (u.side !== ls) continue;
      // Reparatur: Fortschritt über dem Fahrzeug (Host: Lebenspunkte + Kette/Modul)
      if (u.type.vehicle && u.lastRepaired !== undefined && g.time - u.lastRepaired < 0.7) {
        const s = proj(u.pos.x, u.pos.y + (u.model.height || 2) + 2.4, u.pos.z);
        if (s) {
          const dmg = g.tac?.damaged(u), fix = dmg ? Math.min(1, (u.fixT || 0) / 6) : 1, hp = u.hp / u.maxHp;
          const label = u.immobilized ? 'Kette' : dmg ? 'Modul' : 'Reparatur';
          ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(s[0] - 46, s[1] - 15, 92, 26);
          drawIcon(ctx, 'repair', s[0] - 36, s[1] - 2, 14, '#5dff8a');
          ctx.font = '700 10px system-ui'; ctx.textAlign = 'left'; ctx.fillStyle = '#e8f5e8';
          ctx.fillText(`${label} ${Math.round((dmg ? fix : hp) * 100)} %`, s[0] - 26, s[1] - 4);
          ctx.fillStyle = '#2a3a2a'; ctx.fillRect(s[0] - 26, s[1] + 1, 66, 4); ctx.fillStyle = '#5dff8a'; ctx.fillRect(s[0] - 26, s[1] + 1, 66 * hp, 4);
          if (dmg) { ctx.fillStyle = '#3a3420'; ctx.fillRect(s[0] - 26, s[1] + 6, 66, 3); ctx.fillStyle = '#ffd24a'; ctx.fillRect(s[0] - 26, s[1] + 6, 66 * fix, 3); }
          ctx.textAlign = 'center';
        }
      }
      // Minen legen: Fortschritt am aktuellen Punkt
      if (u.job?.type === 'lay' && u.job.pts?.length && u.job.t > 0) {
        const q = u.job.pts[0], s = proj(q[0], T.surface(q[0], q[1]) + 1.6, q[1]);
        if (s) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(s[0] - 16, s[1], 32, 5); ctx.fillStyle = u.job.kind === 'at' ? '#ff6a50' : '#ffd24a'; ctx.fillRect(s[0] - 15, s[1] + 1, 30 * Math.min(1, u.job.t / (u.job.kind === 'at' ? 3.2 : 2.4)), 3); }
      }
    }
    // Vorschau: Minenreihe ziehen
    const L = this.lay, pb = this.input?.pendingBuild;
    if (L?.start && L.cur && pb?.b6 && LAY[pb.mode]) {
      const kind = LAY[pb.mode], pts = g.logi.layPoints(kind, L.start.x, L.start.z, L.cur.x, L.cur.z, 24);
      const own = this.ownSel().filter((u) => u.type.engineer);
      const stock = own.reduce((s, u) => s + g.logi.minesOf(u, kind), 0);
      const a = proj(L.start.x, T.surface(L.start.x, L.start.z) + 0.3, L.start.z), b = proj(L.cur.x, T.surface(L.cur.x, L.cur.z) + 0.3, L.cur.z);
      if (a && b) { ctx.strokeStyle = 'rgba(255,210,74,0.8)'; ctx.setLineDash([6, 5]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]); }
      pts.forEach((q, i) => { const s = proj(q[0], T.surface(q[0], q[1]) + 0.3, q[1]); if (s) { ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.beginPath(); ctx.arc(s[0], s[1], 8, 0, 6.29); ctx.fill(); drawIcon(ctx, 'mine', s[0], s[1], 13, i < stock ? (kind === 'at' ? '#ff6a50' : '#ffd24a') : '#777'); } });
      if (b) { ctx.fillStyle = '#fff'; ctx.fillText(`${Math.min(pts.length, stock)} Minen`, b[0], b[1] - 12); }
    }
    // Vorschau: Ausrichtung per Rechtsklick-Ziehen (Pfeil + Formationsplätze)
    const O = this.orient;
    if (O?.on && O.start && O.cur) {
      const own = this.ownSel().filter((u) => !u.type.structure && u.speed > 0);
      const dir = Math.atan2(O.cur.x - O.start.x, O.cur.z - O.start.z);
      const a = proj(O.start.x, T.surface(O.start.x, O.start.z) + 0.4, O.start.z), b = proj(O.cur.x, T.surface(O.cur.x, O.cur.z) + 0.4, O.cur.z);
      if (a && b) {
        ctx.strokeStyle = '#c8ff5d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(b[0] - 12 * Math.cos(ang - 0.45), b[1] - 12 * Math.sin(ang - 0.45)); ctx.lineTo(b[0] - 12 * Math.cos(ang + 0.45), b[1] - 12 * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fillStyle = '#c8ff5d'; ctx.fill();
      }
      for (const [, x, z] of g.orders.slots(own, O.start.x, O.start.z, fmOf(g, own), null, dir)) {
        const s = proj(x, T.surface(x, z) + 0.3, z);
        if (s) { ctx.strokeStyle = 'rgba(200,255,93,0.85)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(s[0], s[1], 4, 0, 6.29); ctx.stroke(); }
      }
    }
    this._drawFacing(ctx, proj, T, g); // V7-R
    ctx.restore();
  }
  // V7-R: Pfeil-Vorschau beim Ziehen, Blickrichtungs-Pfeile/Feuersektor der gewählten Einheiten, Halte-Ring (Touch/Maus)
  _drawFacing(ctx, proj, T, g) {
    const inp = this.input, now = performance.now();
    const arrow = (a, b, col, w) => {
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), h = 6 + w * 2.2;
      ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(b[0] - h * Math.cos(ang - 0.45), b[1] - h * Math.sin(ang - 0.45)); ctx.lineTo(b[0] - h * Math.cos(ang + 0.45), b[1] - h * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill();
    };
    const gp = (x, z, dy = 0.5) => proj(x, T.surface(x, z) + dy, z);
    // Halte-Ring: ab hier ziehen = Ausrichtung
    const O = this.orient;
    if (O && !O.on && O.start && performance.now() - O.t >= (O.thr || 200) && Math.hypot(inp.mouse.x - O.sx, inp.mouse.y - O.sy) < 9) {
      const s = gp(O.start.x, O.start.z); if (s) { ctx.strokeStyle = 'rgba(200,255,93,0.9)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(s[0], s[1], 14, 0, 6.29); ctx.stroke(); ctx.fillStyle = '#e8f5c8'; ctx.font = '700 11px system-ui'; ctx.textAlign = 'center'; ctx.fillText('ziehen = Blickrichtung', s[0], s[1] - 20); }
    }
    const own = this.ownSel();
    const mode = inp.pendingBuild?.b6 && inp.pendingBuild.mode === 'face';
    // Pfeile der gewählten Einheiten: gesetzte Blickrichtung (grünblau); im Modus „Blickrichtung“ auch die aktuelle Richtung (grau)
    let n = 0;
    for (const u of own) {
      if (n++ > 40 || !u.alive) break;
      const fac = u.facing !== null && u.facing !== undefined;
      if (!fac && !mode) continue;
      const d = fac ? u.facing : u.heading, len = u.radius + 5.5;
      const a = gp(u.pos.x, u.pos.z, 0.6), b = gp(u.pos.x + Math.sin(d) * len, u.pos.z + Math.cos(d) * len, 0.6);
      if (!a || !b) continue;
      arrow(a, b, fac ? 'rgba(130,200,255,0.95)' : 'rgba(210,210,210,0.6)', fac ? 2.2 : 1.5);
      if (fac && u.weapons?.length && own.length <= 6) { // Feuersektor (Bogen ±30°)
        const R = Math.min(u.weapons[0].def.range || 30, 26);
        ctx.strokeStyle = 'rgba(130,200,255,0.5)'; ctx.lineWidth = 1.5; ctx.beginPath();
        let first = true;
        for (let k = -6; k <= 6; k++) { const aa = d + (k / 6) * 0.52, s = gp(u.pos.x + Math.sin(aa) * R, u.pos.z + Math.cos(aa) * R, 0.4); if (!s) continue; if (first) { ctx.moveTo(s[0], s[1]); first = false; } else ctx.lineTo(s[0], s[1]); }
        ctx.stroke();
      }
    }
    // Vorschau beim Ziehen (Modus Blickrichtung bzw. Gamepad-Stick bzw. Rechtsklick/Finger halten + ziehen)
    const F = this.faceDrag, src = F?.start && F.cur ? F : O?.on && O.start && O.cur ? O : null;
    if (src) {
      const dir = Math.atan2(src.cur.x - src.start.x, src.cur.z - src.start.z);
      const a = gp(src.start.x, src.start.z), b = gp(src.cur.x, src.cur.z);
      if (a && b) arrow(a, b, '#9ee0ff', 3.5);
      if (src === F) for (const u of able(g, 'face', own).slice(0, 40)) { // kleine Richtungsstriche an den Einheiten
        const a2 = gp(u.pos.x, u.pos.z, 0.6), b2 = gp(u.pos.x + Math.sin(dir) * (u.radius + 4), u.pos.z + Math.cos(dir) * (u.radius + 4), 0.6);
        if (a2 && b2) arrow(a2, b2, 'rgba(158,224,255,0.9)', 2);
      }
    }
    // kurzes Aufleuchten nach dem Befehl
    const FF = this.faceFlash;
    if (FF && now - FF.t < 900) {
      const k = 1 - (now - FF.t) / 900;
      for (const id of FF.ids.slice(0, 30)) {
        const u = g.unitById(id); if (!u?.alive) continue;
        const a = gp(u.pos.x, u.pos.z, 0.7), b = gp(u.pos.x + Math.sin(FF.dir) * (u.radius + 8), u.pos.z + Math.cos(FF.dir) * (u.radius + 8), 0.7);
        if (a && b) arrow(a, b, `rgba(158,224,255,${(0.9 * k).toFixed(2)})`, 2.5);
      }
    }
  }
}

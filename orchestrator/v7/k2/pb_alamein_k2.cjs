// R2-L3 Playbook El Alamein (ww2-allies:1) – briefing-treu, nur Spielerbefehle:
// Aufklärungsflug über die Gürtel; Panzer und Schützen rücken gemeinsam in Etappen vor (Panzer vorn, Schützen dahinter, Angriffsbewegung),
// Artillerie auf erkannte Pak/Ansammlungen; Sapper stellen sich direkt vor die sichtbaren Minen (drei Paare, z = -14/2/18) und räumen
// eine breite Gasse; die Panzer rollen erst durch die geräumte Gasse, Gürtel für Gürtel, bis zur Durchbruchslinie im Westen.
// V7-P1-Anpassung: Seit V7-P1 sperren unentdeckte Minenfelder die Wegsuche nicht mehr (vorher Informationsleck: die Panzer
// fuhren von selbst um die noch unsichtbaren Gürtel herum). Der Spieler kennt die Lage der Gürtel aus Briefing und Karte
// (Marker, Stoppelstreifen) – „Danach rollen die Panzer durch die Gasse – nicht davor“. Deshalb hier wie ein Spieler:
// Panzer greifen keine Ziele jenseits eines noch nicht geräumten Gürtels an und queren einen Gürtel nur durch die Gasse.
// K2-Anpassung (K1: größere Sperre um bekannte Schützenminen): Die Schützen bekamen Sammelpunkte mitten in den gemeldeten
// Schützenminen zwischen den Gürteln; die Wegsuche schob sie an den Rand der Sperrkreise, wo sie sich vor der Dünen-Pak ballten.
// Jetzt wie ein Spieler, der die Minen auf der Karte sieht: Sammelpunkte nur außerhalb bekannter Minenfelder, und – wie im
// Briefing verlangt („Haltet die Pak mit Rauch und Artillerie nieder“) – erkannte Pak/Flak vor der Truppe zuerst mit Artillerie,
// sonst Nebel zwischen Pak und Schützen.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0 && !u.carrier);
    if (!mine.length) return;
    const B = [62, -52];
    const STEPS = [92, 30, -12, -26, -80, -125, -178];
    S.st = S.st || 0; S.dbg = [0, 0];
    const mines = g.units.filter((u) => u.alive && u.type.structure && u.type.build?.mines > 0 && u.side !== side);
    const laneMines = (bx) => mines.filter((m) => Math.abs(m.pos.x - bx) < 6 && m.pos.z >= -20 && m.pos.z <= 24);
    const apm = g.units.filter((u) => u.alive && u.type.key === 'ww2_mines_ap' && u.seenBy[side] && Math.abs(u.pos.z) < 40).sort((a, b) => b.pos.x - a.pos.x);
    const clear1 = laneMines(B[0]).length === 0, clear2 = laneMines(B[1]).length === 0;
    const eng = mine.filter((u) => u.type.engineer);
    const tanks = mine.filter((u) => u.tags.has('tank'));
    const inf = mine.filter((u) => u.type.infantry && !u.type.engineer);
    const carr = mine.filter((u) => !u.type.infantry && !u.tags.has('tank') && u.weapons.length);
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && (!e.type.structure || e.weapons.length) && !e.type.air && e.visibleTo(side));
    const pl = g.playerById(me);
    const avgx = (a) => (a.length ? a.reduce((s, u) => s + u.pos.x, 0) / a.length : 150);
    const fx = avgx(inf.length ? inf : tanks);
    // Etappenwechsel: Gruppe angekommen, kein sichtbarer Feind in 55 m um den Etappenpunkt, Gürtel geräumt
    const sx = STEPS[S.st];
    const nsx = STEPS[Math.min(S.st + 1, STEPS.length - 1)];
    const nearFoes = vis.filter((e) => (e.pos.x - sx) ** 2 + e.pos.z ** 2 < 55 * 55).length;
    S.sT = S.sT ?? g.time; const nextFoes = vis.filter((e) => !e.type.air && (e.pos.x - nsx) ** 2 + e.pos.z ** 2 < 60 * 60).length;
    const dwell = g.time - S.sT;
    const fit = tanks.filter((u) => u.hp >= u.maxHp * 0.25);
    const arrived = Math.abs(avgx(fit.length ? fit : inf) - sx) < 22 || fx < sx + 15;
    if (S.st < STEPS.length - 1 && arrived && nearFoes <= 1 && (S.st > 2 || nextFoes <= 1 || dwell > 70) && (S.st !== 0 || clear1) && (S.st !== 3 || clear2)) { S.st++; S.sT = g.time; S.log.push(Math.round(g.time) + ' Etappe ' + S.st); }
    if (!S.rec && g.time > 5 && pl) { S.rec = 1; for (const a of pl.abilities) if (/recon/.test(a.id) && g.abilityAvailable(a)) { g.useAbility(me, a.id, 20, 10); S.log.push('recon'); } }
    const apx = apm.length ? apm[0].pos.x + 12 : -999; // vor der östlichsten bekannten Schützenmine der Gasse warten
    const X = STEPS[S.st];
    // K2: bekannte gegnerische Minenfelder meiden (Sammelpunkte verschieben, quer zur Vormarschrichtung)
    const known = mines.filter((m) => m.seenBy?.[side]);
    const free = (x, z) => !known.some((m) => (m.pos.x - x) ** 2 + (m.pos.z - z) ** 2 < 9 * 9);
    const taken = []; // in diesem Takt vergebene Sammelpunkte: mind. 6 m Abstand (kein Klumpen für das gegnerische Sperrfeuer)
    const spot = (x, z) => {
      for (let k = 0; k < 10; k++) for (let q = 0; q < Math.max(1, k * 6); q++) {
        const a = q / Math.max(1, k * 6) * Math.PI * 2, xx = x + Math.cos(a) * k * 4, zz = z + Math.sin(a) * k * 4;
        if (free(xx, zz) && !taken.some((t) => (t[0] - xx) ** 2 + (t[1] - zz) ** 2 < 36)) { taken.push([xx, zz]); return [xx, zz]; }
      }
      return [x, z];
    };
    const isGun = (e) => /pak|flak|88/.test(e.type.key);
    // Schützen (hinter den Panzern)
    for (const u of inf) {
      let near = null, nd = 55 * 55; for (const e of vis) { if (e.type.structure && Math.abs(e.pos.z) > 45) continue; const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
      const k = near ? 'e' + near.id : 's' + S.st;
      if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
      if (near) cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true });
      else { const [px, pz] = spot(X + 14, ((u.id % 7) - 3) * 4); cmd({ t: 'move', ids: [u.id], x: px, z: pz, attackMove: true }); }
    }
    // Sapper: zu den Gassenpositionen, sobald der Etappenpunkt vor dem Gürtel erreicht ist
    const belt = S.st <= 1 ? 0 : 1;
    const foesNearBelt2 = vis.filter((e) => !e.type.structure && (e.pos.x - B[1]) ** 2 + e.pos.z ** 2 < 80 * 80).length;
    const ready = belt === 0 ? fx < 130 : S.st >= 3 && g.time > 200 && foesNearBelt2 === 0 && avgx(fit.length ? fit : tanks) < B[1] + 45;
    // P1: zwischen den Gürteln folgen die Panzer den Schützen (ausgelöste Schützenminen sind danach bekannt und werden umfahren)
    const between = clear1 && !clear2 && S.st >= 1 && inf.length >= 3;
    const sapX = between ? avgx(inf) : X;
    if (!(belt === 0 ? clear1 : clear2)) {
      const rem = laneMines(B[belt]).sort((a, b) => a.pos.z - b.pos.z);
      eng.forEach((u, i) => {
        const m = rem[Math.min(rem.length - 1, Math.floor(i * rem.length / Math.max(1, eng.length)))];
        const tz = ready ? m.pos.z : (i % 3) * 6 - 6;
        const k = 'g' + belt + (ready ? 1 : 0) + (ready ? Math.round(m.pos.z) : '');
        if (false) { const m2 = apm[i % apm.length], k2 = 'ap' + m2.id; if (S['l' + u.id] !== k2 || !u.order) { S['l' + u.id] = k2; cmd({ t: 'clearmines', ids: [u.id], x: m2.pos.x, z: m2.pos.z }); } return; }
        if (S['l' + u.id] === k && u.order) return; S['l' + u.id] = k;
        if (ready) cmd({ t: 'move', ids: [u.id], x: B[belt] + 3, z: tz });
        else if (belt === 1 && apm.length) { const m = apm[i % apm.length]; const k2 = 'ap' + m.id; if (S['l' + u.id] !== k2 || !u.order) { S['l' + u.id] = k2; cmd({ t: 'clearmines', ids: [u.id], x: m.pos.x, z: m.pos.z }); } }
        else cmd({ t: 'move', ids: [u.id], x: belt === 0 ? 130 : 110, z: tz });
      });
    } else for (const u of eng) { const k = 'f' + S.st; if (S['l' + u.id] !== k) { S['l' + u.id] = k; cmd({ t: 'move', ids: [u.id], x: X + 25, z: 4, attackMove: true }); } }
    // Panzer: Etappenpunkt, Angriffsbewegung, Lücke zwischen den Gürteln erst nach Räumung
    for (const [i, u] of tanks.entries()) {
      if (u.hp < u.maxHp * 0.25 && S.st < 5) { if (S['l' + u.id] !== 'back') { S['l' + u.id] = 'back'; cmd({ t: 'move', ids: [u.id], x: 140, z: 0 }); } continue; }
      // P1: Gürtel zwischen Panzer und Ziel? Ungeräumt → Ziel tabu; geräumt → erst durch die Gasse (Ausgang 14 m westlich)
      const cross = (x) => { for (const [b, bx] of B.entries()) if (u.pos.x > bx - 3 && x < bx - 3) return { b, bx, ok: b === 0 ? clear1 : clear2 }; return null; };
      let near = null, nd = 80 * 80; for (const e of vis) { if (e.type.structure && Math.abs(e.pos.z) > 45) continue; const c = cross(e.pos.x); if (c && !c.ok) continue; if (between && e.pos.x < sapX - 12) continue; const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
      const z = (i % 3) * 8 - 6;
      const Xt = between ? Math.max(X, Math.round((sapX + 8) / 4) * 4) : X; // P1: nicht weiter als die Schützen
      const tx = near ? near.pos.x : Xt, c = cross(tx), lane = c && c.ok && Math.abs(u.pos.x - c.bx) < 40 ? c : null;
      const k = 't' + S.st + 'x' + Xt + (near ? 'e' + near.id : '') + (lane ? 'L' + lane.b : '');
      if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
      if (lane) cmd({ t: 'move', ids: [u.id], x: lane.bx - 14, z, attackMove: true });
      else if (near) cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true });
      else cmd({ t: 'move', ids: [u.id], x: Xt, z, attackMove: true });
    }
    for (const u of carr) { if (S['l' + u.id] !== 'c' + S.st) { S['l' + u.id] = 'c' + S.st; cmd({ t: 'move', ids: [u.id], x: X + 25, z: 24, attackMove: true }); } }
    // Artillerie auf erkannte Pak/Ansammlungen (nicht nahe eigener Truppen)
    if (pl && (!S.ab || g.time - S.ab > 25)) {
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /recon|smoke/.test(a.id)) continue;
        let best = null, bs = S.st >= 4 ? 2.4 : (pl.abilities.find((q) => /artillery/.test(q.id))?.charges > 2 ? 3.4 : 99);
        for (const e of vis) { let s = e.type.structure ? 3 : e.type.vehicle || e.weapons.some((w) => w.def.at) ? 2 : 1; if (S.st >= 2 && isGun(e) && inf.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 70 * 70)) s += 2; for (const f of vis) if (f !== e && (f.pos.x - e.pos.x) ** 2 + (f.pos.z - e.pos.z) ** 2 < 225) s++; if (s <= bs || mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 30 * 30)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.ab = g.time; S.log.push(Math.round(g.time) + ' ' + a.id); break; }
      }
    }
    // K2: Nebel zwischen eine erkannte Pak/Flak und die eigenen Schützen, wenn sie in ihrer Reichweite stehen
    if (pl && S.st >= 2 && inf.length && (!S.sm || g.time - S.sm > 40)) {
      const sm = pl.abilities.find((a) => a.id === 'smoke' && g.abilityAvailable(a));
      const ix = avgx(inf), iz = inf.reduce((a, u) => a + u.pos.z, 0) / inf.length;
      const gun = vis.filter((e) => isGun(e) && (e.pos.x - ix) ** 2 + (e.pos.z - iz) ** 2 < 60 * 60).sort((a, b) => ((a.pos.x - ix) ** 2 + (a.pos.z - iz) ** 2) - ((b.pos.x - ix) ** 2 + (b.pos.z - iz) ** 2))[0];
      if (sm && gun && g.useAbility(me, 'smoke', (gun.pos.x + ix) / 2 - 4, (gun.pos.z + iz) / 2)) { S.sm = g.time; S.log.push(Math.round(g.time) + ' Nebel vor ' + gun.type.key); }
    }
    if (S.dbg && g.time > S.dbg[0] && g.time < S.dbg[1]) S.log.push(Math.round(g.time) + ' inf ' + inf.slice(0, 5).map((u) => Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ':' + Math.round(u.hp) + (u.order ? 'o' : '')).join(' ') + ' | eng ' + eng.slice(0,2).map((u) => Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ':' + Math.round(u.hp)).join(' ') + ' | tk ' + tanks.map((u) => Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ':' + Math.round(u.hp)).join(' ') + ' | vis ' + vis.map((e) => e.type.key.replace('ww2_', '') + '@' + Math.round(e.pos.x) + ',' + Math.round(e.pos.z)).join(' '));
    if (g.time % 45 < 3) S.log.push(Math.round(g.time) + ' st' + S.st + ' inf' + inf.length + ' eng' + eng.length + ' tk' + tanks.length + ' fx' + Math.round(fx) + ' mines' + laneMines(B[0]).length + '/' + laneMines(B[1]).length + ' vis' + vis.length + ' ' + g.objectives.map((o) => o.id + ':' + o.state + ':' + (o.text || '').slice(-12)).join(' '));
  },
  post(g, m, S) { S.kb = {}; S.wk = {}; const AD = g.applyDamage.bind(g); g.applyDamage = function (u, dmg, w, src, o) { const wasA = u.alive; const r = AD(u, dmg, w, src, o); if (wasA && !u.alive && u.side === g.localSide && !(src && src.type)) { const k = (w && (w.id || w.key || w.name)) || '?'; S.wk[k] = (S.wk[k] || 0) + 1; } return r; }; g.on('kill', (u, k) => { if (u.side !== g.localSide || u.type.structure || u.tags?.has('pris')) return; const key = (k ? (k.type?.key || '?') : 'none').replace('ww2_', ''); S.kb[key] = (S.kb[key] || 0) + 1; if (S.log.length < 300) S.log.push('K ' + Math.round(g.time) + ' ' + u.type.key.replace(/ww2_(uk|us)_/, '') + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ' <- ' + key + (k ? '@' + Math.round(k.pos.x) + ',' + Math.round(k.pos.z) : '')); }); },
  fin(g, S) { S.log.push('WK ' + JSON.stringify(S.wk)); S.log.push('KILLERS ' + JSON.stringify(S.kb) + ' APmines left ' + g.units.filter((u) => u.alive && u.type.key === 'ww2_mines_ap').length + ' known ' + g.units.filter((u) => u.alive && u.type.key === 'ww2_mines_ap' && u.seenBy.UA).length); return { tanks: g.units.filter((u) => u.alive && u.owner === g.localPlayerId && u.tags.has('tank')).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

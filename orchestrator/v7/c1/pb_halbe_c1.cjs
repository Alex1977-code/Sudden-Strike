// C1 Playbook „Halbe – Ausbruch“ (ww2-axis:5) – nur Spielerbefehle über game.command / useAbility.
// Briefing-treu: Infanterie vorn in breiter, lockerer Linie (Raketenwerfer/Granatwerfer auf Ballungen), Panzer dicht hinter der Linie,
// Pioniere auf der Waldstraße hinter der Spitze (Briefing: „Die Waldwege sind vermint“) – sie decken Minen auf und räumen sie;
// die Lkw bleiben in der Mitte der Kolonne: sie rücken in Sprüngen hinter der Linie nach, weit auseinander, und fahren erst zum
// Westrand, wenn die Linie dort steht. Rauch auf Stellungen vor der Linie.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0);
    if (!mine.length) return;
    const t = g.time, d2 = (a, b, x, z) => (a - x) ** 2 + (b - z) ** 2;
    const EX = [-236, 4];
    const P = S.P = Object.assign({ line: [20, -30, -60, -90, -118, -146, -176, -206, -232], lineW: 60, sp: 4.5, trkGap: 35, trkSpace: 10, trkStart: 3, vehGap: 60, clearR: 46, stall: 30, armOff: 6, armSpread: 18, morOff: 30, minInf: 6, joinBelow: 8 }, S.P || {});
    if (S.t0 === undefined) {
      S.t0 = t; S.li = 0; S.lt = t; S.kp = []; S.orig = {}; for (const u of mine) S.orig[u.id] = 1;
      g.on('kill', (u, k) => { if (u.side === side) S.kp.push(Math.round(g.time) + ':' + (u.tags.has('truck') ? 'LKW' : String(u.type.key || u.type.name).replace('ww2_', '').slice(0, 9)) + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + '<' + (k ? (k.type ? String(k.type.key || k.type.name).replace('ww2_', '') : (k.name || k.weapon || typeof k)) : '?')); });
    }
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.air && e.visibleTo(side) && !(e.type.structure && !e.weapons?.length));
    const key = (u) => String(u.type.key || '');
    const trucks = mine.filter((u) => u.tags.has('truck'));
    S.tk = S.tk || {}; for (const u of trucks) S.tk[u.id] = u;
    for (const id in S.tk) { const u = S.tk[id]; if (!trucks.includes(u)) { const ne = g.units.filter((e) => e.alive && e.side === 'RU' && !e.type.structure && d2(e.pos.x, e.pos.z, u.pos.x, u.pos.z) < 45 * 45).map((e) => String(e.type.key).replace('ww2_', '') + '@' + Math.round(Math.hypot(e.pos.x - u.pos.x, e.pos.z - u.pos.z))); S.log.push(Math.round(t) + ' LKW weg ' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ' alive ' + u.alive + ' side ' + u.side + ' hp ' + Math.round(u.hp) + ' fuel ' + Math.round(u.fuel) + ' imm ' + !!u.immobilized + ' | ' + ne.slice(0, 8).join(' ')); delete S.tk[id]; } }
    const eng = mine.filter((u) => u.type.engineer);
    const mor = mine.filter((u) => /mortar/.test(key(u)));
    const med = mine.filter((u) => /medic/.test(key(u)) || u.type.medic);
    const arm = mine.filter((u) => u.type.vehicle && !u.tags.has('truck'));
    // Versprengte (später eingetroffen) gehen mit den Lkw in der Kolonne, nicht in die Linie
    const inf0 = mine.filter((u) => u.type.infantry && S.orig[u.id] && !u.type.engineer && !u.type.officer && !u.type.medic && !/mortar|medic/.test(String(u.type.key))).length;
    if (!S.join && P.joinBelow && inf0 < P.joinBelow) { S.join = t; S.log.push(Math.round(t) + ' Versprengte in die Linie (inf ' + inf0 + ')'); }
    const col = mine.filter((u) => u.type.infantry && !S.orig[u.id] && !S.join);
    const off = mine.filter((u) => u.type.officer);
    const inf = mine.filter((u) => u.type.infantry && !eng.includes(u) && !mor.includes(u) && !med.includes(u) && !col.includes(u) && !off.includes(u));
    // Linie: x der aktuellen Stufe; nächste Stufe, wenn die Infanterie (60 %) heran ist und vor ihr kein Gegner sichtbar ist
    const LX = P.line[Math.min(S.li, P.line.length - 1)];
    const xs = inf.map((u) => u.pos.x).sort((a, b) => b - a), q = xs.length ? xs[Math.floor(xs.length * 0.6)] : LX;
    const threat = vis.filter((e) => e.pos.x < LX + 25 && e.pos.x > LX - P.clearR && Math.abs(e.pos.z - 4) < 70);
    if (S.li < P.line.length - 1 && q < LX + 10 && inf.length >= P.minInf && (!threat.length || (t - S.lt > P.stall && !threat.some((e) => e.type.vehicle || e.type.gun))) && t - S.lt > 6) { S.li++; S.lt = t; S.log.push(Math.round(t) + ' Linie -> ' + P.line[S.li] + ' (inf ' + inf.length + ', arm ' + arm.length + ', lkw ' + trucks.length + ')'); }
    const go = (u, k, x, z, am = true) => { if (S['l' + u.id] === k && u.order) return; S['l' + u.id] = k; cmd({ t: 'move', ids: [u.id], x, z, attackMove: am }); };
    const att = (u, e) => { if (S['l' + u.id] === 'a' + e.id && u.order) return; S['l' + u.id] = 'a' + e.id; cmd({ t: 'attack', ids: [u.id], target: e.id }); };
    const nearest = (u, list, r) => { let b = null, bd = r * r; for (const e of list) { const d = d2(e.pos.x, e.pos.z, u.pos.x, u.pos.z); if (d < bd) { bd = d; b = e; } } return b; };
    const veh = vis.filter((e) => e.type.vehicle || e.type.gun || /zis3|su76|t34/.test(key(e)));
    // Infanterie: breite Linie, Abstand ~6 m in zwei Reihen; Panzerfaust-Schützen auf sichtbare Fahrzeuge in 40 m
    const n = inf.length, W = Math.max(30, Math.min(P.lineW * 2, n * P.sp));
    inf.sort((a, b) => a.id - b.id).forEach((u, i) => {
      const at = /panzer/.test(key(u));
      if (at) { const v = nearest(u, veh, 42); if (v) return att(u, v); }
      const z = 4 - W / 2 + (n > 1 ? W * i / (n - 1) : W / 2), x = LX + (i % 2) * 7;
      go(u, 'L' + S.li + ':' + i + ':' + Math.round(W), x, z);
    });
    // Panzer: 30 m hinter der Linie auf/neben der Straße, Feuer auf sichtbare Fahrzeuge/Geschütze
    arm.sort((a, b) => a.id - b.id).forEach((u, i) => {
      const v = nearest(u, veh, 70) || nearest(u, vis.filter((e) => e.type.structure || /sniper|dp28|maxim/.test(key(e))), 60) || nearest(u, vis, 45); if (v) return att(u, v);
      go(u, 'A' + S.li + ':' + i, Math.max(LX + P.armOff, Math.min(u.pos.x, LX + P.armOff)), 4 + (i - 1.5) * P.armSpread);
    });
    // Granatwerfer 50 m hinter der Linie
    mor.forEach((u, i) => go(u, 'M' + S.li + i, LX + P.morOff, 4 + (i ? 12 : -12)));
    med.forEach((u, i) => go(u, 'S' + S.li + i, LX + 22, 4 + (i ? 16 : -16), false));
    // Pioniere: auf der Straße 15 m hinter der Linie; bekannte Minen/Draht in 25 m räumen
    const known = g.units.filter((m) => m.alive && m.type.structure && m.side !== side && (m.type.build?.mines || m.type.build?.blocksInfantry) && m.seenBy?.[side] && m.pos.x > LX - 20);
    eng.forEach((u, i) => {
      if (u.job && u.job.type === 'clear') return;
      const m = known.filter((m) => Math.abs(m.pos.z - 4) < 16).sort((a, b) => d2(a.pos.x, a.pos.z, u.pos.x, u.pos.z) - d2(b.pos.x, b.pos.z, u.pos.x, u.pos.z))[0];
      if (m && d2(m.pos.x, m.pos.z, u.pos.x, u.pos.z) < 30 * 30 && (!S['c' + u.id] || t - S['c' + u.id] > 5)) { S['c' + u.id] = t; if (cmd({ t: 'clearmines', ids: [u.id], x: m.pos.x, z: m.pos.z })) { S['l' + u.id] = 'clr'; S.log.push(Math.round(t) + ' Pionier räumt bei ' + Math.round(m.pos.x) + ',' + Math.round(m.pos.z)); return; } }
      go(u, 'E' + S.li + i, LX + 14 + i * 4, 3 + (i - 1) * 3, false);
    });
    // Endphase: Linie steht am Westrand -> alle zum Ausbruchspunkt
    if (S.li >= P.line.length - 1 - (P.rushEarly || 0) && !S.rush) { S.rush = t; S.log.push(Math.round(t) + ' alle zum Ausbruchspunkt'); }
    if (S.rush) {
      mine.forEach((u, i) => { if (u.tags.has('truck')) return; go(u, 'R', EX[0] - 6 + (i % 4) * 4, EX[1] - 18 + (i % 9) * 4.5, !u.type.infantry || true); });
    } else {
      const cx = Math.min(248, LX + P.trkGap + 6 * P.trkSpace + 10);
      col.concat(off).forEach((u, i) => go(u, 'C' + Math.round(cx), cx + (i % 3) * 4, 4 + ((i % 7) - 3) * 5));
    }
    // Lkw: gestaffelt hinter der Linie (trkGap), 16 m Abstand; Endspurt, wenn die Linie den Westrand erreicht hat
    const final = S.li >= P.line.length - 2 && !threat.length;
    trucks.sort((a, b) => a.id - b.id).forEach((u, i) => {
      if (final) return go(u, 'TX', EX[0] - 4 + (i % 2) * 6, EX[1] + (i - 2.5) * 7, false);
      if (S.li < P.trkStart) return;
      const vx = vis.filter((e) => (e.type.vehicle || e.type.gun) && Math.abs(e.pos.z - 4) < 60).reduce((m, e) => Math.max(m, e.pos.x + P.vehGap), -999);
      const x = Math.min(248, Math.max(LX + P.trkGap, vx) + i * P.trkSpace);
      if (x > u.pos.x - 2 && u.pos.x < 246 && vx < u.pos.x - P.vehGap * 0.7) return; // nicht zurückfahren, außer ein Fahrzeug/Geschütz ist zu nah
      go(u, 'T' + Math.round(x), x, 4 + ((i % 3) - 1) * 9, false);
    });
    // Rauch auf die dichteste sichtbare Stellung vor der Linie
    const pl = g.playerById(me);
    if (pl && threat.length >= 3 && (!S.ab || t - S.ab > 20)) {
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a)) continue;
        let best = null, bs = 2.5;
        for (const e of threat) { let s = 0; for (const f of threat) if (d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 400) s++; if (s > bs) { bs = s; best = e; } }
        if (best && g.useAbility(me, a.id, best.pos.x + 8, best.pos.z)) { S.ab = t; S.log.push(Math.round(t) + ' Rauch ' + Math.round(best.pos.x) + ',' + Math.round(best.pos.z)); break; }
      }
    }
    if (t % 60 < 3) S.log.push(Math.round(t) + ' L' + LX + ' inf' + inf.length + ' arm' + arm.length + ' lkw' + trucks.length + ' bedr' + threat.length + ' · ' + g.objectives.map((o) => o.id + ':' + o.state + (o.id === 'trucks' || o.id === 'men' ? ':' + o.text.slice(-20) : '')).join(' '));
  },
  fin(g, S) { return { kp: S.kp && S.kp.join(' '), own: g.units.filter((u) => u.alive && u.owner === g.localPlayerId).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

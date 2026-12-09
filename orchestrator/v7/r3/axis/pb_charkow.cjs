// R2-L5 Playbook „Charkow“ (ww2-axis:3) – nur Spielerbefehle:
// Erst der Platz der Freiheit (Infanterie und Panzer gemeinsam, Panzer folgen der Infanterie), dann Lopan-Brücke, dann Hauptbahnhof.
// Jeder genommene Punkt behält eine Besatzung (verteilt, gegen Artillerie); der Rest rückt nach. Artillerie/Stuka auf Ansammlungen.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0);
    if (!mine.length) return;
    const t = g.time, d2 = (a, b, x, z) => (a - x) ** 2 + (b - z) ** 2;
    const Z = { sq: [-120, 16, 30], br: [10, -6, 22], st: [64, 168, 30] };
    const order = ['sq', 'br', 'st'];
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.structure && !e.type.air && e.visibleTo(side));
    if (!S.hold) { S.hold = {}; S.kp = []; g.on('kill', (u) => { if (u.side === side) S.kp.push(Math.round(g.time) + ':' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z)); }); }
    const open = order.filter((k) => g.objState(k) !== 'done');
    const cur = open[0];
    // Besatzungen: genommener Punkt behält bis zu 3 Infanteristen (die nächsten)
    for (const k of order) {
      if (g.objState(k) !== 'done') continue;
      S.hold[k] = S.hold[k] || [];
      S.hold[k] = S.hold[k].filter((id) => mine.some((u) => u.id === id));
      const z = Z[k];
      if (S.hold[k].length < 3) {
        const cand = mine.filter((u) => u.type.infantry && !u.type.engineer && !Object.values(S.hold).some((a) => a.includes(u.id))).sort((a, b) => d2(a.pos.x, a.pos.z, z[0], z[1]) - d2(b.pos.x, b.pos.z, z[0], z[1]));
        for (const u of cand) { if (S.hold[k].length >= 3) break; if (d2(u.pos.x, u.pos.z, z[0], z[1]) < 70 * 70) S.hold[k].push(u.id); }
      }
    }
    const holder = new Map(); for (const k of order) (S.hold[k] || []).forEach((id, i) => holder.set(id, [k, i]));
    if (S.t0 === undefined) S.t0 = t;
    const go = (u, key, x, z, am = true) => { if (S['l' + u.id] === key && u.order) return; S['l' + u.id] = key; cmd({ t: 'move', ids: [u.id], x, z, attackMove: am }); };
    const inf = mine.filter((u) => u.type.infantry && !holder.has(u.id));
    const ix = inf.length ? inf.reduce((s, u) => s + u.pos.x, 0) / inf.length : 0, iz = inf.length ? inf.reduce((s, u) => s + u.pos.z, 0) / inf.length : 0;
    // Draht vor dem Platz (x≈-176): Pioniere schneiden eine Gasse bei z≈1 (abseits des Minenfelds auf dem Prospekt), alle anderen warten davor
    const wireLeft = g.units.some((m) => m.alive && m.type.structure && m.side !== side && m.type.build?.blocksInfantry && Math.hypot(m.pos.x + 176, m.pos.z - 1) < 6);
    const prep = cur === 'sq' && wireLeft && t < S.t0 + 160;
    for (const u of mine) {
      const h = holder.get(u.id);
      if (prep) {
        if (u.type.engineer) { go(u, 'wire', -177.5, 1 + (u.id % 3) * 0.8, false); continue; }
        if (u.pos.x > -200 || u.type.infantry || true) { if (u.pos.x < -205 || u.pos.x > -150) { go(u, 'wait' + (u.id % 5), -205 - (u.id % 4) * 3, -6 + (u.id % 7) * 3, false); } continue; }
      }
      if (h) { const z = Z[h[0]], a = h[1] * 1.9, r = 5 + h[1] * 3; go(u, 'h' + h[0] + h[1], z[0] + Math.cos(a) * r, z[1] + Math.sin(a) * r); continue; }
      const T = cur ? Z[cur] : (t > 520 ? [90, 166, 30] : Z.st); // alles genommen: Vorfeld des Bahnhofs aufklären (Gegenstoß ab 560 s)
      let near = null, nd = (u.type.infantry ? 32 : 50) ** 2; for (const e of vis) { const d = d2(e.pos.x, e.pos.z, u.pos.x, u.pos.z); if (d < nd) { nd = d; near = e; } }
      if (near) { go(u, 'e' + near.id, near.pos.x, near.pos.z); continue; }
      if (!u.type.infantry && cur && inf.length >= 4) { // Fahrzeuge folgen der Infanterie in 25 m Abstand
        const bx = inf.length ? ix : u.pos.x, bz = inf.length ? iz : u.pos.z;
        const dx = T[0] - bx, dz = T[1] - bz, L = Math.hypot(dx, dz) || 1, st = Math.min(L, inf.length ? 25 : 40);
        const x = bx + dx / L * st, z = bz + dz / L * st + ((u.id % 5) - 2) * 6;
        go(u, 'v' + Math.round(x / 12) + ',' + Math.round(z / 12), x, z); continue;
      }
      const dx = T[0] - u.pos.x, dz = T[1] - u.pos.z, L = Math.hypot(dx, dz) || 1, st = Math.min(L, 40);
      const x = u.pos.x + dx / L * st + ((u.id % 5) - 2) * 3, z = u.pos.z + dz / L * st + (((u.id >> 2) % 5) - 2) * 3;
      go(u, 'a' + Math.round(x / 15) + ',' + Math.round(z / 15), x, z);
    }
    const pl = g.playerById(me);
    if (pl && vis.length && (!S.ab || t - S.ab > 8)) {
      S.ab = t;
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /smoke/.test(a.id)) continue;
        let best = null, bs = 2.5;
        for (const e of vis) { let s = 0; for (const f of vis) if (d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 225) s++; if (s <= bs || mine.some((m) => d2(m.pos.x, m.pos.z, e.pos.x, e.pos.z) < 30 * 30)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.log.push(Math.round(t) + ' Fähigkeit ' + a.id); break; }
      }
    }
    if (t % 90 < 3 && t > 150) S.log.push('  pos ' + mine.map((u) => (u.type.infantry ? 'i' : 't') + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + (u.moving ? 'm' : '') + (S.hold && Object.values(S.hold).some((a) => a.includes(u.id)) ? 'H' : '')).join(' ') + ' || foe ' + g.units.filter((e) => e.alive && e.side === 'RU' && !e.type.structure && (d2(e.pos.x, e.pos.z, 64, 168) < 70 * 70 || d2(e.pos.x, e.pos.z, 10, -6) < 45 * 45)).map((e) => e.type.name.slice(0, 6) + Math.round(e.pos.x) + ',' + Math.round(e.pos.z) + (e.visibleTo(side) ? 'v' : '')).join(' '));
    if (t > 600 && t % 30 < 3) S.log.push('zones ' + [[-120, 16, 30, 34], [10, -6, 24, 28], [64, 168, 30, 34]].map(([x, z, r, er]) => 'own' + mine.filter((u) => d2(u.pos.x, u.pos.z, x, z) < r * r).length + '/foe' + g.units.filter((e) => e.alive && e.side === 'RU' && !e.type.structure && !e.type.air && d2(e.pos.x, e.pos.z, x, z) < er * er).length).join(' '));
    if (t % 60 < 3) S.log.push(Math.round(t) + ' eigene ' + mine.length + ' · ' + g.objectives.map((o) => o.id + ':' + o.state).join(' '));
  },
  fin(g, S) { return { own: g.units.filter((u) => u.alive && u.owner === g.localPlayerId).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

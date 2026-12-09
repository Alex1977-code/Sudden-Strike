// R2-L3 Playbook Pegasus Bridge (ww2-allies:2) – briefing-treu: zwei Trupps (Segler 1+2 -> Kanalbrücke, Segler 3 -> Orne-Brücke),
// erst die Posten ausschalten (Angriffsbewegung auf die Brücke), Sapper erst auf die Brücke, wenn kein Feind mehr in 30 m ist;
// danach Stellungen beiderseits der Brücke beziehen und halten, PIATs an die Straße. Nur game.command/useAbility.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0 && !u.carrier);
    if (!mine.length) return;
    const BR = { A: [-40, 0], B: [141, 0] };
    S.mv = S.mv || new Set();
    const grpOf = (u) => (S.mv.has(u.id) ? 'B' : u.tags.has('grpB') ? 'B' : 'A');
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.air && e.visibleTo(side) && (!e.type.structure || e.weapons.length));
    const done = { A: g.objState('canal') === 'done', B: g.objState('orne') === 'done' };
    // Vor dem Angriff aus dem Osten (~450 s): ein Drittel der Kanal-Gruppe und die nachgesprungenen Fallschirmjäger verstärken die Orne-Brücke
    if (g.time > 370 && !S.moved && done.A) { S.moved = 1; for (const u of mine) if (grpOf(u) === 'A' && !u.type.engineer && !u.weapons.some((w) => w.def.indirect) && u.id % 3 === 0) S.mv.add(u.id); S.log.push(Math.round(g.time) + ' Umgruppierung -> Orne ' + S.mv.size); }
    for (const u of mine) {
      if (!u.weapons.length && !u.type.engineer) continue;
      if (u.weapons.some((w) => w.def.indirect)) continue;
      // Nachrücker (Pak, Fallschirmjäger, Verstärkung) -> Kanalbrücke
      const gi = u.tags.has('grpA') || u.tags.has('grpB') || S.mv.has(u.id) ? grpOf(u) : (u.pos.x > 50 ? 'B' : 'A');
      const b = BR[gi], dn = done[gi];
      const dx = u.pos.x - b[0], dz = u.pos.z - b[1];
      if (u.type.engineer) {
        const foes = vis.filter((e) => !e.type.structure && (e.pos.x - b[0]) ** 2 + (e.pos.z - b[1]) ** 2 < 34 * 34).length;
        const k = dn ? 'hold' : foes === 0 ? 'bridge' : 'wait';
        if (S['l' + u.id] === k + (u.order ? 1 : 0)) continue; S['l' + u.id] = k + (u.order ? 1 : 0);
        if (k === 'bridge') cmd({ t: 'move', ids: [u.id], x: b[0] + (u.id % 3) * 2, z: b[1] + 1 });
        else cmd({ t: 'move', ids: [u.id], x: b[0] + (gi === 'A' ? 20 : -20), z: b[1] + 24 });
        continue;
      }
      let near = null, nd = (dn ? 55 : 70) ** 2; for (const e of vis) { const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
      if (u.weapons.some((w) => w.def.at) && u.type.infantry && near && !near.type.vehicle) near = null;
      const k = near ? 'e' + near.id : dn ? 'h' + gi : 'a' + gi;
      if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
      if (near) cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true });
      else if (dn) { // Halten: Stellung beiderseits der Brücke, Front zum Feind (Westen für A, Osten für B)
        const fx = gi === 'A' ? -12 : 12;
        cmd({ t: 'move', ids: [u.id], x: b[0] + fx + (u.id % 5 - 2) * 4, z: b[1] + ((u.id >> 2) % 7 - 3) * 5, attackMove: true });
      } else cmd({ t: 'move', ids: [u.id], x: b[0] + (gi === 'A' ? 14 : -14) + (u.id % 5 - 2) * 3, z: b[1] + ((u.id >> 2) % 5 - 2) * 4, attackMove: true });
    }
    // 6-pdr: nach der Landung an die Kanalbrücke verlegen (Front nach Westen), Paras bei Panzeralarm über der Brücke absetzen
    if (g.time > 280 && !S.pd && vis.some((e) => e.type.vehicle && e.pos.x < -60)) { const pl0 = g.playerById(me); for (const a of pl0?.abilities || []) if (/paradrop/.test(a.id) && g.abilityAvailable(a) && g.useAbility(me, a.id, -34, -6)) { S.pd = 1; S.log.push(Math.round(g.time) + ' paradrop'); } }
    // Mörsertrupp: auf die nächste sichtbare Stellung (MG-Nest/Bunker) feuern
    for (const u of mine) if (u.weapons.some((w) => w.def.indirect) && (!S['m' + u.id] || g.time - S['m' + u.id] > 15)) {
      let t = null, td = 1e9; for (const e of vis) { const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d > 45 * 45 && d < td && !mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 14 * 14)) { td = d; t = e; } }
      if (t) { S['m' + u.id] = g.time; cmd({ t: 'attack', ids: [u.id], target: t.id }); }
    }
    const pl = g.playerById(me);
    if (pl && vis.length && (!S.ab || g.time - S.ab > 12)) {
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /smoke|para/.test(a.id)) continue;
        let best = null, bs = 3.4;
        for (const e of vis) { let s = e.type.structure ? 5 : e.type.vehicle ? 2.5 : 1; for (const f of vis) if (f !== e && (f.pos.x - e.pos.x) ** 2 + (f.pos.z - e.pos.z) ** 2 < 225) s++; if (s <= bs || mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 30 * 30)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.ab = g.time; S.log.push(Math.round(g.time) + ' ' + a.id); break; }
      }
    }
    if (g.time > 420 && g.time < 490 && g.time % 6 < 3) { const A = mine.filter((u) => grpOf(u) === 'B'); S.log.push(Math.round(g.time) + ' B' + A.length + ' c=' + Math.round(A.reduce((s, u) => s + u.pos.x, 0) / (A.length || 1)) + ',' + Math.round(A.reduce((s, u) => s + u.pos.z, 0) / (A.length || 1)) + ' hp=' + Math.round(A.reduce((s, u) => s + u.hp, 0)) + ' | vis ' + vis.map((e) => e.type.key.replace('ww2_', '') + '@' + Math.round(e.pos.x) + ',' + Math.round(e.pos.z)).join(' ')); }
    if (g.time % 60 < 3) S.log.push(Math.round(g.time) + ' own' + mine.length + ' vis' + vis.length + ' ' + g.objectives.map((o) => o.id + ':' + o.state).join(' '));
  },
  fin(g) { return { inf: g.units.filter((u) => u.alive && u.owner === g.localPlayerId && u.type.infantry).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

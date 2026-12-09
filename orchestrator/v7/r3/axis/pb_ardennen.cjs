// V7-E Playbook „Ardennen – Brücke im Nebel“ (ww2-axis:4) – nur Spielerbefehle:
// Infanterie + Halbketten stoßen über die Landstraße zur Steinbrücke vor (Pioniere voraus an die Brückenmitte = Zündleitung kappen),
// Panzer folgen nur bis x≈110 (Sprit 85 s!), Lkw bleibt bei den Panzern; Nebelwerfer/Artillerie auf erkannte Ansammlungen am Brückenkopf.
// Nach dem Rückzugsbefehl ziehen alle zum Sammelpunkt (236, 8) und halten dort.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0);
    if (!mine.length) return;
    const ret = g.objectives.some((o) => o.id === 'retreat' && !o.hidden);
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.structure && !e.type.air && e.visibleTo(side));
    const go = (u, k, x, z, am = true) => { if (S['l' + u.id] === k && u.order) return; S['l' + u.id] = k; cmd({ t: 'move', ids: [u.id], x, z, attackMove: am }); };
    if (!S.kp) { S.kp = []; g.on('kill', (u, k) => { if (u.side === side) S.kp.push(Math.round(g.time) + ':' + (u.type.infantry ? 'i' : 'V') + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ((k && k.type && k.type.name || '').slice(0, 5))); }); }
    if (S.t0 === undefined) S.t0 = g.time;
    const EX = [236, 8], BR = [36, 0];
    if (g.time % 20 < 3.1 && g.time < 260) S.log.push('T' + Math.round(g.time) + ' ' + mine.filter((u) => u.tags.has('tank')).map((u) => Math.round(u.pos.x) + ':' + Math.round(u.fuel) + (S.fwd && S.fwd.has(u.id) ? 'F' : '')).join(' '));
    if (g.time > 300 && g.time < 336) S.log.push('D' + Math.round(g.time) + ' own@br ' + mine.filter((u) => Math.hypot(u.pos.x - 30, u.pos.z) < 25).length + ' foes ' + g.units.filter((e) => e.alive && e.side === 'RU' && !e.type.structure && Math.hypot(e.pos.x - 30, e.pos.z) < 70).map((e) => e.type.name.slice(0, 6) + Math.round(e.pos.x) + ',' + Math.round(e.pos.z)).join(' '));
    for (const u of mine) {
      const tank = u.tags.has('tank'), truck = u.tags.has('truck') || u.supply;
      if (ret) { const a = u.id * 2.39996, r = 8 + (u.id % 4) * 6; go(u, 'exit', EX[0] + Math.cos(a) * r, EX[1] + Math.sin(a) * r, !truck); continue; } // weit verteilt (Jabos)
      if (truck) { go(u, 'trk', 150, 6, false); continue; }
      S.fwd = S.fwd || new Set(); if (u.pos.x < 45) S.fwd.add(u.id);
      const bridgeDone = g.objState?.('bridge') === 'done' || g.objectives.some((o) => o.id === 'bridge' && o.state === 'done');
      if (tank && bridgeDone && !S.fwd.has(u.id)) { go(u, 'fw', 40, -6 + (u.id % 4) * 4, false); continue; } // einmal über den Brückenkopf (zählt für den Rückzug)
      if (tank && S.fwd.has(u.id)) {
        // Panzer stützen den Brückenkopf (Gegenstoß mit Panzern), solange Sprit für den Rückweg bleibt; vor dem Aufklaren zurück zum Lkw
        if (g.time < S.t0 + 285 && (u.fuel === undefined || u.fuel > 34)) {
          let nr = null, ndd = 70 * 70; for (const e of vis) { const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < ndd) { ndd = d; nr = e; } }
          if (nr) go(u, 'e' + nr.id, nr.pos.x, nr.pos.z); else go(u, 'tf', 52 + (u.id % 3) * 6, -8 + (u.id % 4) * 5);
          continue;
        }
        go(u, 'tb', 146 + (u.id % 3) * 5, -4 + (u.id % 4) * 4, false); continue; // zurück zum Lkw (Sprit)
      }
      if (tank) { // Panzer: Feuerunterstützung von der Straße, nicht über x=100 hinaus (Sprit)
        let near = null, nd = 60 * 60; for (const e of vis) { const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
        if (near && near.pos.x > 70) go(u, 'e' + near.id, near.pos.x, near.pos.z); else go(u, 'tk', 112 + (u.id % 3) * 6, -4 + (u.id % 4) * 4);
        continue;
      }
      if (bridgeDone && S.fwd.has(u.id)) { go(u, 'pull', 118 + (u.id % 6) * 5, -16 + (u.id % 9) * 4, false); continue; } // Brücke ist genommen (Auftrag erfüllt): vor dem Gegenstoß in die Tiefe zurück, Rückzugsbefehl abwarten
      if (u.type.engineer) { go(u, 'br', BR[0] + 2, BR[1], false); continue; }
      // Infanterie/Halbketten: Sprünge über die Straße auf die Brücke, Gegner im Umkreis 40 m bekämpfen
      let near = null, nd = 40 * 40; for (const e of vis) { const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
      if (near) go(u, 'e' + near.id, near.pos.x, near.pos.z);
      else { const tx = Math.max(BR[0] + 4, u.pos.x - 40); go(u, 'adv' + Math.round(tx / 20), tx, BR[1] + (u.id % 7 - 3) * 3); }
    }
    const pl = g.playerById(me);
    if (pl && vis.length && (!S.ab || g.time - S.ab > 8)) {
      S.ab = g.time;
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /smoke/.test(a.id)) continue;
        let best = null, bs = 1.5;
        for (const e of vis) { let s = 0; for (const f of vis) if ((f.pos.x - e.pos.x) ** 2 + (f.pos.z - e.pos.z) ** 2 < 225) s++; if (s <= bs || mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 28 * 28)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.log.push(Math.round(g.time) + ' Fähigkeit ' + a.id); break; }
      }
    }
    if (g.time % 60 < 3) S.log.push(Math.round(g.time) + ' eigene ' + mine.length + ' · ' + g.objectives.filter((o) => !o.hidden).map((o) => o.id + ':' + o.state + (o.id === 'retreat' ? ':' + o.text.slice(9, 40) : '')).join(' '));
  },
  fin(g, S) { return { kp: S.kp && S.kp.join(' '), own: g.units.filter((u) => u.alive && u.owner === g.localPlayerId).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

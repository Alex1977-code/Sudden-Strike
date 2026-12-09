// R2-L3 Playbook Dünkirchen (ww2-allies:0): Briefing-treu verteidigen – Stellungen am Kanal halten (nicht vorrücken), Artillerie/Aufklärung
// auf erkannte Ansammlungen, Schützen decken die Brücke, Pak/Bofors bleiben stehen. Nur game.command/useAbility.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0);
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.structure && !e.type.air && e.visibleTo(side));
    S.home = S.home || new Map();
    for (const u of mine) if (!S.home.has(u.id)) S.home.set(u.id, [u.pos.x, u.pos.z]);
    for (const u of mine) {
      if (!u.weapons.length || u.weapons.some((w) => w.def.indirect)) continue;
      const h = S.home.get(u.id);
      let near = null, nd = 50 * 50; for (const e of vis) { const d = (e.pos.x - h[0]) ** 2 + (e.pos.z - h[1]) ** 2; if (d < nd) { nd = d; near = e; } }
      const k = near ? 'e' + near.id : 'h';
      if (S['l' + u.id] === k) continue; S['l' + u.id] = k;
      if (near && u.type.infantry) cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true });
      else cmd({ t: 'move', ids: [u.id], x: h[0], z: h[1] });
    }
    const pl = g.playerById(me);
    if (pl && vis.length && (!S.ab || g.time - S.ab > 10)) {
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /smoke/.test(a.id)) continue;
        let best = null, bs = 2.5;
        for (const e of vis) { let s = 0; for (const f of vis) if ((f.pos.x - e.pos.x) ** 2 + (f.pos.z - e.pos.z) ** 2 < 225) s++; if (s <= bs || mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 28 * 28)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.ab = g.time; S.log.push(Math.round(g.time) + ' ' + a.id); break; }
      }
    }
    if (g.time % 60 < 3) S.log.push(Math.round(g.time) + ' eigene ' + mine.length + ' feind ' + vis.length + ' ' + g.objectives.map((o) => o.id + ':' + o.state).join(' '));
  },
  fin(g) { return { own: g.units.filter((u) => u.alive && u.owner === g.localPlayerId && !u.type.structure).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

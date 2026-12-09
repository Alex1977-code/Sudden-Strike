// R2-L3 Playbook Arnheim (ww2-allies:5) – briefing-treu: Brückenkopf halten (Posten in den Häusern/Stellungen an der Rampe, PIATs/6-pdr
// gegen Panzer, Artillerie auf erkannte Ansammlungen), beim Ausbruchsbefehl geordnet nach Westen zum Sammelraum Oosterbeek
// (Angriffsbewegung in Sprüngen, Rauch, Verwundete/Sanitäter in der Mitte); Notbrücke über den Bach durch die Sapper (Normal/Schwer).
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0 && !u.carrier);
    if (!mine.length) return;
    const OUT = [-215, -34], CREEK = [-70, -42];
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.air && e.visibleTo(side) && (!e.type.structure || e.weapons.length));
    const brk = g.mission?.phase === 'break';
    const pl = g.playerById(me);
    S.home = S.home || new Map();
    for (const u of mine) if (!S.home.has(u.id)) S.home.set(u.id, [u.pos.x, u.pos.z]);
    if (!brk) {
      for (const u of mine) {
        if (!u.weapons.length || u.weapons.some((w) => w.def.indirect)) continue;
        const h = S.home.get(u.id);
        const dr = g.mission?.drop; // Versorgungsabwurf: jeder Schütze holt sich einmal Munition am Container
        if (dr && dr.left > 0 && u.type.infantry && !u.tags.has('d' + dr.t)) { const k0 = 'D' + dr.t; if (S['l' + u.id] !== k0) { S['l' + u.id] = k0; cmd({ t: 'move', ids: [u.id], x: dr.x + (u.id % 5 - 2) * 3, z: dr.z + ((u.id >> 2) % 5 - 2) * 3 }); } continue; }
        let near = null, nd = 52 * 52; for (const e of vis) { const d = (e.pos.x - h[0]) ** 2 + (e.pos.z - h[1]) ** 2; if (d < nd) { nd = d; near = e; } }
        if (u.weapons.some((w) => w.def.at) && u.type.infantry && near && !near.type.vehicle) near = null;
        const k = near ? 'e' + near.id : 'h';
        if (S['l' + u.id] === k && (u.order || k === 'h')) continue; S['l' + u.id] = k;
        if (near && (u.type.infantry || u.type.vehicle)) cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true });
        else cmd({ t: 'move', ids: [u.id], x: h[0], z: h[1] });
      }
      // Nachrücker aus Oosterbeek (Verstärkung) in die Stellung am Brückenkopf
      for (const u of mine) if (!S.home.get(u.id) || (S.home.get(u.id)[0] < -40)) { const k = 'r'; if (S['l' + u.id] !== k && !u.order) { S['l' + u.id] = k; S.home.set(u.id, [40 + (u.id % 5) * 6, 40 + (u.id % 3) * 6]); } }
    } else {
      // Ausbruch: geschlossen in Sprüngen nach Westen; Sapper/Sanitäter in der Mitte; Notbrücke schlagen
      const inf = mine.filter((u) => !u.tags.has('sortie'));
      const mx = inf.length ? inf.reduce((a, u) => a + u.pos.x, 0) / inf.length : 0;
      const ahead = vis.filter((e) => e.pos.x < mx && mx - e.pos.x < 80 && !e.type.structure && !e.type.air && !(e.type.vehicle && e.pos.x > mx - 10)).length;
      const wx = ahead ? mx : Math.max(OUT[0], mx - 36);   // Feind voraus: stehen bleiben, niederhalten, Artillerie
      const brs = (g.mapobj?.br?.list || []).filter((b) => b.state === 'destroyed');
      for (const u of inf) {
        const lead = u.pos.x < mx - 28;
        let near = null, nd = 60 * 60; const atw = u.type.infantry && u.weapons.some((w) => w.def.at); for (const e of vis) { if (atw && !e.type.vehicle) continue; const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
        if (u.type.engineer && brs.length && Math.hypot(u.pos.x - brs[0].cx, u.pos.z - brs[0].cz) < 200) { if (S['l' + u.id] !== 'br') { S['l' + u.id] = 'br'; cmd({ t: 'buildbridge', ids: [u.id], target: brs[0].id }); } continue; }
        if (u.weapons.length === 0 && !u.type.medic) continue;
        const k = near && !u.type.medic && !u.type.engineer ? 'e' + near.id : lead ? 'w' : 'g' + Math.round(wx / 20);
        if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
        if (near && !u.type.medic && !u.type.engineer) cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true });
        else if (lead) cmd({ t: 'move', ids: [u.id], x: u.pos.x, z: u.pos.z });
        else cmd({ t: 'move', ids: [u.id], x: wx - (u.type.medic || u.type.engineer ? -10 : 0), z: -36 + (u.id % 7 - 3) * 6, attackMove: true });
      }
      if (!S.smoke && pl) for (const a of pl.abilities) if (/smoke/.test(a.id) && g.abilityAvailable(a)) { S.smoke = 1; g.useAbility(me, a.id, mx - 25, -30); }
    }
    if (pl && vis.length && (!S.ab || g.time - S.ab > 12)) {
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /smoke|para/.test(a.id)) continue;
        let best = null, bs = 2.4;
        for (const e of vis) { let s = e.type.vehicle ? 3 : e.type.structure ? 1.5 : 1; for (const f of vis) if (f !== e && (f.pos.x - e.pos.x) ** 2 + (f.pos.z - e.pos.z) ** 2 < 225) s++; if (s <= bs || mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 30 * 30)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.ab = g.time; S.log.push(Math.round(g.time) + ' ' + a.id); break; }
      }
    }
    if (brk && g.time % 6 < 3) { const inf0 = mine.filter((u) => !u.tags.has('sortie')); S.log.push(Math.round(g.time) + ' BRK n' + inf0.length + ' sortie' + (mine.length - inf0.length) + ' c=' + Math.round(inf0.reduce((a, u) => a + u.pos.x, 0) / (inf0.length || 1)) + ',' + Math.round(inf0.reduce((a, u) => a + u.pos.z, 0) / (inf0.length || 1)) + ' vis ' + vis.map((e) => e.type.key.replace('ww2_', '') + '@' + Math.round(e.pos.x) + ',' + Math.round(e.pos.z)).join(' ')); }
    if (brk && g.time > 790 && g.time % 6 < 3) S.log.push(Math.round(g.time) + ' AT ' + mine.filter((u) => u.weapons.some((w) => w.def.at)).map((u) => u.type.key.replace('ww2_', '') + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ' hp' + Math.round(u.hp) + ' ' + u.weapons.filter((w) => w.def.at).map((w) => Math.round(w.stock) + '/' + Math.round(w.stockMax) + (w.target ? 'T' : '')).join('')).join(' | '));
    if (g.time % 60 < 3) S.log.push(Math.round(g.time) + ' ' + (brk ? 'BREAK' : 'hold') + ' own' + mine.length + ' vis' + vis.length + ' ' + g.objectives.map((o) => o.id + ':' + o.state + (o.hidden ? 'h' : '')).join(' '));
  },
  fin(g) { return { inf: g.units.filter((u) => u.alive && u.owner === g.localPlayerId && u.type.infantry).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

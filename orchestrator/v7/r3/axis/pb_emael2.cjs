// V7-E Playbook „Eben-Emael – Handstreich“ (ww2-axis:0) – nur Spielerbefehle (game.command):
// Nord- und Südgruppe (nach Landeplatz), Pioniere greifen den jeweils nächsten Kampfstand mit Hohlladung an (Befehl attack),
// Fallschirmjäger/MG decken sie (Angriffsbewegung vor den Kampfstand), Sturzkampfangriff auf erkannte Ansammlungen;
// nach 6 stummen Kampfständen sammeln sich alle in der Plateaumitte und halten bis zur Ablösung.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0);
    if (!mine.length) return;
    if (!S.kp) { S.kp = []; g.on('kill', (u, k) => { if (u.side === side) S.kp.push(Math.round(g.time) + ':' + (u.type.engineer ? 'E' : 'i') + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ((k && k.type && k.type.name || '').slice(0, 5))); }); }
    S.grp = S.grp || new Map();
    for (const u of mine) if (!S.grp.has(u.id)) S.grp.set(u.id, 0);
    const cas = g.units.filter((u) => u.alive && u.tags?.has('cas'));
    const done = 8 - cas.length;
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.structure && !e.type.air && e.visibleTo(side));
    if (done >= 6) { // halten
      for (const u of mine) {
        let near = null, nd = 45 * 45; for (const e of vis) { const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
        const k = near ? 'e' + near.id : 'hold';
        if (S['l' + u.id] === k) continue; S['l' + u.id] = k;
        if (near) cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true });
        else cmd({ t: 'move', ids: [u.id], x: -10 + (u.id % 6 - 3) * 4, z: -25 + ((u.id >> 2) % 6 - 3) * 4, attackMove: true });
      }
    } else for (const gi of [0, 1]) {
      const grp = mine.filter((u) => S.grp.get(u.id) === gi);
      if (!grp.length) continue;
      const cx = grp.reduce((s, u) => s + u.pos.x, 0) / grp.length, cz = grp.reduce((s, u) => s + u.pos.z, 0) / grp.length;
      // Ziel: nächster Kampfstand zur Gruppe (Süd-/Nordhälfte bevorzugt), sonst irgendeiner
      const own = cas;
      const pool = own.length ? own : cas;
      let tgt = null, td = 1e12; for (const c of pool) { const d = (c.pos.x - cx) ** 2 + (c.pos.z - cz) ** 2; if (d < td) { td = d; tgt = c; } }
      if (!tgt) continue;
      const dx = cx - tgt.pos.x, dz = cz - tgt.pos.z, L = Math.hypot(dx, dz) || 1;
      // Erst die MG-Nester am Zugang ausschalten (Schützen, Stuka), erst dann gehen die Pioniere mit den Hohlladungen vor
      let nest = null, nn = 48 * 48;
      for (const e of g.units) { if (!e.alive || e.side === side || !e.type.structure || e.tags?.has('cas') || !e.weapons || !e.weapons.length || !e.visibleTo(side)) continue; const d = (e.pos.x - tgt.pos.x) ** 2 + (e.pos.z - tgt.pos.z) ** 2; if (d < nn) { nn = d; nest = e; } }
      S.nestT = S.nestT || {};
      if (nest) S.nestT[tgt.id] = S.nestT[tgt.id] || g.time;
      const waitEng = nest && (g.time - S.nestT[tgt.id]) < 70;
      for (const u of grp) {
        if (nest && waitEng) {
          const k = (u.type.engineer ? 'w' : 'n') + nest.id;
          if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
          const ex = nest.pos.x + (cx - nest.pos.x) / (Math.hypot(cx - nest.pos.x, cz - nest.pos.z) || 1) * (u.type.engineer ? 30 : 14), ez = nest.pos.z + (cz - nest.pos.z) / (Math.hypot(cx - nest.pos.x, cz - nest.pos.z) || 1) * (u.type.engineer ? 30 : 14);
          cmd({ t: 'move', ids: [u.id], x: ex + (u.id % 5 - 2) * 2, z: ez + ((u.id >> 2) % 5 - 2) * 2, attackMove: true });
          continue;
        }
        if (u.type.engineer) {
          if (u.order?.target === tgt) continue;
          if (!cmd({ t: 'attack', ids: [u.id], target: tgt.id })) cmd({ t: 'move', ids: [u.id], x: tgt.pos.x + dx / L * 8, z: tgt.pos.z + dz / L * 8 });
        } else {
          let near = null, nd = 40 * 40; for (const e of vis) { const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
          const k = near ? 'e' + near.id : 't' + tgt.id;
          if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
          if (near) cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true });
          else cmd({ t: 'move', ids: [u.id], x: tgt.pos.x + dx / L * 14 + (u.id % 5 - 2) * 3, z: tgt.pos.z + dz / L * 14 + ((u.id >> 2) % 5 - 2) * 3, attackMove: true });
        }
      }
    }
    const pl = g.playerById(me);
    if (pl && vis.length && (!S.ab || g.time - S.ab > 8)) {
      S.ab = g.time;
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /para|smoke/.test(a.id)) continue;
        let best = null, bs = 1.5;
        for (const e of vis) { let s = 0; for (const f of vis) if ((f.pos.x - e.pos.x) ** 2 + (f.pos.z - e.pos.z) ** 2 < 225) s++; if (s <= bs || mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 28 * 28)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.log.push(Math.round(g.time) + ' Fähigkeit ' + a.id); break; }
      }
    }
    if (g.time % 60 < 3) S.log.push(Math.round(g.time) + ' stumm ' + done + '/8 · eigene ' + mine.length + ' · ' + g.objectives.map((o) => o.id + ':' + o.state).join(' '));
  },
  fin(g, S) { return { kp: S.kp && S.kp.join(' '), own: g.units.filter((u) => u.alive && u.owner === g.localPlayerId).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

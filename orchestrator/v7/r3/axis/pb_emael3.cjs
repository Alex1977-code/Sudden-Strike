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
    for (const u of mine) if (!S.grp.has(u.id)) S.grp.set(u.id, u.pos.z < 0 ? 0 : 1);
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
    } else {
      // Ein Verband, Ziele nacheinander (schwächste Zugänge zuerst): Kuppeln auf dem Plateau, dann Kanal Nord/Süd, dann die Zugangsstände
      const ORDER = ['Kuppel 120', 'Kuppel Nord', 'Kanal Nord', 'Kanal Süd', 'Maastricht 2', 'Maastricht 1', 'Visé 2', 'Visé 1'];
      // Zuerst die Bofors (40 mm) niederkämpfen: sie schießen auf alles auf dem Plateau; Stuka darauf, Schützen im Angriff
      const bof = g.units.filter((e) => e.alive && e.side !== side && /bofors/.test(e.type.id || e.type.key || '') && e.visibleTo(side));
      if (bof.length) {
        const bt = bof[0];
        const pl0 = g.playerById(me);
        if (pl0 && (!S.bs || g.time - S.bs > 10)) { S.bs = g.time; for (const a of pl0.abilities) { if (/airstrike/.test(a.id) && g.abilityAvailable(a) && g.useAbility(me, a.id, bt.pos.x, bt.pos.z)) { S.log.push(Math.round(g.time) + ' Stuka Bofors'); break; } } }
        for (const u of mine) { if (u.type.engineer) continue; const k = 'b' + bt.id; if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k; cmd({ t: 'move', ids: [u.id], x: bt.pos.x, z: bt.pos.z, attackMove: true }); }
        return;
      }
      let tgt = null; for (const n of ORDER) { tgt = cas.find((c) => c.name === n); if (tgt) break; }
      if (!tgt) return;
      const grp = mine;
      const cx = grp.reduce((s, u) => s + u.pos.x, 0) / grp.length, cz = grp.reduce((s, u) => s + u.pos.z, 0) / grp.length;
      const dx = cx - tgt.pos.x, dz = cz - tgt.pos.z, L = Math.hypot(dx, dz) || 1;
      const inf = grp.filter((u) => !u.type.engineer);
      const near = inf.filter((u) => (u.pos.x - tgt.pos.x) ** 2 + (u.pos.z - tgt.pos.z) ** 2 < 30 * 30).length;
      // Draht und bekannte Minen auf dem Weg räumen (Pioniere vor): nächstes Hindernis zwischen Verband und Ziel
      const obst = g.units.filter((o) => o.alive && o.side !== side && (o.type.build?.mines || o.type.build?.blocksInfantry) && o.seenBy?.[side]
        && Math.hypot(o.pos.x - tgt.pos.x, o.pos.z - tgt.pos.z) < 48 && Math.hypot(o.pos.x - cx, o.pos.z - cz) < Math.hypot(tgt.pos.x - cx, tgt.pos.z - cz) + 5);
      const engs = grp.filter((u) => u.type.engineer);
      if (obst.length && engs.length && near >= 2) {
        let ob = null, od = 1e12; for (const o of obst) { const d = (o.pos.x - engs[0].pos.x) ** 2 + (o.pos.z - engs[0].pos.z) ** 2; if (d < od) { od = d; ob = o; } }
        const k = 'c' + ob.id;
        for (const u of engs) {
          if (S['l' + u.id] === k && u.order) continue;
          S['l' + u.id] = k;
          const dd = Math.hypot(u.pos.x - ob.pos.x, u.pos.z - ob.pos.z);
          if (dd > 8) cmd({ t: 'move', ids: [u.id], x: ob.pos.x + (u.pos.x - ob.pos.x) / dd * 5, z: ob.pos.z + (u.pos.z - ob.pos.z) / dd * 5 });
          else cmd({ t: 'clearmines', ids: [u.id], x: ob.pos.x, z: ob.pos.z });
        }
        S.cl = (S.cl || 0) + 1;
      }
      for (const u of grp) {
        if (u.type.engineer && obst.length && near >= 2) continue;
        if (u.type.engineer) {
          const rank = engs.slice().sort((a, b) => ((a.pos.x - tgt.pos.x) ** 2 + (a.pos.z - tgt.pos.z) ** 2) - ((b.pos.x - tgt.pos.x) ** 2 + (b.pos.z - tgt.pos.z) ** 2)).indexOf(u);
          if (rank < (S.pair || 2) && near >= Math.min(4, inf.length * 0.5)) { if (u.order?.target === tgt) continue; if (!cmd({ t: 'attack', ids: [u.id], target: tgt.id })) cmd({ t: 'move', ids: [u.id], x: tgt.pos.x + dx / L * 8, z: tgt.pos.z + dz / L * 8 }); }
          else { const k = 'w' + tgt.id; if (S['l' + u.id] === k) continue; S['l' + u.id] = k; cmd({ t: 'move', ids: [u.id], x: tgt.pos.x + dx / L * 38 + (u.id % 4 - 2) * 2, z: tgt.pos.z + dz / L * 38 + ((u.id >> 2) % 4 - 2) * 2 }); }
        } else {
          let nr = null, nd = 40 * 40; for (const e of vis) { const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; nr = e; } }
          const k = nr ? 'e' + nr.id : 't' + tgt.id;
          if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
          if (nr) cmd({ t: 'move', ids: [u.id], x: nr.pos.x, z: nr.pos.z, attackMove: true });
          else cmd({ t: 'move', ids: [u.id], x: tgt.pos.x + dx / L * 16 + (u.id % 5 - 2) * 3, z: tgt.pos.z + dz / L * 16 + ((u.id >> 2) % 5 - 2) * 3, attackMove: true });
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
    if (g.time % 60 < 3) S.log.push(Math.round(g.time) + ' E' + mine.filter((u) => u.type.engineer).length + ' tgt ' + (cas.map((c) => c.name).join(',')) + ' stumm ' + done + '/8 · eigene ' + mine.length + ' · ' + g.objectives.map((o) => o.id + ':' + o.state).join(' '));
  },
  fin(g, S) { return { kp: S.kp && S.kp.join(' '), own: g.units.filter((u) => u.alive && u.owner === g.localPlayerId).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

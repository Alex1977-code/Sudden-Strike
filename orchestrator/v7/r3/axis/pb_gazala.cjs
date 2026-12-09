// R2-L5 Playbook „Gazala“ (ww2-axis:2) – nur Spielerbefehle:
// Phase 1: Panzer und Lkw sammeln sich bei x≈70 (Sprit sparen, Lkw füllen im Umkreis auf), Pioniere stellen sich vor die Minen der Gasse
//   (Box+52), Infanterie sichert sie; Artillerie/Stuka auf erkannte Ansammlungen.
// Phase 2 (Gasse geräumt): alle rücken in Sprüngen durch die Gasse auf den Gefechtsstand der Box vor, Lkw folgen dicht hinter den Panzern.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0);
    if (!mine.length) return;
    const t = g.time, d2 = (a, b, x, z) => (a - x) ** 2 + (b - z) ** 2;
    const BOX = [-92, 8], LANE = [BOX[0] + 52, BOX[1] + 4];
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.structure && !e.type.air && e.visibleTo(side));
    const visS = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.air && e.visibleTo(side) && (!e.type.structure || (e.weapons && e.weapons.length)));
    if (!S.kp) { S.kp = []; g.on('kill', (u) => { if (u.side === side) S.kp.push(Math.round(g.time) + ':' + u.type.name + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z)); }); }
    if (S.t0 === undefined) S.t0 = t;
    const lanes = g.objState('lanes') === 'done';
    const go = (u, key, x, z, am = true) => { if (S['l' + u.id] === key && u.order) return; S['l' + u.id] = key; cmd({ t: 'move', ids: [u.id], x, z, attackMove: am }); };
    const tanks = mine.filter((u) => u.tags.has('tank')), trucks = mine.filter((u) => u.tags.has('truck') || u.supply);
    const inf = mine.filter((u) => u.type.infantry && !u.type.engineer);
    S.go2 = S.go2 || lanes;
    const lead = tanks.length ? tanks.reduce((m, u) => Math.min(m, u.pos.x), 999) : 0;
    for (const u of mine) {
      const isT = tanks.includes(u), isTr = trucks.includes(u);
      let near = null, nd = 40 * 40; for (const e of vis) { const d = d2(e.pos.x, e.pos.z, u.pos.x, u.pos.z); if (d < nd) { nd = d; near = e; } }
      if (!S.go2) {
        const clearing = g.objState('pak') === 'done' || t > S.t0 + 140; // erst die Paks der Box niederkämpfen (Panzer, Artillerie, Stuka), dann die Gasse räumen
        if (!clearing) {
          if (isT) { let nr = null, nn = 75 * 75; for (const e of visS) { const d = d2(e.pos.x, e.pos.z, u.pos.x, u.pos.z); if (d < nn) { nn = d; nr = e; } } if (nr) go(u, 'e' + nr.id, nr.pos.x, nr.pos.z); else go(u, 'pk', -2 + (u.id % 3) * 5, -12 + (u.id % 5) * 7); continue; }
          if (isTr) { go(u, 'trk', 14 + (u.id % 3) * 5, -4 + (u.id % 3) * 8, false); continue; }
          go(u, 'wt', 34 + (u.id % 4) * 8, -30 + (u.id % 7) * 11, false); continue;
        }
        if (u.type.engineer) { go(u, 'eng', LANE[0] + 3 + ((u.id % 4) - 1.5) * 2, LANE[1] + 2 + ((u.id % 4) - 1.5) * 4, false); continue; }
        if (isT || isTr) { if (near && isT && d2(near.pos.x, near.pos.z, u.pos.x, u.pos.z) < 34 * 34) go(u, 'e' + near.id, near.pos.x, near.pos.z); else go(u, 'w1', 66 + (u.id % 4) * 6, -10 + (u.id % 5) * 7, false); continue; }
        // Infanterie wartet weit verteilt (Artillerie trifft nur Ansammlungen) und außerhalb der Sicht des Beobachters, kämpft nur bei Feindberührung
        if (near && d2(near.pos.x, near.pos.z, u.pos.x, u.pos.z) < 22 * 22) { go(u, 'e' + near.id, near.pos.x, near.pos.z); continue; }
        go(u, 'inf', LANE[0] + 46 + (u.id % 4) * 9, LANE[1] - 36 + (u.id % 7) * 12, false); continue;
      }
      // Phase 2
      if (isTr) { go(u, 'tr' + Math.round((lead + 30) / 15), Math.min(200, lead + 30), 8 + (u.id % 3) * 6, false); continue; }
      if (near) { go(u, 'e' + near.id, near.pos.x, near.pos.z); continue; }
      const dx = BOX[0] - u.pos.x, dz = BOX[1] - u.pos.z, L = Math.hypot(dx, dz) || 1, st = Math.min(L, isT ? 30 : 40);
      const x = u.pos.x + dx / L * st, z = u.pos.z + dz / L * st + ((u.id % 5) - 2) * 3;
      if (u.type.infantry || !isT || u.pos.x < lead + 25 || true) go(u, 'a' + Math.round(x / 12) + ',' + Math.round(z / 12), x, z);
    }
    const pl = g.playerById(me);
    if (pl && vis.length && (!S.ab || t - S.ab > 8)) {
      S.ab = t;
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /smoke|recon/.test(a.id)) continue;
        let best = null, bs = 2.5;
        for (const e of vis) { let s = 0; for (const f of vis) if (d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 225) s++; if (s <= bs || mine.some((m) => d2(m.pos.x, m.pos.z, e.pos.x, e.pos.z) < 30 * 30)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.log.push(Math.round(t) + ' Fähigkeit ' + a.id); break; }
      }
    }
    if (t % 60 < 3) S.log.push(Math.round(t) + ' eigene ' + mine.length + ' T' + tanks.length + ' Lkw' + trucks.length + ' fuel ' + tanks.map((u) => Math.round(u.fuel)).join('/') + ' · ' + g.objectives.map((o) => o.id + ':' + o.state).join(' '));
  },
  fin(g, S) { return { kp: S.kp && S.kp.join(' ').slice(0, 600), own: g.units.filter((u) => u.alive && u.owner === g.localPlayerId).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

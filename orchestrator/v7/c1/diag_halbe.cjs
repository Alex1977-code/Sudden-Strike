// R2-L5 Playbook „Halbe – Ausbruch“ (ww2-axis:5) – nur Spielerbefehle:
// Kampfgruppe (Infanterie, Pioniere, Panzer) bricht in Sprüngen (Angriffsbewegung) nach Westen durch die Linien des Rings;
// die Verwundetentransporte folgen in Abstand hinter der Spitze (nie klumpen: Raketenwerfer) und fahren erst, wenn der Weg frei ist.
// Pioniere gehen an die Spitze des Wegs (Minen), Rauch auf Ansammlungen des Gegners vor der Spitze.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0);
    if (!mine.length) return;
    const t = g.time, d2 = (a, b, x, z) => (a - x) ** 2 + (b - z) ** 2;
    const EX = [-236, 4];
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.structure && !e.type.air && e.visibleTo(side));
    const trucks = mine.filter((u) => u.tags.has('truck') || u.supply), fight = mine.filter((u) => !trucks.includes(u));
    if (S.t0 === undefined) { S.t0 = t; S.wp = 0; S.kp = []; g.on('kill', (u, k) => { if (u.side === side) S.kp.push(Math.round(g.time) + ':' + (u.tags.has('truck')?'LKW':String(u.type.key||u.type.name).slice(0,10)) + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + '<' + (k ? (k.type ? (k.type.key||k.type.name) : (k.name||k.weapon||typeof k)) : '?')); }); }
    const WP = S.WP = S.WP || [150, 90, 30, -20, -55, -95, -130, -170, -205, -236];
    // Spitze = Median der x-Lage der kämpfenden Truppe
    const xs = fight.map((u) => u.pos.x).sort((a, b) => a - b), med = xs.length ? xs[Math.floor(xs.length * 0.4)] : 200;
    const wpx = WP[Math.min(S.wp, WP.length - 1)];
    // Nächster Sprung, wenn die Truppe angekommen ist und im Umkreis des Wegpunkts kein Gegner sichtbar ist
    const clear = !vis.some((e) => Math.abs(e.pos.x - wpx) < 45 && Math.abs(e.pos.z) < 60);
    if (S.wp < WP.length - 1 && med < wpx + 22 && clear && (t - (S.wt || 0)) > 8) { S.wp++; S.wt = t; }
    const tx = WP[Math.min(S.wp, WP.length - 1)];
    const go = (u, k, x, z, am = true) => { if (S['l' + u.id] === k && u.order) return; S['l' + u.id] = k; cmd({ t: 'move', ids: [u.id], x, z, attackMove: am }); };
    for (const u of fight) {
      let near = null, nd = 34 * 34; for (const e of vis) { const d = d2(e.pos.x, e.pos.z, u.pos.x, u.pos.z); if (d < nd) { nd = d; near = e; } }
      const row = ((u.id % 9) - 4) * 5;
      if (u.pos.x > 262) { if (S['x' + u.id] !== 1) { S['x' + u.id] = 1; S.log.push(Math.round(t) + ' stuck? ' + u.type.name + ' ' + u.pos.x.toFixed(1) + ' ' + u.pos.z.toFixed(1) + ' inb ' + g.terrain.inBounds(u.pos.x, u.pos.z, 0) + ' cell ' + g.terrain.cellIndex(u.pos.x, u.pos.z) + ' blk ' + g.terrain.gBlocked?.[g.terrain.cellIndex(u.pos.x, u.pos.z)] + ' w ' + g.terrain.isWater(u.pos.x, u.pos.z)); } }
      if (near) go(u, 'e' + near.id, near.pos.x, near.pos.z);
      else go(u, 'w' + S.wp + ':' + (u.id % 9), tx, 4 + row * (u.type.engineer ? 0.2 : 1));
    }
    // Lkw: in Abstand 70 m hinter der Spitze, weit verteilt; frei bis zum Ausbruchspunkt, sobald die Spitze x < -170 hat
    trucks.forEach((u, i) => {
      const lead = Math.min(250, Math.max(med, WP[Math.min(S.wp, WP.length - 1)]) + 75 + i * 8);
      const x = med < -170 ? EX[0] : Math.min(u.pos.x, lead) > u.pos.x - 1 ? lead : lead;
      go(u, 'tr' + Math.round(x / 10), Math.max(x, EX[0] + 4), 4 + (i - 3) * 6, false);
    });
    const pl = g.playerById(me);
    if (pl && vis.length && (!S.ab || t - S.ab > 10)) {
      S.ab = t;
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a)) continue;
        // Rauch auf die dichteste Gegnerballung vor der Spitze
        let best = null, bs = 2.5;
        for (const e of vis) { if (e.pos.x > med) continue; if (d2(e.pos.x, e.pos.z, med, 4) > 90 * 90) continue; let s = 0; for (const f of vis) if (d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 400) s++; if (s > bs) { bs = s; best = e; } }
        if (best && g.useAbility(me, a.id, best.pos.x + 12, best.pos.z)) { S.log.push(Math.round(t) + ' Fähigkeit ' + a.id); break; }
      }
    }
    if (t % 60 < 3 && t > 240) S.log.push('away ' + fight.filter((u) => u.pos.x > -200).map((u) => u.type.id + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + (u.order ? JSON.stringify([u.order.type, u.order.x && Math.round(u.order.x), u.order.attackMove, u.moving, u.fuel && Math.round(u.fuel)]) : '-')).join(' '));
    if (t % 60 < 3) S.log.push(Math.round(t) + ' eigene ' + fight.length + '+' + trucks.length + 'Lkw wp' + S.wp + ' med' + Math.round(med) + ' · ' + g.objectives.map((o) => o.id + ':' + o.state + (o.id === 'trucks' || o.id === 'men' ? ':' + o.text.slice(-22) : '')).join(' '));
  },
  fin(g, S) { return { kp: S.kp && S.kp.slice(0, 80).join(' '), own: g.units.filter((u) => u.alive && u.owner === g.localPlayerId).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

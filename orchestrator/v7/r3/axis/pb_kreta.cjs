// R2-L5 Playbook „Kreta – Maleme“ (ww2-axis:1) – nur Spielerbefehle (game.command / useAbility):
// Überlebende rücken in Sprüngen (Angriffsbewegung) auf die Höhe 107 vor, Artillerie/Stuka auf Ansammlungen der Verteidiger,
// Verstärkung per Fallschirmabwurf hinter der eigenen Linie; danach Rollfeld, danach beide Stellungen halten.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0);
    if (!mine.length) return;
    if (!S.kh) { S.kh = {}; g.on('kill', (u, k) => { if (u.side === side) { const key = ((k && k.type ? k.type.id : k) || 'null') + '@' + Math.round(g.time / 30) * 30; S.kh[key] = (S.kh[key] || 0) + 1; (S.kp = S.kp || []).push(Math.round(g.time) + ':' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + (k && k.type ? k.type.id : '')); } }); }
    const H = [32, 14], AF = [0, -78];
    const hill = g.objState('hill'), af = g.objState('af');
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.structure && !e.type.air && e.visibleTo(side));
    const d2 = (a, b, x, z) => (a - x) ** 2 + (b - z) ** 2;
    const t = g.time;
    let T = hill !== 'done' ? H : AF;
    if (hill === 'done' && af === 'done') T = null;
    // Phase A: Überlebende sammeln sich südlich der Höhe (Rückseite, kein Draht/keine Minen), Phase B: Sturm von Süden
    const R = [8, 66], W1 = [-70, 52];
    if (S.assault === undefined) S.assault = !!g.__direct || true;
    if (!S.assault) { const inR = mine.filter((u) => d2(u.pos.x, u.pos.z, R[0], R[1]) < 45 * 45).length; if (inR >= mine.length * 0.7 || t > S.t0 + 170) S.assault = true; }
    if (S.t0 === undefined) S.t0 = t;
    mine.forEach((u, i) => {
      let tg = T;
      if (!tg && !S.doneT) S.doneT = t;
      if (!tg && t < S.doneT + 265) { // beide genommen: Gegenstöße und Mörserfeuer aussitzen – verteilt in der Deckung der Olivenhaine im Westen, Rückkehr kurz vor der Landung der Verstärkung
        const a = i * 2.4, r = 6 + 12 * Math.sqrt(i), x = -112 + Math.cos(a) * r, z = 8 + Math.sin(a) * r;
        const k = 'w' + Math.round(x) + ',' + Math.round(z);
        if (S['l' + u.id] !== k || !u.order) { S['l' + u.id] = k; cmd({ t: 'move', ids: [u.id], x, z, attackMove: false }); }
        return;
      }
      if (!tg) { // beide Stellungen genommen: weit verteilt in Deckung halten (Artillerie trifft nur Ansammlungen), Männer an beiden Stellungen
        const c = (i % 2 === 0) ? H : AF, j = Math.floor(i / 2), a = j * 2.4, r = 4 + 10 * Math.sqrt(j);
        const x = c[0] + Math.cos(a) * r, z = c[1] + Math.sin(a) * r, k = 'h' + Math.round(x) + ',' + Math.round(z);
        if (S['l' + u.id] !== k || !u.order) { S['l' + u.id] = k; cmd({ t: 'move', ids: [u.id], x, z, attackMove: true }); }
        return;
      }
      if (!S.assault) tg = (u.pos.x < -25 && u.pos.z < 40) ? W1 : R;
      let near = null, nd = 36 * 36; for (const e of vis) { const d = d2(e.pos.x, e.pos.z, u.pos.x, u.pos.z); if (d < nd) { nd = d; near = e; } }
      let k, x, z;
      if (near) { k = 'e' + near.id; x = near.pos.x; z = near.pos.z; }
      else {
        const dx = tg[0] - u.pos.x, dz = tg[1] - u.pos.z, L = Math.hypot(dx, dz) || 1, st = Math.min(L, 45);
        x = u.pos.x + dx / L * st + ((u.id % 5) - 2) * 2; z = u.pos.z + dz / L * st + (((u.id >> 2) % 5) - 2) * 2;
        k = 'a' + Math.round(x / 15) + ',' + Math.round(z / 15);
      }
      if (S['l' + u.id] === k && u.order) return; S['l' + u.id] = k;
      cmd({ t: 'move', ids: [u.id], x, z, attackMove: true });
    });
    const pl = g.playerById(me);
    if (pl && (!S.ab || t - S.ab > 7)) {
      S.ab = t;
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /smoke/.test(a.id)) continue;
        if (/para/.test(a.id)) {
          if (mine.length < 24 && t > 120) { const cx = mine.reduce((s, u) => s + u.pos.x, 0) / mine.length, cz = mine.reduce((s, u) => s + u.pos.z, 0) / mine.length; if (g.useAbility(me, a.id, cx - 8, cz - 8)) S.log.push(Math.round(t) + ' Fähigkeit ' + a.id); }
          continue;
        }
        let best = null, bs = 1.5;
        for (const e of vis) { let s = 0; for (const f of vis) if (d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 225) s++; if (s <= bs || mine.some((m) => d2(m.pos.x, m.pos.z, e.pos.x, e.pos.z) < 28 * 28)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.log.push(Math.round(t) + ' Fähigkeit ' + a.id); break; }
      }
    }
    if (t % 60 < 3) S.log.push(Math.round(t) + ' eigene ' + mine.length + ' · ' + g.objectives.map((o) => o.id + ':' + o.state).join(' '));
  },
  fin(g, S) { return { kp: S.kp && S.kp.join(' '), own: g.units.filter((u) => u.alive && u.owner === g.localPlayerId).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

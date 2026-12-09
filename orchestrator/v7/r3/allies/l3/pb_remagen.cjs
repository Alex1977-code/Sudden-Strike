// R2-L3 Playbook Remagen (ww2-allies:8) – briefing-treu: Infantrie und Panzer rücken in Etappen über die Brücke vor (Panzer geben Feuerschutz,
// Artillerie/Jabo auf Nester, Rauch vor dem Ostufer), Pioniere folgen und entschärfen jede Ladung, sobald kein Feind mehr in der Nähe ist;
// nach dem Übersetzen Stellungen im Brückenkopf (Bazookas an die Straße, Panzer hinter den Schützen), danach Gegenangriffe abwehren.
// Fällt die Brücke: Pioniere schlagen die Notbrücke (buildbridge).
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0 && !u.carrier);
    if (!mine.length) return;
    const STEPS = [-104, -88, -50, -18, 24, 60, 100, 138, 176, 200];
    const CH = [[-44, -6, 'w'], [52, -6, 'm'], [142, -6, 'e']];
    S.st = S.st || 0;
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.air && e.visibleTo(side) && (!e.type.structure || e.weapons.length));
    const pl = g.playerById(me);
    const ob = (id) => g.objState(id);
    const cross = ob('cross') === 'done';
    const eng = mine.filter((u) => u.type.engineer);
    const fight = mine.filter((u) => u.weapons.length && !u.type.engineer && !u.weapons.some((w) => w.def.indirect) && u.type.key !== 'ww2_m32');
    const med = (arr, k) => { const v = arr.map((u) => u.pos[k]).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0; };
    const infs = fight.filter((u) => u.type.infantry);
    const mx = med(infs.length ? infs : fight, 'x');
    const bridge = g.bridges?.[0];
    const blown = !!(g.mission?.blown) || (bridge && bridge.state === 'destroyed');
    // Ladungen: Stand aus dem Missionsobjekt (defused/boom) – g.mission.* ist die Missionsdatei, CH steht dort in der Closure; Zählung über das Ziel
    const txt = (g.objectives.find((o) => o.id === 'charges') || {}).text || '';
    const nDef = +((txt.match(/\((\d)\/3\)/) || [])[1] || 0) + (/Alle Sprengladungen entsch/.test(txt) ? 3 : 0);
    // Etappenwechsel
    const sx = STEPS[S.st];
    const nearFoes = vis.filter((e) => !e.type.structure && Math.abs(e.pos.x - sx) < 50 && Math.abs(e.pos.z + 6) < 50).length;
    const nearNests = vis.filter((e) => e.type.structure && Math.abs(e.pos.x - sx) < 32 && Math.abs(e.pos.z + 6) < 40).length;
    // Brückenmitte/Widerlager: erst weiter, wenn die jeweilige Ladung entschärft ist (West -50, Mitte 24..60, Ost 138)
    const need = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3][S.st];
    const arrived = infs.length ? mx > sx - 14 : true;
    if (!cross && !blown && S.st < STEPS.length - 1 && arrived && nearFoes <= 1 && nearNests === 0 && nDef >= (S.st >= 1 && S.st <= 4 ? [0, 0, 0, 1, 1][S.st] : S.st >= 5 && S.st <= 7 ? 2 : S.st >= 8 ? 3 : 0) && g.time > 12) { S.st++; S.log.push(Math.round(g.time) + ' Etappe ' + S.st + ' x=' + STEPS[S.st] + ' def=' + nDef); }
    if (blown || cross) S.st = Math.max(S.st, cross ? STEPS.length - 1 : S.st);
    const X = STEPS[S.st];
    // Kampftruppe
    for (const u of fight) {
      const isT = u.type.vehicle;
      let near = null, nd = (isT ? 70 : 52) ** 2;
      const atw = u.type.infantry && u.weapons.some((w) => w.def.at);
      for (const e of vis) { if (atw && !e.type.vehicle && vis.some((q) => q.type.vehicle)) continue; const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
      const k = near ? 'e' + near.id : 's' + S.st;
      if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
      const px = isT ? X - 16 : X;
      if (near) cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true });
      else cmd({ t: 'move', ids: [u.id], x: Math.max(-140, px) + (u.id % 4 - 1.5) * 3, z: -6 + ((u.id >> 1) % 7 - 3) * 4.2, attackMove: true });
    }
    // Pioniere: Ladung entschärfen, sobald kein Feind in 24 m; sonst hinter der Gruppe warten; bei gesprengter Brücke Ponton
    const nextCh = CH.find((c, i) => i >= nDef && !blown) || null;
    const pend = [0, 1, 2].filter((i) => i >= nDef);
    for (const [i, u] of eng.entries()) {
      if (blown && bridge) { const k = 'pb'; if (S['l' + u.id] !== k) { S['l' + u.id] = k; cmd({ t: 'buildbridge', ids: [u.id], target: bridge.id }); } continue; }
      let c = null;
      for (const q of CH) { const idx = CH.indexOf(q); if (idx >= nDef) { c = q; break; } }
      if (!c) { if (S['l' + u.id] !== 'x') { S['l' + u.id] = 'x'; cmd({ t: 'move', ids: [u.id], x: 190, z: 10 }); } continue; }
      const foes = vis.filter((e) => !e.type.structure && (e.pos.x - c[0]) ** 2 + (e.pos.z - c[1]) ** 2 < 26 * 26).length;
      const nests = vis.filter((e) => e.type.structure && (e.pos.x - c[0]) ** 2 + (e.pos.z - c[1]) ** 2 < 30 * 30).length;
      const ok = foes === 0 && nests === 0 && mx > c[0] - 30;
      const k = ok ? 'c' + c[2] : 'w' + Math.round(X / 20);
      if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
      if (ok) cmd({ t: 'move', ids: [u.id], x: c[0] + (i % 3) * 2, z: c[1] });
      else cmd({ t: 'move', ids: [u.id], x: Math.max(-136, mx - 18) + (i % 3) * 2, z: -6 + (i % 2) * 5 });
    }
    // Mörsertrupp/Bergepanzer bleiben hinten; Mörser auf sichtbare Nester
    for (const u of mine) if (u.weapons.some((w) => w.def.indirect) && (!S['m' + u.id] || g.time - S['m' + u.id] > 15)) {
      let t = null, td = 1e9; for (const e of vis) { const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d > 45 * 45 && d < td && !mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 14 * 14)) { td = d; t = e; } }
      if (t) { S['m' + u.id] = g.time; cmd({ t: 'attack', ids: [u.id], target: t.id }); }
    }
    // Fähigkeiten: Rauch vor den Ostturm, Artillerie/Jabo auf Nester und Ansammlungen
    if (pl && vis.length && (!S.ab || g.time - S.ab > 9)) {
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /smoke|recon|para/.test(a.id)) continue;
        let best = null, bs = 2.2;
        for (const e of vis) { let s = e.type.structure ? 2.6 : e.type.vehicle ? 3 : 1; for (const f of vis) if (f !== e && (f.pos.x - e.pos.x) ** 2 + (f.pos.z - e.pos.z) ** 2 < 225) s++; if (s <= bs || mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 36 * 36)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.ab = g.time; S.log.push(Math.round(g.time) + ' ' + a.id); break; }
      }
    }
    if (g.time % 45 < 3) S.log.push(Math.round(g.time) + ' st' + S.st + ' mx=' + Math.round(mx) + ' fight' + fight.length + ' eng' + eng.length + ' def' + nDef + ' vis' + vis.length + ' ' + g.objectives.map((o) => o.id + ':' + o.state + (o.hidden ? 'h' : '')).join(' '));
  },
  fin(g) { return { inf: g.units.filter((u) => u.alive && u.owner === g.localPlayerId && u.type.infantry).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

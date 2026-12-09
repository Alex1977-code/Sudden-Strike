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
      const slot = (S.slot = S.slot || {})[u.id] ?? (S.slot[u.id] = (S.ns = (S.ns || 0) + 1));
      if (u.type.engineer) {
        // Sapper: warten abseits, bis Nebel auf dem Gegenufer liegt (Orne) bzw. der Brückenkopf frei ist (Kanal), dann zur Ladung
        const foes = vis.filter((e) => !e.type.structure && (e.pos.x - b[0]) ** 2 + (e.pos.z - b[1]) ** 2 < 30 * 30).length;
        const smoked = S['sm' + gi] && g.time - S['sm' + gi] > 5 && g.time - S['sm' + gi] < 40;
        const k = dn ? 'hold' : (smoked || foes === 0) && (gi === 'B' ? !!S.smB : true) ? 'bridge' : 'wait';
        const idle = k === 'bridge' && !u.order && Math.hypot(dx, dz) > 6 ? Math.floor(g.time / 6) : ''; // R3: Befehl erneut geben, wenn der Weg zur Ladung ins Leere lief
        if (S['l' + u.id] === k + (u.order ? 1 : 0) + idle) continue; S['l' + u.id] = k + (u.order ? 1 : 0) + idle;
        if (k === 'bridge') cmd({ t: 'move', ids: [u.id], x: b[0] + (u.id % 3) * 2, z: b[1] + 1 });
        else if (k === 'hold') cmd({ t: 'move', ids: [u.id], x: b[0] + (gi === 'A' ? 24 : -26), z: b[1] - 14 - (u.id % 3) * 4 });
        else cmd({ t: 'move', ids: [u.id], x: b[0] + (gi === 'A' ? 34 : -30), z: b[1] - 22 - (u.id % 3) * 4 });
        continue;
      }
      // Kämpfer: lockere Linie (6 m Abstand, gegen Handgranaten), Feinde nur im Nahbereich angreifen (Angriffsbefehl statt Hinlaufen)
      const eng = dn ? 34 : gi === 'B' ? 30 : 40;
      let near = null, nd = eng * eng; for (const e of vis) { if ((gi === 'B' && e.pos.x > 158) || (gi === 'A' && dn && e.pos.x < -52)) continue; const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
      if (u.weapons.some((w) => w.def.at) && u.type.infantry && near && !near.type.vehicle) near = null;
      if (near && near.type.structure && u.type.infantry && !u.weapons.some((w) => w.def.kind === 'grenade')) near = null;
      const k = near ? 'e' + near.id : dn ? 'h' + gi : 'a' + gi;
      if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
      const row = slot % 7 - 3, col = Math.floor(slot / 7) % 3;
      if (near) cmd({ t: 'attack', ids: [u.id], target: near.id });
      else if (gi === 'B') { // Orne: Feuerlinie am Westufer, die Brücke ist das Nadelöhr für jeden Angreifer
        cmd({ t: 'move', ids: [u.id], x: 116 + col * 5, z: row * 6, attackMove: true });
      } else if (dn) { // Kanal halten: Ostufer-Brückenkopf, Front nach Westen
        cmd({ t: 'move', ids: [u.id], x: -16 + col * 6, z: row * 6, attackMove: true });
      } else cmd({ t: 'move', ids: [u.id], x: -10 + col * 6, z: 2 + row * 6, attackMove: true });
    }
    // Nebel: Orne-Gegenufer, sobald die Feuerlinie steht; Kanal, sobald der Ostbrückenkopf leer ist, aber das Westufer noch feuert
    const pl1 = g.playerById(me), smk = pl1?.abilities.find((a) => /smoke/.test(a.id));
    const Bf = mine.filter((u) => grpOf(u) === 'B' && u.type.infantry && !u.type.engineer);
    if (smk && !done.B && !S.smB && g.time > 25 && Bf.filter((u) => u.pos.x < 128 && u.pos.x > 108).length >= 5 && g.abilityAvailable(smk) && g.useAbility(me, smk.id, 162, 2)) { S.smB = S.smOrne = g.time; S['smB'] = g.time; S.log.push(Math.round(g.time) + ' Nebel Orne'); }
    const eastA = vis.filter((e) => !e.type.structure && e.pos.x > -27 && e.pos.x < 10 && Math.abs(e.pos.z) < 40).length;
    if (smk && !done.A && !S.smA && g.time > 40 && eastA === 0 && g.abilityAvailable(smk) && g.useAbility(me, smk.id, -60, 4)) { S.smA = g.time; S.log.push(Math.round(g.time) + ' Nebel Kanal'); }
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
        const early = g.time < 25; // erster Schlag sofort auf die Brückenbesatzung, der zweite bleibt für Panzer und große Ansammlungen
        let best = null, bs = early ? 3.4 : 5.4;
        for (const e of vis) { let s = e.type.structure ? (early ? 5 : 2) : e.type.vehicle ? 6 : 1; for (const f of vis) if (f !== e && (f.pos.x - e.pos.x) ** 2 + (f.pos.z - e.pos.z) ** 2 < 225) s++; if (s <= bs || mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < (e.type.vehicle ? 16 : 30) ** 2)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.ab = g.time; S.log.push(Math.round(g.time) + ' ' + a.id + ' -> ' + best.type.key); break; }
      }
    }
    if (g.time > 420 && g.time < 490 && g.time % 6 < 3) { const A = mine.filter((u) => grpOf(u) === 'B'); S.log.push(Math.round(g.time) + ' B' + A.length + ' c=' + Math.round(A.reduce((s, u) => s + u.pos.x, 0) / (A.length || 1)) + ',' + Math.round(A.reduce((s, u) => s + u.pos.z, 0) / (A.length || 1)) + ' hp=' + Math.round(A.reduce((s, u) => s + u.hp, 0)) + ' | vis ' + vis.map((e) => e.type.key.replace('ww2_', '') + '@' + Math.round(e.pos.x) + ',' + Math.round(e.pos.z)).join(' ')); }
    if (g.time % 60 < 3) S.log.push('  dbg vis ' + vis.map((e) => e.type.key.replace('ww2_', '') + '@' + Math.round(e.pos.x) + ',' + Math.round(e.pos.z)).join(' ') + ' | eng ' + mine.filter((u) => u.type.engineer).map((u) => grpOf(u) + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ':' + Math.round(u.hp) + ' o=' + JSON.stringify(u.order ? [u.order.type, Math.round(u.order.x ?? 0), Math.round(u.order.z ?? 0)] : null) + ' mv=' + u.moving + ' S=' + S['l' + u.id]).join(' ') + ' | RUnear ' + g.unitsInArea(-40, 0, 14, 'RU').filter((u) => !u.type.structure).map((u) => u.type.key + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z)).join(' '));
    if (g.time % 60 < 3) S.log.push(Math.round(g.time) + ' A' + mine.filter((u) => grpOf(u) === 'A').length + ' B' + mine.filter((u) => grpOf(u) === 'B').length + ' own' + mine.length + ' vis' + vis.length + ' ' + g.objectives.map((o) => o.id + ':' + o.state).join(' '));
  },
  post(g, m, S) { // Diagnose: eigene Verluste nach Schützenart (nur Beobachtung)
    S.kb = {}; g.on('kill', (u, k) => { if (u.side !== g.localSide || u.type.structure) return; const key = (k ? (k.type?.key || '?') : 'none').replace('ww2_', '') + (u.pos.x < 50 ? ':A' : ':B'); S.kb[key] = (S.kb[key] || 0) + 1; if (S.log.length < 400) S.log.push('K ' + Math.round(g.time) + ' ' + u.type.key.replace('ww2_uk_', '') + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ' <- ' + key + (k ? '@' + Math.round(k.pos.x) + ',' + Math.round(k.pos.z) : '')); });
  },
  fin(g, S) { S.log.push('KILLERS ' + JSON.stringify(S.kb)); return { inf: g.units.filter((u) => u.alive && u.owner === g.localPlayerId && u.type.infantry).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

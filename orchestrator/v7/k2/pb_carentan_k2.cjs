// R2-L3 Playbook Carentan (ww2-allies:4) – briefing-treu, nur Spielerbefehle: Marktplatz zuerst (dort sitzt ihr Kern), dann Bahnhof,
// dann Hafenviertel. Die Truppe rückt geschlossen in 25-m-Sprüngen vor (Angriffsbewegung, Schützen vorn), Artillerie/Jabo auf erkannte
// Stellungen (Pak/MG-Nester/Häuser mit Besatzung), Mörser auf sichtbare Ziele, Bazookas gegen Fahrzeuge. Nach der Einnahme in der Stadt
// Stellungen beziehen (Platz/Bahnhof), Pak vor, niemand verlässt den Platz.
// K2 (nach K1/K2: größere Sperre um bekannte Schützenminen, Räumpioniere meiden Nachbarfelder): Wie ein Spieler, der sieht, dass seine
// Gruppe steht – rührt sich die Gruppenmitte 40 s lang kaum und ist kein Feind zu sehen, geht jeder Kämpfer in Angriffsbewegung direkt
// auf die aktuelle Zone (vorher blieben kleine Restgruppen in der Sprung-/Wartelogik stehen: Vorderleute warten, die Mitte springt
// auf sich selbst zurück).
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0 && !u.carrier);
    if (!mine.length) return;
    const Z = [[70, 30, 'markt'], [85, 100, 'bahnhof'], [118, -14, 'hafen']];
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.air && e.visibleTo(side) && (!e.type.structure || e.weapons.length));
    const capt = g.objectives.find((o) => o.id === 'town')?.state === 'done';
    const text = (g.objectives.find((o) => o.id === 'town') || {}).text || '';
    const held = +((text.match(/\((\d)\/3\)/) || [])[1] || 0);
    S.zi = S.zi || 0;
    // aktuelles Etappenziel: erste noch nicht gehaltene Zone (Marktplatz, Bahnhof, Hafen)
    const foesIn = (z, r) => vis.filter((e) => !e.type.structure && (e.pos.x - z[0]) ** 2 + (e.pos.z - z[1]) ** 2 < r * r).length;
    const oursIn = (z, r) => mine.filter((u) => u.type.infantry && (u.pos.x - z[0]) ** 2 + (u.pos.z - z[1]) ** 2 < r * r).length;
    const cs = g.mission?.captured; // Zonenstand der Mission (angezeigt als „n/3“ im Ziel)
    S.zi = 0; while (S.zi < 2 && cs && cs.has(Z[S.zi][2])) S.zi++;
    // E2a (Briefing: „die Reserve schlägt schon zu, wenn wir den Marktplatz haben“): nach der Einnahme des Marktplatzes dort den
    // Gegenstoß der Reserve abwarten und abwehren (bis das Sturmgeschütz erledigt ist, höchstens 170 s), erst dann weiter
    if (cs && cs.has('markt') && !S.mktT) { S.mktT = g.time; S.log.push(Math.round(g.time) + ' Marktplatz genommen – Gegenstoß abwarten'); }
    const stugDead = (g.mission?.stugs || 0) >= 1;
    if (S.mktT && !S.mktDone && (stugDead || g.time - S.mktT > 170)) { S.mktDone = 1; S.log.push(Math.round(g.time) + ' weiter (Sturmgeschütz ' + (stugDead ? 'erledigt' : 'nicht gesehen') + ')'); }
    if (S.mktT && !S.mktDone && S.holdMkt) S.zi = 0; // (Test: Halten am Platz unter Mörserfeuer kostete mehr, als es brachte – abgeschaltet)
    const T = Z[Math.min(S.zi, 2)];
    const fight = mine.filter((u) => u.weapons.length && !u.type.engineer && !u.weapons.some((w) => w.def.indirect) && !u.type.supply);
    const inf = fight.filter((u) => u.type.infantry);
    const med = (arr, k) => { const v = arr.map((u) => u.pos[k]).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0; };
    const mx = med(inf.length ? inf : fight, 'x'), mz = med(inf.length ? inf : fight, 'z');
    const pl = g.playerById(me);
    const arty = pl && pl.abilities.filter((a) => /artillery|airstrike/.test(a.id));
    const shells = arty ? arty.reduce((a, q) => a + (q.charges || 0), 0) : 0;
    const dx = T[0] - mx, dz = T[1] - mz, L = Math.hypot(dx, dz) || 1;
    if (!S.pm || Math.hypot(mx - S.pm[0], mz - S.pm[1]) > 6 || S.pm[3] !== S.zi) S.pm = [mx, mz, g.time, S.zi];
    const stuck = !capt && g.time - S.pm[2] > 40 && !vis.length;
    if (stuck && !S.stuckLog) { S.stuckLog = 1; S.log.push(Math.round(g.time) + ' K2: Gruppe steht – direkt auf ' + T[2]); }
    if (!stuck) S.stuckLog = 0;
    // Feuerschlag vor dem Sturm: ab 62 m vor der Zone halten und die erkannten Stellungen beschießen, solange Schuss da ist
    const zoneFoes = vis.filter((e) => (e.pos.x - T[0]) ** 2 + (e.pos.z - T[1]) ** 2 < 40 * 40).length;
    const holdFire = !capt && shells > 0 && L < 75 && L > 40 && zoneFoes >= 2 && (S.hw = (S.hw || 0) + 3) < 90;
    const step = holdFire ? 0 : Math.min(L, 26);
    const wx = mx + dx / L * step, wz = mz + dz / L * step;                    // Sprungziel der Gruppe
    if (capt) { // Stadt genommen: Platz (50 %), Bahnhof (30 %), Hafen (20 %) besetzen und halten; Kampf nur im Umkreis der Stellung
      const HZ = [Z[0], Z[0], Z[0], Z[1], Z[1], Z[2]];
      for (const u of fight) {
        const hz = HZ[u.id % HZ.length];
        let near = null, nd = 52 * 52; for (const e of vis) { const d = (e.pos.x - hz[0]) ** 2 + (e.pos.z - hz[1]) ** 2; if (d < nd) { nd = d; near = e; } }
        if (u.weapons.some((w) => w.def.at) && u.type.infantry && near && !near.type.vehicle) near = null;
        const k = near ? 'H' + near.id : 'P' + hz[2];
        if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
        if (near) cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true });
        else cmd({ t: 'move', ids: [u.id], x: hz[0] + (u.id % 7 - 3) * 5, z: hz[1] + ((u.id >> 2) % 7 - 3) * 5, attackMove: true });
      }
      fight.length = 0;
    }
    // Besetzte Häuser in der Zone: Granaten/Beschuss auf das Haus (die Besatzung ist von außen nicht zu sehen)
    const hhouses = g.units.filter((h) => h.alive && h.type.key === 'house' && h.occupants?.length && h.garrisonSide !== side && (h.pos.x - T[0]) ** 2 + (h.pos.z - T[1]) ** 2 < 38 * 38);
    for (const u of fight) {
      const vehicleFoe = (e) => e.type.vehicle;
      let near = null, nd = 48 * 48;
      for (const e of vis) { if (e.type.structure && u.type.infantry) continue; if (u.weapons.some((w) => w.def.at && !w.def.soft) && !vehicleFoe(e) && u.type.infantry && vis.some(vehicleFoe)) continue; const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
      if (!near && hhouses.length && u.type.infantry && L < 40) {
        let h = null, hd = 1e9; for (const q of hhouses) { const d = (q.pos.x - u.pos.x) ** 2 + (q.pos.z - u.pos.z) ** 2; if (d < hd) { hd = d; h = q; } }
        const k2 = 'hs' + h.id; if (S['l' + u.id] !== k2 || !u.order) { S['l' + u.id] = k2; cmd({ t: 'attack', ids: [u.id], target: h.id }); }
        continue;
      }
      if (stuck && !near) { const k3 = 'S' + S.zi; if (S['l' + u.id] !== k3 || !u.order) { S['l' + u.id] = k3; cmd({ t: 'move', ids: [u.id], x: T[0] + (u.id % 5 - 2) * 5, z: T[1] + ((u.id >> 2) % 5 - 2) * 5, attackMove: true }); } continue; }
      const lag = (u.pos.x - mx) * dx / L + (u.pos.z - mz) * dz / L;           // Vorsprung gegenüber der Gruppenmitte
      const k = near ? 'e' + near.id : lag > 14 ? 'w' + Math.round(u.pos.x / 8) + ',' + Math.round(u.pos.z / 8) : 'j' + Math.round(wx / 8) + ',' + Math.round(wz / 8);
      if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
      if (near) cmd({ t: 'attack', ids: [u.id], target: near.id }) // E2a: Angriffsbefehl statt Hinlaufen (kein Klumpen am Feind – Handgranaten);
      else if (lag > 14) cmd({ t: 'move', ids: [u.id], x: u.pos.x, z: u.pos.z });
      else cmd({ t: 'move', ids: [u.id], x: wx + (u.id % 6 - 2.5) * 6.5 - ((u.id >> 3) % 3) * 5 * dx / L, z: wz + ((u.id >> 1) % 6 - 2.5) * 6.5 - ((u.id >> 3) % 3) * 5 * dz / L, attackMove: true });
    }
    // Pioniere/Sanitäter/Offizier folgen 12 m hinter der Gruppe
    for (const u of mine) if (u.type.engineer || u.type.medic || u.type.officer) {
      const k = 'f' + Math.round(wx / 12) + ',' + Math.round(wz / 12);
      if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
      cmd({ t: 'move', ids: [u.id], x: mx - dx / L * 10 + (u.id % 3) * 2, z: mz - dz / L * 10 });
    }
    // Mörser: auf nächste sichtbare Stellung
    for (const u of mine) if (u.weapons.some((w) => w.def.indirect) && (!S['m' + u.id] || g.time - S['m' + u.id] > 15)) {
      let t = null, td = 1e9; for (const e of vis) { const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d > 45 * 45 && d < td && !mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 14 * 14)) { td = d; t = e; } }
      if (t) { S['m' + u.id] = g.time; cmd({ t: 'attack', ids: [u.id], target: t.id }); }
    }
    // Fähigkeiten: Artillerie/Jabo auf Stellungen (nicht nahe eigener Truppen)
    if (pl && vis.length && g.time > 20 && (!S.ab || g.time - S.ab > 7)) {
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /smoke|recon|para/.test(a.id)) continue;
        let best = null, bs = 2.2;
        for (const e of vis) { let s = e.type.structure ? 2.5 : e.type.vehicle ? 3 : 1; for (const f of vis) if (f !== e && (f.pos.x - e.pos.x) ** 2 + (f.pos.z - e.pos.z) ** 2 < 225) s++; if (s <= bs || mine.some((m) => (m.pos.x - e.pos.x) ** 2 + (m.pos.z - e.pos.z) ** 2 < 36 * 36)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.ab = g.time; S.log.push(Math.round(g.time) + ' ' + a.id); break; }
      }
    }
    if (g.time > 200 && g.time < 206) for (const z of [[70, 30, 34, 'markt'], [85, 107, 30, 'bahnhof'], [118, -14, 30, 'hafen']]) S.log.push('ZONE ' + z[3] + ' foes ' + g.unitsInArea(z[0], z[1], z[2], 'RU').filter((u) => !u.type.structure && !u.type.air).map((u) => u.type.key.replace('ww2_', '') + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + (u.garrison ? 'G' : '')).join(' ') + ' ours ' + g.unitsInArea(z[0], z[1], z[2], 'UA').filter((u) => !u.type.structure).length);
    if (g.time > 40 && g.time < 70 && g.time % 9 < 3) S.log.push('DBG w=' + Math.round(wx) + ',' + Math.round(wz) + ' L=' + Math.round(L) + ' hold=' + holdFire + ' ' + fight.slice(0, 8).map((u) => Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + (u.order ? '>' + Math.round(u.order.x ?? u.order.tx ?? -999) + ',' + Math.round(u.order.z ?? u.order.tz ?? -999) : '-') + (u.moving ? 'm' : '') + ':' + (S['l' + u.id] || '')).join(' '));
    if (g.time % 45 < 3) S.log.push(Math.round(g.time) + ' zi' + S.zi + ' fight' + fight.length + ' m=' + Math.round(mx) + ',' + Math.round(mz) + ' vis' + vis.length + ' ' + g.objectives.map((o) => o.id + ':' + o.state).join(' ') + ' ' + text.slice(-18));
  },
  post(g, m, S) { // Diagnose: eigene Verluste mit Zeit/Ort/Schütze (nur Beobachtung)
    S.kb = {}; g.on('kill', (u, k) => { if (u.side !== g.localSide || u.type.structure || u.tags?.has('pris')) return; const key = (k ? (k.type?.key || '?') : 'none').replace('ww2_', ''); S.kb[key] = (S.kb[key] || 0) + 1; if (S.log.length < 400) S.log.push('K ' + Math.round(g.time) + ' ' + u.type.key.replace(/ww2_(uk|us)_/, '') + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ' <- ' + key + (k ? '@' + Math.round(k.pos.x) + ',' + Math.round(k.pos.z) : '')); });
  },
  fin(g, S) { S.log.push('KILLERS ' + JSON.stringify(S.kb)); return { inf: g.units.filter((u) => u.alive && u.owner === g.localPlayerId && u.type.infantry).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

// C1 Playbook „Charkow“ (ww2-axis:3) – nur Spielerbefehle über game.command / useAbility.
// Briefing-treu: „Pioniere vor, Infanterie räumt Haus um Haus, die Panzer folgen auf den Straßen“; „die Lopan-Brücke wird vermutlich
// auch gesprengt“ -> ein Pionier begleitet die Spitze zur Brücke und geht beim Anmarsch an die Brückenmitte (kappt die Zündleitung).
// Reihenfolge Platz -> Brücke -> Bahnhof. Jeder genommene Punkt behält eine Besatzung aus Infanterie UND Panzern (Panzer stehen auf
// der Straße im Punkt); die Marschkompanie besetzt den Platz. Vor Ablauf der Haltezeit werden die Besatzungen aufgefüllt.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && u.type.speed > 0);
    if (!mine.length) return;
    const t = g.time, d2 = (a, b, x, z) => (a - x) ** 2 + (b - z) ** 2;
    const P = S.P = Object.assign({ need: { sq: [2, 2], br: [2, 2], st: [3, 2] }, refill: 640, holdAll: 560, lateHold: 1, engBr: 1, infR: 26, vehR: 42, follow: 22, lead: -6, stageMax: 60 }, S.P || {});
    const Z = { sq: [-120, 16, 30], br: [10, -6, 22], st: [64, 168, 30] };
    // Haltepunkte je Punkt (Infanterie in Deckung am Rand, Panzer auf der Straße im Punkt)
    const HP = { sq: { inf: [[-112, 4], [-128, 28], [-108, 26], [-132, 6], [-120, 34], [-104, 14], [-136, 18], [-118, 0]], veh: [[-110, 14], [-126, 12]] },
      br: { inf: [[-6, -14], [-6, 2], [-2, -18], [-10, -6], [-2, 6], [-12, -14], [-12, 2], [-4, -6]], veh: [[-4, -10], [-6, -2]] },
      st: { inf: [[56, 158], [72, 158], [50, 172], [64, 156], [78, 170], [46, 162], [60, 176], [70, 178]], veh: [[54, 150], [70, 150], [62, 146]] } };
    const order = ['sq', 'br', 'st'];
    const key = (u) => String(u.type.key || '');
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.air && e.visibleTo(side) && !(e.type.structure && !e.weapons?.length));
    if (!S.hold) {
      S.hold = {}; S.kp = []; S.orig = {}; for (const u of mine) S.orig[u.id] = 1; S.t0 = t;
      g.on('kill', (u, k) => { if (u.side === side) S.kp.push(Math.round(g.time) + ':' + String(u.type.key || u.type.name).replace('ww2_', '').slice(0, 9) + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + '<' + (k ? (k.type ? String(k.type.key || k.type.name).replace('ww2_', '') : (k.name || k.weapon || typeof k)) : '?')); });
    }
    const open = order.filter((k) => g.objState(k) !== 'done');
    const cur = open[0];
    const eng = mine.filter((u) => u.type.engineer), mor = mine.filter((u) => /mortar/.test(key(u)));
    const isInf = (u) => u.type.infantry && !u.type.engineer && !/mortar/.test(key(u));
    const tank = (u) => u.type.vehicle && !/sdkfz251/.test(key(u));
    // Besatzungen: genommener Punkt behält need[k] = [Infanterie, Panzer]; Marschkompanie (später eingetroffen) bleibt am Platz
    const late = mine.filter((u) => !S.orig[u.id] && u.type.infantry);
    const refill = t - S.t0 > P.refill || (P.holdAll && !order.some((k) => g.objState(k) !== 'done') && t - S.t0 > P.holdAll);
    const taken = (id) => Object.values(S.hold).some((a) => a.includes(id));
    for (const k of order) {
      if (g.objState(k) !== 'done') continue;
      if (P.lateHold && !refill) continue;
      S.hold[k] = (S.hold[k] || []).filter((id) => mine.some((u) => u.id === id));
      const z = Z[k], [ni, nv] = P.need[k];
      const hv = S.hold[k].filter((id) => tank(g.unitById(id))).length, hi = S.hold[k].length - hv;
      const pick = (want, f, n) => {
        if (n <= 0) return;
        const cand = mine.filter((u) => f(u) && !taken(u.id)).sort((a, b) => d2(a.pos.x, a.pos.z, z[0], z[1]) - d2(b.pos.x, b.pos.z, z[0], z[1]));
        for (const u of cand.slice(0, n)) if (refill || d2(u.pos.x, u.pos.z, z[0], z[1]) < 90 * 90 || (k === 'sq' && late.includes(u))) S.hold[k].push(u.id);
      };
      if (k === 'sq' && !P.lateHold) pick('i', (u) => late.includes(u), 99);
      pick('i', isInf, ni + (refill ? 1 : 0) - hi);
      pick('v', tank, nv - hv);
    }
    const holder = new Map(); for (const k of order) (S.hold[k] || []).forEach((id) => holder.set(id, k));
    const go = (u, kk, x, z, am = true) => { if (S['l' + u.id] === kk && u.order) return; S['l' + u.id] = kk; cmd({ t: 'move', ids: [u.id], x, z, attackMove: am }); };
    const att = (u, e) => { if (S['l' + u.id] === 'a' + e.id && u.order) return; S['l' + u.id] = 'a' + e.id; cmd({ t: 'attack', ids: [u.id], target: e.id }); };
    const nearest = (u, list, r) => { let b = null, bd = r * r; for (const e of list) { const d = d2(e.pos.x, e.pos.z, u.pos.x, u.pos.z); if (d < bd) { bd = d; b = e; } } return b; };
    const inf = mine.filter((u) => isInf(u) && !holder.has(u.id));
    const ix = inf.length ? inf.reduce((s, u) => s + u.pos.x, 0) / inf.length : 0, iz = inf.length ? inf.reduce((s, u) => s + u.pos.z, 0) / inf.length : 0;
    // Draht vor dem Platz (x≈-176): Pioniere schneiden eine Gasse bei z≈1 (abseits des Minenfelds auf dem Prospekt), alle anderen warten davor
    const wireLeft = g.units.some((m) => m.alive && m.type.structure && m.side !== side && m.type.build?.blocksInfantry && Math.hypot(m.pos.x + 176, m.pos.z - 1) < 6);
    const prep = cur === 'sq' && wireLeft && t < S.t0 + 160;
    if (prep !== S.prep) { S.prep = prep; S.log.push(Math.round(t) + ' Drahtgasse ' + prep); }
    const T = cur ? Z[cur] : Z.st;
    const brd = Math.hypot(ix - 11, iz + 6);
    const ST_ = { sq: [[-168, -12], [-168, 44]], br: [[-48, -34], [-48, 22]], st: [[4, 112], [36, 100]] };
    const AS_ = { sq: [[-124, -6], [-116, 38]], br: [[-6, -20], [-4, 8]], st: [[46, 148], [66, 182]] };
    S.ph = S.ph || {};
    if (cur && !prep) {
      if (!S.ph[cur]) { S.ph[cur] = 'stage'; S.pt = t; S.log.push(Math.round(t) + ' Bereitstellung ' + cur); }
      if (S.ph[cur] === 'stage') {
        const L = ST_[cur], n = Math.max(2, inf.length);
        const at = inf.filter((u, i) => { const f = i / (n - 1); return d2(u.pos.x, u.pos.z, L[0][0] + (L[1][0] - L[0][0]) * f, L[0][1] + (L[1][1] - L[0][1]) * f) < 15 * 15; }).length;
        if (at >= inf.length * 0.7 || t - S.pt > P.stageMax) { S.ph[cur] = 'assault'; S.log.push(Math.round(t) + ' Sturm ' + cur + ' (' + at + '/' + inf.length + ')'); }
      }
    }
    for (const u of mine) {
      const h = holder.get(u.id);
      if (prep) {
        if (u.type.engineer) { go(u, 'wire', -177.5, 1 + (u.id % 3) * 0.8, false); continue; }
        if (u.pos.x < -205 || u.pos.x > -150) go(u, 'wait' + (u.id % 5), -205 - (u.id % 4) * 3, -6 + (u.id % 7) * 3, false);
        continue;
      }
      if (h) {
        const hp = HP[h], idx = S.hold[h].indexOf(u.id), list = tank(u) ? hp.veh : hp.inf, p = list[idx % list.length];
        const e = nearest(u, vis, tank(u) ? 45 : 26);
        if (e && tank(u) && (e.type.vehicle || e.type.gun)) { att(u, e); continue; }
        go(u, 'h' + h + idx, p[0], p[1]); continue;
      }
      // Pioniere: hinter der Infanterie; zur Brücke: einer an die Brückenmitte, sobald die Spitze näher als 110 m ist
      if (u.type.engineer) {
        const i = eng.indexOf(u);
        if (cur === 'br' && i < P.engBr && brd < 110) { go(u, 'brmid', 2, -6, false); continue; }
        if (cur === 'br' && i < P.engBr && S.lbr === 'brmid') continue;
        const x = ix - 18 - i * 3, z = iz + (i - 1) * 4; go(u, 'eg' + Math.round(x / 10) + ',' + Math.round(z / 10), x, z, false); continue;
      }
      if (tank(u) || !u.type.infantry) {
        const e = nearest(u, vis.filter((e) => e.type.vehicle || e.type.gun || e.type.structure), P.vehR) || nearest(u, vis, 30);
        if (e) { att(u, e); continue; }
        if (!cur) { const list = HP.st.veh, j = u.id % list.length; go(u, 'st' + j, list[j][0] + ((u.id >> 3) % 3) * 4, list[j][1] - 4); continue; }
        // Fahrzeuge folgen der Infanterie in 25 m Abstand (Richtung Ziel)
        const bx = inf.length >= 3 ? ix : u.pos.x, bz = inf.length >= 3 ? iz : u.pos.z;
        const FO = S.ph[cur] === 'assault' ? P.lead : P.follow;
        const dx = T[0] - bx, dz = T[1] - bz, L = Math.hypot(dx, dz) || 1, st = inf.length >= 3 ? Math.min(L, FO) : Math.min(L, 30);
        const x = bx + (inf.length >= 3 ? -dx / L * FO : dx / L * st), z = bz + (inf.length >= 3 ? -dz / L * FO : dz / L * st) + ((u.id % 5) - 2) * 5;
        go(u, 'v' + Math.round(x / 12) + ',' + Math.round(z / 12), x, z); continue;
      }
      // Infanterie: erst Bereitstellung (breit gestaffelt), dann Sturm auf eine breite Linie im Ziel
      const ph = S.ph[cur || 'st'] || 'stage', L = (ph === 'stage' ? ST_[cur || 'st'] : AS_[cur || 'st']);
      const i = inf.indexOf(u), n = Math.max(2, inf.length), f = i / (n - 1);
      const x = L[0][0] + (L[1][0] - L[0][0]) * f + (i % 2) * 4, z = L[0][1] + (L[1][1] - L[0][1]) * f;
      const e = nearest(u, vis, P.infR); if (e && ph !== 'stage') { go(u, 'e' + e.id, e.pos.x, e.pos.z); continue; }
      go(u, ph + (cur || 'st') + i + ':' + n, x, z);
    }
    S.lbr = eng[0] ? S['l' + eng[0].id] : null;
    const pl = g.playerById(me);
    if (pl && vis.length && (!S.ab || t - S.ab > 8)) {
      S.ab = t;
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /smoke/.test(a.id)) continue;
        let best = null, bs = 2.5;
        for (const e of vis) { let s = 0; for (const f of vis) if (d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 225) s++; if (s <= bs || mine.some((m) => d2(m.pos.x, m.pos.z, e.pos.x, e.pos.z) < 30 * 30)) continue; bs = s; best = e; }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) { S.log.push(Math.round(t) + ' Fähigkeit ' + a.id); break; }
      }
    }
    const b = g.mapobj?.nearestBridge(11, -6, 40);
    if (b && b.state !== S.bst) { S.log.push(Math.round(t) + ' Brücke ' + b.state); S.bst = b.state; }
    if (t > 560 && t % 30 < 3) S.log.push(Math.round(t) + ' zones ' + [[-120, 16, 30, 34], [10, -6, 24, 28], [64, 168, 30, 34]].map(([x, z, r, er]) => 'own' + mine.filter((u) => d2(u.pos.x, u.pos.z, x, z) < r * r).length + '/foe' + g.units.filter((e) => e.alive && e.side === 'RU' && !e.type.structure && !e.type.air && d2(e.pos.x, e.pos.z, x, z) < er * er).length).join(' ') + ' hold ' + order.map((k) => k + (S.hold[k] || []).length).join(','));
    if (t % 60 < 3) S.log.push(Math.round(t) + ' eigene ' + mine.length + ' (inf ' + inf.length + ', Pz ' + mine.filter(tank).length + ', Pi ' + eng.length + ') · ' + g.objectives.map((o) => o.id + ':' + o.state).join(' '));
  },
  fin(g, S) { return { kp: S.kp && S.kp.join(' '), own: g.units.filter((u) => u.alive && u.owner === g.localPlayerId).length, lost: g.playerById(g.localPlayerId)?.stats.lost }; },
};

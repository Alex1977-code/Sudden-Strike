// V7-A1 Playbook Adlerhorst (ww2-allies:9), Normal (läuft auch auf Leicht) – briefing-treu, nur Spielerbefehle (game.command / useAbility).
// Idee (Briefing: „Wachen umgehen – leise“, „Scharfschützen räumen Einzelposten“; Einheitentext Offizier: „im Stand nach 2 s Fernglas“):
//  • Der Offizier führt in Sprüngen von 24 m, hält an und sucht mit dem Fernglas (nachts ~60–80 m; bloßes Auge der Wachen ~20 m).
//  • Was er aufklärt, schalten die Scharfschützen aus 44 m aus. Bren und Schützen bilden beim Offizier eine lockere Linie (6 m Abstand)
//    und schießen nur auf das, was in ihre Schussweite kommt; Sten-Schützen, Pioniere und Sanitäter bleiben dahinter.
//  • Der Passweg (MG-Posten und Scharfschütze laut Aufklärungsnachtrag) wird gemieden: Anmarsch durch den Wald und im Bogen von Osten
//    auf den Grat. Reihenfolge: Radar/Flak → Prüfstand → Archiv → Lager; Rückweg westlich am Passweg vorbei (dort sperrt die Reserve).
//  • Flak: erst wenn keine Infanterie mehr zu sehen ist, und nur mit den Bren aus 28 m (die Scharfschützen sparen Munition).
//    Radar und MG-Nest am Lager: je ein Pionier mit Ladung. Prüfstand: Pionier legt die Ladung und geht zurück.
//  • Archiv: ein Mann in den Zielkreis; verrät sich die Besatzung des Verwaltungsbaus durch Feuer (oder schließt das Ziel nicht ab),
//    werfen vier Mann Handgranaten ins Gebäude.
//  • Lager: Sind laut Zieltext noch Wachen übrig, aber keine zu sehen, wechselt der Offizier den Beobachtungspunkt (Osten → Gasse
//    zwischen den Drahtsperren → Westseite). Minen (Briefing): ab dem Archiv geht ein Pionier voraus, die verminte Gasse wird nicht betreten.
//  • Rückweg: Nebel, Befreite werden hinter den Offizier befohlen; gewartet wird auf die zehn nächsten.
// Wissen: nur sichtbare Gegner (visibleTo), erkundete Bauwerke, Kartenmarker, Zieltexte, Meldungen (Ladung scharf), feuernde Gebäude
// (wie knownHostile im Spiel). g.mission.alarm/engaged werden nur fürs Protokoll gelesen. Kein Eingriff in die Simulation.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, T = g.time, cmd = (c) => g.command(me, c);
    const team = g.units.filter((u) => u.alive && u.owner === me && u.tags.has('team'));
    if (!team.length) return;
    S.k = S.k || {}; S.kt = S.kt || {}; S.mem = S.mem || {}; S.hot = S.hot || {}; S.ph = S.ph || 0; S.wi = S.wi || 0;
    const is = (u, re) => re.test(u.type.key);
    const off = team.find((u) => u.type.officer);
    const snip = team.filter((u) => is(u, /sniper/)), bren = team.filter((u) => is(u, /bren/)), rifl = team.filter((u) => is(u, /uk_rifle/));
    const sten = team.filter((u) => is(u, /sten/)), sap = team.filter((u) => u.type.engineer), med = team.filter((u) => u.type.medic);
    const lead = off || snip[0] || bren[0] || team[0];
    const shooters = [...snip, ...bren, ...rifl];
    const ob = (id) => g.objState(id);
    const dP = (u, p) => Math.hypot(u.pos.x - p[0], u.pos.z - p[1]);
    const mark = (re) => { const m = (g.mission.markers || []).find((q) => re.test(q.label)); return [m.x, m.z]; };
    const RAD = mark(/Radar/), STAND = mark(/Raketen/), ARCH = mark(/Archiv/), CAMP = mark(/lager/i), EXIT = mark(/Ausgang/);
    const log = (s) => { if (S.log.length < 600) S.log.push(Math.round(T) + ' ' + s); };
    // ---- Befehle ohne Wiederholung ----
    const mv = (u, x, z, tag = '') => {
      const key = 'm' + Math.round(x) + ',' + Math.round(z) + tag, at = Math.hypot(u.pos.x - x, u.pos.z - z) < 2.5;
      if (S.k[u.id] === key && (u.moving || at || T - (S.kt[u.id] || 0) < 4)) return;
      S.k[u.id] = key; S.kt[u.id] = T; if (!at) cmd({ t: 'move', ids: [u.id], x, z });
    };
    const atk = (u, e) => { const key = 'a' + e.id; if (S.k[u.id] === key && u.order && u.order.type === 'attack') return; S.k[u.id] = key; S.kt[u.id] = T; cmd({ t: 'attack', ids: [u.id], target: e.id }); };
    const look = (x, z) => { if (off) cmd({ t: 'binoculars', ids: [off.id], x, z }); };
    // ---- Lagebild ----
    const foes = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.air && !e.type.structure && !e.garrison && e.visibleTo(side));
    for (const id in S.mem) { const e = g.unitById(+id); if (!e || !e.alive || T - S.mem[id].t > 25) delete S.mem[id]; }
    for (const h of g.units) if (h.alive && h.type.key === 'house' && h.occupants && h.occupants.length && h.garrisonSide !== side && T - (h.revealT == null ? -99 : h.revealT) < 5) { if (!S.hot[h.id]) log('Gebäude feindlich besetzt @' + Math.round(h.pos.x) + ',' + Math.round(h.pos.z)); S.hot[h.id] = T; }
    const PH = ['radar', 'stand', 'docs', 'camp', 'exit'];
    if (PH[S.ph] === 'camp') S.exE = lead.pos.x > 12 ? 1 : 0; // Rückweg durch das Lager (Ostlücke → Westlücke), nie durch die verminte Gasse nördlich davon
    const ROUTE = {
      radar: [[-160, 196], [-110, 180], [-60, 160], [-20, 130], [20, 96], [60, 70], [110, 50], [160, 30], [196, 0], [208, -45], [202, -92], ...(S.w2 ? [[168, -100]] : [])],
      stand: [[198, -74]],
      docs: [[150, -98], [110, -103], [74, -90]],
      camp: [[52, -86], [40, -104], [34, -114], ...(S.cwI >= 1 ? [[24, -88]] : []), ...(S.cwI >= 2 ? [[30, -100], [22, -112], [-10, -123], [-44, -113]] : [])], // Lager von Osten einsehen, dann die Gasse zwischen den Drahtsperren, dann durch das Lager zur Westseite
      exit: [...(S.exE ? [[26, -112], [-10, -122]] : []), [-50, -108], [-76, -60], [-106, -10], [-140, 10], [-172, 62], [-190, 120], [EXIT[0], EXIT[1]]], // westlich am Passweg vorbei (dort sperrt die Reserve)
    };
    const GOAL = { radar: RAD, stand: STAND, docs: ARCH, camp: CAMP, exit: EXIT };
    const DONE = { radar: () => ob('ofa') === 'done', stand: () => ob('stand') === 'done', docs: () => ob('docs') === 'done', camp: () => ob('free') === 'done', exit: () => false };
    if (DONE[PH[S.ph]]() && S.ph < PH.length - 1) { S.ph++; S.wi = 0; S.os = 'go'; S.tp = null; S.act = null; S.clearT = T; log('Phase ' + PH[S.ph] + ' team' + team.length); }
    const ph = PH[S.ph], R = ROUTE[ph], goal = GOAL[ph], exiting = ph === 'exit';
    if (S.wi < R.length - 1 && dP(lead, R[S.wi]) < 8) S.wi++;
    const wp = R[S.wi], atWatch = S.wi === R.length - 1 && dP(lead, wp) < 4.5;
    // ---- Ziele für den Feuerkampf: zuerst Infanterie; Geschütze (Flak) erst, wenn am Beobachtungspunkt eine Weile keine Infanterie mehr zu sehen war ----
    const exitingNow = PH[S.ph] === 'exit'; // auf dem Rückweg kein Gefecht mit fernen, stehenden Posten suchen
    const near = (e) => { const dl = dP(lead, [e.pos.x, e.pos.z]); return exitingNow ? dl < 42 || (e.moving && dl < 68) || team.some((u) => Math.hypot(u.pos.x - e.pos.x, u.pos.z - e.pos.z) < 30) : dl < 68 || team.some((u) => Math.hypot(u.pos.x - e.pos.x, u.pos.z - e.pos.z) < 40); };
    const inf = foes.filter((e) => e.type.infantry && near(e));
    if (inf.length) S.lastInfT = T;
    const atW0 = S.wi === R.length - 1 && dP(lead, R[S.wi]) < 4.5;
    const infQuiet = T - (S.lastInfT || -99) > 6 && atW0 && (S.cycles || 0) >= 1;
    const guns = infQuiet ? foes.filter((e) => !e.type.infantry && dP(lead, [e.pos.x, e.pos.z]) < 88) : [];
    const targets = inf.length ? inf : guns;
    for (const e of targets) S.mem[e.id] = { x: e.pos.x, z: e.pos.z, t: T, inf: !!e.type.infantry };
    const memNear = Object.values(S.mem).filter((m) => T - m.t < 5 && (m.inf || infQuiet));
    if (targets.length || memNear.length) { S.lastFoeT = T; }
    const fighting = targets.length > 0 || (memNear.length > 0 && S.os === 'fight');
    // ---- Offizier: Sprung – Halt – Fernglas ----
    const B = exiting ? 38 : 24;
    const dirTo = (p) => { const dx = p[0] - lead.pos.x, dz = p[1] - lead.pos.z, l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l, l]; };
    S.os = S.os || 'go';
    if (fighting) {
      if (S.os !== 'fight') { S.os = 'fight'; log('Feind aufgeklärt: ' + targets.map((e) => e.type.key.replace('ww2_', '') + '@' + Math.round(e.pos.x) + ',' + Math.round(e.pos.z)).join(' ')); }
      const src = targets.length ? targets.map((e) => [e.pos.x, e.pos.z]) : memNear.map((m) => [m.x, m.z]);
      src.sort((a, b) => dP(lead, a) - dP(lead, b));
      look(src[0][0], src[0][1]);
      if (lead.moving) cmd({ t: 'stop', ids: [lead.id] });
      S.k[lead.id] = 'fight';
    } else {
      if (S.os === 'fight') { S.os = 'scan'; S.scT = T; }
      // Nachzügler: Befreite bzw. Trupp aufschließen lassen
      const pris = g.units.filter((u) => u.alive && u.tags.has('pris') && !u.immobilized);
      const pd = pris.map((u) => dP(u, [lead.pos.x, lead.pos.z])).sort((a, b) => a - b);
      const lagP = exiting && pd.length ? pd[Math.min(pd.length, 10) - 1] : 0; // auf die zehn nächsten warten (einzelne Nachzügler werden nachbefohlen)
      const lagT = Math.max(...team.map((u) => dP(u, [lead.pos.x, lead.pos.z])));
      if (S.os === 'go') {
        if (!S.tp) { const d = dirTo(wp), l = Math.min(B, d[2]); S.tp = [lead.pos.x + d[0] * l, lead.pos.z + d[1] * l]; S.goT = T; S.dir = [d[0], d[1]]; }
        if (atWatch) { S.os = 'scan'; S.scT = T; S.tp = null; }
        else if (S.nestGo || lagP > 34 || (lagT > 40 && !exiting)) { if (lead.moving) cmd({ t: 'stop', ids: [lead.id] }); S.k[lead.id] = 'wait'; S.goT = T; }
        else { mv(lead, S.tp[0], S.tp[1]); if (dP(lead, S.tp) < 3 || (!lead.moving && T - S.goT > 5) || T - S.goT > 16) { S.os = 'scan'; S.scT = T; S.tp = null; } }
      } else { // scan
        const dt = T - S.scT, f = atWatch ? dirTo(goal) : dirTo(R[Math.min(S.wi + (dP(lead, wp) < 30 ? 1 : 0), R.length - 1)]);
        const a0 = Math.atan2(f[0], f[1]);
        const seq = exiting ? [0, 1.2, -1.2] : atWatch ? [0, 1.1, -1.1, 0, 2.2, -2.2] : [0, 1.15, -1.15];
        const i = dt < 2.4 ? 0 : 1 + Math.floor((dt - 2.4) / 1.2);
        if (i >= seq.length) { S.scT = T; if (!atWatch) { S.os = 'go'; S.tp = null; } else S.cycles = (S.cycles || 0) + 1; }
        else { const a = a0 + seq[i]; look(lead.pos.x + Math.sin(a) * 50, lead.pos.z + Math.cos(a) * 50); }
      }
    }
    // ---- Feuerkampf: Schützen aus größter Schussweite; Rest bleibt hinter dem Offizier ----
    const busy = new Set();
    const charge = (u) => { const w = u.weapons.find((q) => q.def.kind === 'charge'); return w ? w.stock : 0; };
    const gren = (u) => u.weapons.some((q) => q.def.kind === 'grenade' && q.stock >= 1 && q.ammo > 0);
    if (targets.length) {
      // Scharfschützen bekämpfen das Aufgeklärte (44 m – weit außerhalb der Nachtsicht der Wachen). Bren und Schützen bilden beim Offizier
      // eine lockere Linie (6 m Abstand, gegen Handgranaten) und schießen nur auf das, was in ihre Schussweite kommt. Erst wenn die
      // Scharfschützen ein stehendes Ziel nach 15 s nicht ausgeschaltet haben (oder ausgefallen sind), gehen sie mit Angriffsbefehl heran.
      if (!S.fT0 || T - (S.fTlast || 0) > 6) S.fT0 = T; S.fTlast = T;
      const pick = (u, pref) => { let best = null, bd = 1e9; for (const e of targets) { const dd = Math.hypot(u.pos.x - e.pos.x, u.pos.z - e.pos.z) - (pref && pref.test(e.type.key) ? 15 : 0); if (dd < bd) { bd = dd; best = e; } } return best; };
      const gunsOnly = !inf.length; // Flak sieht vom Grat herab weiter als die Wachen: nur die Bren (28 m) bekämpfen sie, sonst die Scharfschützen
      const soft = !inf.length || inf.every((e) => /crew/.test(e.type.key)); // nur Geschütze oder ausgestiegene Bedienungen: Scharfschützen sparen ihre Munition, Bren und Schützen übernehmen
      if (!soft || (gunsOnly && !bren.length)) for (const u of snip) { const tg = targets.filter((e) => !/crew/.test(e.type.key)); let e = null, bd = 1e9; for (const q of tg) { const dd = Math.hypot(u.pos.x - q.pos.x, u.pos.z - q.pos.z) - (/mg42|sniper/.test(q.type.key) ? 15 : 0); if (dd < bd) { bd = dd; e = q; } } if (e && (ph !== 'camp' || bd < 52)) { atk(u, e); busy.add(u.id); } else if (e) busy.add(u.id); } // vor dem Lager liegen Minen: dort gehen die Scharfschützen höchstens 8 m vor
      const e0 = pick(lead), still = targets.every((e) => !e.moving);
      const push = soft || !snip.some((u) => u.weapons[0].stock >= 1) || (still && T - S.fT0 > 15 && inf.length > 0);
      const b = Math.atan2(e0.pos.x - lead.pos.x, e0.pos.z - lead.pos.z);
      if (S.lineB === undefined || Math.abs(Math.atan2(Math.sin(b - S.lineB), Math.cos(b - S.lineB))) > 1 || T - (S.lineT || 0) > 30) S.lineB = b; S.lineT = T;
      const line = [...bren, ...rifl];
      for (const [j, u] of line.entries()) {
        busy.add(u.id);
        const e = pick(u), dd = Math.hypot(u.pos.x - e.pos.x, u.pos.z - e.pos.z), r = Math.max(...u.weapons.map((w) => (w.def.kind === 'bullet' ? w.def.range : 0)));
        if (gunsOnly && !is(u, /bren/)) continue;
        if (dd <= r + 1 || push) { atk(u, e); continue; }
        const o = (j - (line.length - 1) / 2) * 6;
        mv(u, lead.pos.x + Math.sin(S.lineB) * 5 + Math.cos(S.lineB) * o, lead.pos.z + Math.cos(S.lineB) * 5 - Math.sin(S.lineB) * o, 'L');
      }
    }
    // ---- Auftrag am Ziel (nur wenn der Offizier am Beobachtungspunkt steht und einige Sekunden kein Gegner zu sehen war) ----
    const quiet = T - (S.lastFoeT || -99) > 5 && T - (S.lastInfT || -99) > 8 && atWatch && (S.cycles || 0) >= 1;
    if (!atWatch) S.cycles = 0;
    const house = (p, r) => g.units.filter((h) => h.alive && h.type.key === 'house' && dP(h, p) < r).sort((a, b) => dP(a, p) - dP(b, p));
    const volley = (h, n) => { // Handgranaten ins Gebäude (höchstens n Werfer, alle 7 s)
      if (T - (S.volT || -99) < 7) return; const th = [...rifl, ...sten].filter(gren).sort((a, b) => dP(a, [h.pos.x, h.pos.z]) - dP(b, [h.pos.x, h.pos.z])).slice(0, n);
      if (!th.length) return; S.volT = T; S.vol = (S.vol || 0) + 1; cmd({ t: 'grenade', ids: th.map((u) => u.id), target: h.id }); for (const u of th) { S.k[u.id] = 'gr' + T; S.kt[u.id] = T; busy.add(u.id); }
      if (S.vol < 40) log('Handgranaten auf Gebäude @' + Math.round(h.pos.x) + ',' + Math.round(h.pos.z) + ' (' + th.length + ')');
    };
    for (const id in S.hot) { // erkannte Feindbesatzung nahe am Ziel räumen
      const h = g.unitById(+id); if (!h || !h.alive || T - S.hot[id] > 30) { delete S.hot[id]; continue; }
      if (!exiting && dP(h, goal) < 34 && !inf.length) { volley(h, 4); for (const u of [...rifl, ...sten]) if (T - (S.kt[u.id] || 0) < 7 && /^gr/.test(S.k[u.id] || '')) busy.add(u.id); }
    }
    if (ph === 'radar' && quiet) {
      const radar = g.units.find((e) => e.alive && /adler_radar/.test(e.type.key));
      const man = sap.filter((u) => charge(u) >= 1).sort((a, b) => a.id - b.id)[0];
      if (radar && man) {
        busy.add(man.id);
        if (Math.hypot(man.pos.x - radar.pos.x, man.pos.z - radar.pos.z) < 6) atk(man, radar); else mv(man, radar.pos.x + 2.5, radar.pos.z + 3.2, 'r');
        if (S.act !== 'radar') { S.act = 'radar'; log('Pionier ans Radar'); }
      } else if (!radar && !S.w2) { S.w2 = 1; log('Radar zerstört, Flak noch offen – näher heran'); }
    }
    if (ph === 'stand') {
      const armed = !!(g.mission && g.mission.charge);
      const man = sap.slice().sort((a, b) => a.id - b.id)[0];
      if (man && armed) { busy.add(man.id); mv(man, wp[0] + 2, wp[1] - 3, 'away'); if (S.act !== 'away') { S.act = 'away'; log('Ladung scharf – zurück'); } }
      else if (man && quiet) { busy.add(man.id); mv(man, STAND[0] + 7.5, STAND[1] + 7.5, 's'); if (S.act !== 'plant') { S.act = 'plant'; log('Pionier zum Prüfstand'); } }
    }
    if (ph === 'docs' && quiet) {
      const man = sten.slice().sort((a, b) => a.id - b.id)[0] || rifl[0] || team[0];
      busy.add(man.id); mv(man, ARCH[0] + 6, ARCH[1] - 1, 'd'); // östlich am Marker (nördlich des Archivs liegt die Straße vom Tor – dort sind Minen zu erwarten)
      if (dP(man, ARCH) < 9) { S.docT = S.docT || T; } else S.docT = 0;
      if (S.act !== 'docs') { S.act = 'docs'; log('Mann ins Archiv'); }
      // Ziel schließt nicht ab, obwohl kein Gegner zu sehen ist → Gebäude am Archiv ist besetzt
      if (S.docT && T - S.docT > 12 && !inf.length) { const h = house(ARCH, 24)[(S.vol || 0) % Math.max(1, Math.min(2, house(ARCH, 24).length))]; if (h) volley(h, 4); }
    }
    if (ph === 'camp' && quiet) {
      const txt = (g.objectives.find((o) => o.id === 'free') || {}).text || '', left = +(txt.match(/Wachen im Lager: (\d+)/) || [0, 0])[1];
      const men = sten.slice().sort((a, b) => a.id - b.id).slice(0, 2);
      if (left === 0 && !S.nestDone && !S.nestGo) { S.nestGo = T; }
      if (S.nestGo) { /* erst das MG-Nest, dann das Tor */ }
      else if (left === 0) { for (const [i, u] of men.entries()) { busy.add(u.id); mv(u, CAMP[0] + 6 + i * 3, CAMP[1] + (i ? 3 : -3), 'c'); } if (S.act !== 'camp') { S.act = 'camp'; log('Zwei Mann ins Lager – Tor öffnen'); } }
      else {
        S.campWait = S.campWait || T; if (T - S.campWait > 14 && (S.cwI || 0) < 2) { S.cwI = (S.cwI || 0) + 1; S.campWait = 0; S.cycles = 0; log('Lagerwachen nicht zu sehen (' + left + ') – ' + (S.cwI === 1 ? 'Gasse zwischen den Drahtsperren einsehen' : 'von der Westseite einsehen')); }
        // letzter Ausweg: laut Zieltext sind noch Wachen im Lager, aber keine ist zu sehen → sie sitzen in einem Gebäude am Lager
        if (S.cwI >= 2 && S.campWait && T - S.campWait > 30 && !inf.length) { const hs = house(CAMP, 30); const h = hs[(S.vol || 0) % Math.max(1, hs.length)]; if (h) volley(h, 3); }
      }
    }
    // ---- MG-Nest am Lager (Sandsackstellung; ohne die Wachen ist es blind): ein Pionier geht südlich um das Lager zur Westlücke und sprengt es
    //      mit einer Ladung – der Rückweg führt durch die Westlücke an ihm vorbei. Bis dahin wartet der Trupp.
    if (S.nestGo) {
      const fw = g.fowFor(side);
      const nest = g.units.find((e) => e.alive && e.side !== side && e.side !== 'N' && e.type.structure && e.weapons.length && dP(e, CAMP) < 46 && fw.isExplored(e.pos.x, e.pos.z));
      const blaster = nest ? sap.filter((u) => charge(u) >= 1).sort((a, b) => a.id - b.id)[0] : null;
      if (nest && blaster && T - S.nestGo < 150) {
        busy.add(blaster.id);
        const via = [[26, -116], [22, -139], [-46, -139], [-44, -108], [nest.pos.x - 4, nest.pos.z - 5]]; // südlich um das Lager herum (wer hindurchgeht, öffnet schon das Tor)
        if (S.ni === undefined) { S.ni = blaster.pos.x > 12 ? 0 : 3; }
        if (S.ni < via.length - 1 && dP(blaster, via[S.ni]) < 5) S.ni++;
        if (Math.hypot(blaster.pos.x - nest.pos.x, blaster.pos.z - nest.pos.z) < 6.5) atk(blaster, nest); else mv(blaster, via[S.ni][0], via[S.ni][1], 'n');
        if (S.act !== 'nest') { S.act = 'nest'; log('Pionier sprengt das MG-Nest am Lager @' + Math.round(nest.pos.x) + ',' + Math.round(nest.pos.z)); }
      } else { log('MG-Nest: ' + (nest ? (blaster ? 'Zeit abgelaufen' : 'keine Ladung mehr') : 'ausgeschaltet bzw. keines erkannt')); S.nestGo = 0; S.nestDone = 1; }
    }
    // ---- Minen (Briefing: „vor dem Lager Schützenminen“): ab dem Archiv geht ein Pionier 9 m vor dem Offizier (er erkennt Minen auf 12 m) ----
    if ((ph === 'docs' && S.wi >= 2) || ph === 'camp' || (exiting && S.wi <= 1)) {
      const pm = sap.filter((u) => !busy.has(u.id)).sort((a, b) => b.id - a.id)[0];
      if (pm && S.os === 'go' && S.tp && !targets.length) { busy.add(pm.id); mv(pm, S.tp[0] + (S.dir ? S.dir[0] : 0) * 9, S.tp[1] + (S.dir ? S.dir[1] : 0) * 9, 'pm'); }
      else if (pm && dP(pm, [lead.pos.x, lead.pos.z]) < 16) busy.add(pm.id);
    }
    // ---- Gefolge: lockere Reihen hinter dem Offizier ----
    const d = S.dir || [1, 0], base = S.tp || [lead.pos.x, lead.pos.z];
    const follow = [...snip, ...bren, ...rifl, ...sap, ...med, ...sten].filter((u) => u !== lead);
    const hold = S.os !== 'go';
    for (const [i, u] of follow.entries()) {
      if (busy.has(u.id)) continue;
      if (u.order && u.order.type === 'attack' && targets.length) continue;
      const row = Math.floor(i / 5), col = i % 5;
      const x = base[0] - d[0] * (7 + row * 5) - d[1] * (col - 2) * 4.5, z = base[1] - d[1] * (7 + row * 5) + d[0] * (col - 2) * 4.5;
      if (hold && Math.hypot(u.pos.x - x, u.pos.z - z) < 12 && !(u.order && u.order.type === 'attack')) continue;
      mv(u, x, z);
    }
    // ---- Rückweg: Nebel hinter dem Trupp, Befreite folgen von selbst dem nächsten Mann ----
    if (exiting && !S.smk) { const pl = g.playerById(me); for (const a of (pl && pl.abilities) || []) if (/smoke/.test(a.id) && g.abilityAvailable(a)) { S.smk = 1; g.useAbility(me, a.id, CAMP[0] + 30, CAMP[1] + 30); log('Nebel deckt den Abmarsch'); break; } }
    if (exiting) { // Befreite führen: wer steht und zurückhängt, wird hinter den Offizier befohlen (sie sind einzeln steuerbar)
      const dd = S.dir || [0, 0];
      for (const u of g.units) if (u.alive && u.tags.has('pris') && !u.immobilized && u.owner === me && dP(u, [lead.pos.x, lead.pos.z]) > 16 && T - (S.kt['p' + u.id] || 0) > (u.moving ? 9 : 3)) { S.kt['p' + u.id] = T; cmd({ t: 'move', ids: [u.id], x: lead.pos.x - dd[0] * 12 + (u.id % 5 - 2) * 2.5, z: lead.pos.z - dd[1] * 12 + ((u.id >> 2) % 3 - 1) * 2.5 }); }
    }
    if (exiting && dP(lead, EXIT) < 12) { for (const u of g.units) if (u.alive && u.tags.has('pris') && !u.moving && dP(u, EXIT) > 14) cmd({ t: 'move', ids: [u.id], x: EXIT[0] + (u.id % 5 - 2) * 3, z: EXIT[1] + ((u.id >> 2) % 3 - 1) * 3 }); }
    // ---- Protokoll (nur lesend) ----
    if (g.mission && g.mission.alarm && !S.al) { S.al = 1; log('ALARM (Offizier @' + Math.round(lead.pos.x) + ',' + Math.round(lead.pos.z) + ')'); }
    if (S.os === 'fight' && Math.floor(T / 20) !== S.ft && T < 420) { S.ft = Math.floor(T / 20); log('  FIGHT tg ' + targets.map((e) => e.type.key.replace('ww2_', '') + '@' + Math.round(e.pos.x) + ',' + Math.round(e.pos.z) + ':' + Math.round(e.hp) + (e.moving ? 'm' : '') + (e.garrison ? 'G' : '')).join(' ') + ' | sh ' + shooters.map((u) => u.type.key.replace('ww2_uk_', '')[0] + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + (u.order ? ':' + u.order.type : ':-') + (u.moving ? 'm' : '')).join(' ')); }
    if (Math.floor(T / 30) !== S.lt) { S.lt = Math.floor(T / 30); log(ph + S.wi + ' ' + S.os + ' off=' + Math.round(lead.pos.x) + ',' + Math.round(lead.pos.z) + ' team' + team.length + ' foes' + foes.length + (exiting ? ' pris ' + g.units.filter((u) => u.alive && u.tags.has('pris')).slice(0, 4).map((u) => Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + (u.moving ? 'm' : '') + (u.owner === me ? '' : '!')).join(' ') : '') + ' eng=' + Math.round((g.mission && g.mission.engaged) || 0) + ' ' + g.objectives.filter((o) => !o.optional).map((o) => o.id + ':' + o.state[0]).join(' ')); }
  },
  post(g, m, S) { // Diagnose: Verluste mit Zeit/Ort/Schütze (nur Beobachtung)
    S.kb = {}; S.ek = {};
    g.on('kill', (u, k) => {
      if (u.side === 'RU' && !u.type.structure) { const kk = (k && k.type ? k.type.key : 'none').replace('ww2_', ''); S.ek[kk] = (S.ek[kk] || 0) + 1; if (S.log.length < 600) S.log.push('  x ' + Math.round(g.time) + ' ' + u.type.key.replace('ww2_', '') + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ' <- ' + kk); return; }
      if (u.side !== g.localSide || u.type.structure) return;
      const key = (k ? (k.type ? k.type.key : '?') : 'none').replace('ww2_', ''); S.kb[key] = (S.kb[key] || 0) + 1;
      if (S.log.length < 600) S.log.push('K ' + Math.round(g.time) + ' ' + u.type.key.replace(/ww2_(uk|us)_/, '') + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ' <- ' + key + (k ? '@' + Math.round(k.pos.x) + ',' + Math.round(k.pos.z) : ''));
    });
  },
  fin(g, S) { S.log.push('KILLERS ' + JSON.stringify(S.kb) + ' | FEIND-VERLUSTE ' + JSON.stringify(S.ek)); const dg = g.units.filter((u) => u.alive && u.side === 'RU' && !u.type.structure && (u.tags.has('camp') || Math.hypot(u.pos.x - 34, u.pos.z + 66) < 22)).map((u) => u.type.key.replace('ww2_de_', '') + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + (u.garrison ? 'G' : '') + [...u.tags].join('/')); S.log.push('DIAG Lager/Archiv: ' + dg.join(' ')); S.log.push('PRIS ' + g.units.filter((u) => u.tags.has('pris')).map((u) => (u.alive ? '' : '†') + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + (u.immobilized ? 'I' : '') + (u.order ? 'o' : '') + (u.moving ? 'm' : '')).join(' ')); S.log.push('Scharfschützen-Munition: ' + g.units.filter((u) => u.alive && /uk_sniper/.test(u.type.key)).map((u) => u.weapons[0].stock).join('/')); return { team: g.units.filter((u) => u.alive && u.owner === g.localPlayerId && u.tags.has('team')).length, pris: g.units.filter((u) => u.alive && u.tags.has('pris')).length, alarm: !!(g.mission && g.mission.alarm), eng: Math.round((g.mission && g.mission.engaged) || 0) }; },
};

// R2-L3 Playbook Adlerhorst (ww2-allies:9) – briefing-treu, nur Spielerbefehle: der Trupp geht geschlossen den Passweg hinauf (Scharfschützen/Späher voraus,
// Angriffsbewegung in Sprüngen), räumt Tor und Kaserne, sprengt den Prüfstand (Pionier hin, kein Wachmann in der Nähe), schaltet Radar und Flak
// auf dem Grat aus, sichert die Unterlagen im Archiv, befreit das Lager (Wachen weg, Trupp ins Lager) und bringt die Häftlinge zum Absetzpunkt.
module.exports = {
  tick(g, S) {
    const me = g.localPlayerId, side = g.localSide, cmd = (c) => g.command(me, c);
    const mine = g.units.filter((u) => u.alive && u.owner === me && u.tags.has('team') && u.type.speed > 0 && !u.carrier);
    if (!mine.length) return;
    const ob = (id) => g.objState(id);
    const vis = g.units.filter((e) => e.alive && e.side !== side && e.side !== 'N' && !e.type.air && e.visibleTo(side) && (!e.type.structure || e.weapons.length || /radar|stand/.test(e.type.key)));
    const med = (arr, k) => { const v = arr.map((u) => u.pos[k]).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0; };
    const fight = mine.filter((u) => u.weapons.length && !u.type.engineer && !u.type.medic);
    const eng = mine.filter((u) => u.type.engineer);
    const ref = fight.length ? fight : mine;
    const mx = med(ref, 'x'), mz = med(ref, 'z');
    const WP = {
      // E2a (Briefing: „Zuerst Wachen umgehen – leise –, dann Radar und Flak, damit der Alarm klein bleibt“; „Am Passweg liegen verdeckte
      // MG-Posten und ein Scharfschütze“): abseits des Passwegs durch den Wald im Norden, am Tor (Kaserne, Reserve) vorbei im Bogen
      // nach Osten und von Osten auf den Grat zu Radar und Flak; dann Prüfstand, Archiv über die Rückseite der Montagehalle, Lager.
      pass: [[-160, 196], [-110, 180], [-60, 160], [-20, 130], [20, 96], [60, 70], [110, 50], [160, 30], [195, 0], [205, -45], [185, -90]],
      radar: [[170, -112], [152, -110]],
      stand: [[175, -90], [172, -72]],
      docs: [[150, -95], [110, -100], [70, -88], [44, -72], [34, -62]],
      camp: [[20, -84], [-8, -100]],
      exit: [[10, -98], [44, -72], [70, -88], [110, -100], [150, -95], [185, -90], [205, -45], [195, 0], [160, 30], [110, 50], [60, 70], [20, 96], [-20, 130], [-60, 160], [-110, 180], [-160, 196], [-214, 176]],
    };
    const order = ['pass', 'radar', 'stand', 'docs', 'camp', 'exit'];
    const doneOf = { pass: () => false, gate: () => false, stand: () => ob('stand') === 'done', radar: () => ob('ofa') === 'done', docs: () => ob('docs') === 'done', camp: () => ob('free') === 'done', exit: () => false };
    S.ph = S.ph || 0; S.wi = S.wi || 0;
    let ph = order[S.ph];
    const wps = WP[ph];
    const wp = wps[Math.min(S.wi, wps.length - 1)];
    const nearFoes = vis.filter((e) => !e.type.structure && (e.pos.x - wp[0]) ** 2 + (e.pos.z - wp[1]) ** 2 < 44 * 44).length;
    const dist = Math.hypot(mx - wp[0], mz - wp[1]);
    if (dist < 24 && nearFoes <= 1) {
      if (S.wi < wps.length - 1) { S.wi++; }
      else if (ph === 'pass' || ph === 'gate' || (doneOf[ph] && doneOf[ph]())) { if (S.ph < order.length - 1) { S.ph++; S.wi = 0; S.log.push(Math.round(g.time) + ' Phase ' + order[S.ph]); } }
    } else if (S.wi === wps.length - 1 && doneOf[ph] && doneOf[ph]() && S.ph < order.length - 1) { S.ph++; S.wi = 0; S.log.push(Math.round(g.time) + ' Phase ' + order[S.ph] + ' (erledigt)'); }
    ph = order[S.ph]; const W = WP[ph][Math.min(S.wi, WP[ph].length - 1)];
    const exiting = ph === 'exit';
    // Kämpfer: geschlossen in 18-m-Sprüngen (Nachzügler halten an), Feind in 55 m wird bekämpft; Gruppe wartet vor dem Kampf auf alle
    const dx = W[0] - mx, dz = W[1] - mz, L = Math.hypot(dx, dz) || 1, hop = Math.min(L, 18);
    const hx = mx + dx / L * hop, hz = mz + dz / L * hop;
    const spread = Math.max(...fight.map((u) => Math.hypot(u.pos.x - mx, u.pos.z - mz)), 0);
    const foesNear = vis.filter((e) => !e.type.structure && (e.pos.x - mx) ** 2 + (e.pos.z - mz) ** 2 < 70 * 70);
    const wait = !exiting && spread > 26 && foesNear.length === 0;     // zusammenrücken, bevor es weitergeht
    // E2a: Flak auf dem Grat (Schnellfeuer gegen Infanterie): Schützen bleiben außer Reichweite (≥ 50 m), Nebel vor die Flak,
    // die Pioniere gehen im Nebel mit Ladungen heran; erst danach Radar
    const flaks = g.units.filter((e) => e.alive && e.tags.has('flak'));
    S.fk = S.fk || {}; for (const f of flaks) if (f.visibleTo(side)) S.fk[f.id] = [f.pos.x, f.pos.z];
    const flakHold = ph === 'radar' && flaks.length > 0 && S.wi === 0 && dist < 30;
    if (flakHold) S.fhT = S.fhT || g.time;
    const known = flaks.filter((f) => S.fk[f.id]).sort((a, b) => Math.hypot(S.fk[a.id][0] - mx, S.fk[a.id][1] - mz) - Math.hypot(S.fk[b.id][0] - mx, S.fk[b.id][1] - mz));
    const HOLDP = [206, -68];
    if (ph === 'radar' && flaks.length && (S.wi > 0 || dist < 30)) { S.wi = 0; }
    // Späher: ist noch keine Flak erkannt, schleicht ein Scharfschütze in Richtung Radar vor, bis die Flak gesehen wird, dann zurück
    const scout = ph === 'radar' && flaks.length && S.fhT && !known.length ? (fight.find((u) => /sniper/.test(u.type.key)) || fight[0]) : null;
    for (const u of fight) {
      if (u === scout) { const k6 = 'sc' + Math.floor((g.time - S.fhT) / 9); if (S['l' + u.id] !== k6 || !u.order) { S['l' + u.id] = k6; const f = Math.min(1, (g.time - S.fhT) / 60); cmd({ t: 'move', ids: [u.id], x: HOLDP[0] + (160 - HOLDP[0]) * f, z: HOLDP[1] + (-122 - HOLDP[1]) * f }); } continue; }
      if (ph === 'radar' && flaks.length && S.fhT) { // Halten außer Reichweite, nur Nahbedrohung bekämpfen
        const rr = flaks.length === 1 && S['fs' + flaks[0].id] ? 60 : g.mission?.alarm ? 45 : 30; // nach der ersten Flak: Radarwache unter dem Nebel der zweiten angreifen
        let nn = null, nnd = rr * rr; for (const e of vis) { if (e.type.structure || /flak/.test(e.type.key)) continue; const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nnd) { nnd = d; nn = e; } }
        const sl = (S.sl = S.sl || {})[u.id] ?? (S.sl[u.id] = (S.nsl = (S.nsl || 0) + 1) - 1);
        const adv = flaks.length === 1 && S['fs' + flaks[0].id]; // zweite Flak liegt im Nebel: Schützen rücken mit den Pionieren an Radar/Wache heran
        const k4 = nn ? 'n' + nn.id : adv ? 'fa' : 'fh';
        const P0 = adv ? [170, -100] : HOLDP, sx = P0[0] + (sl % 5 - 2) * 8, sz = P0[1] + Math.floor(sl / 5) * 8;
        if (k4 === 'fh' && S['l' + u.id] === 'fh' && !u.moving && Math.hypot(u.pos.x - sx, u.pos.z - sz) < 4) { if (!S['dg' + u.id] && u.type.infantry) { S['dg' + u.id] = 1; cmd({ t: 'dig', ids: [u.id] }); } continue; } // eingraben (Deckung)
        if (S['l' + u.id] === k4 && u.order) continue; S['l' + u.id] = k4;
        if (nn) cmd({ t: 'attack', ids: [u.id], target: nn.id });
        else cmd({ t: 'move', ids: [u.id], x: sx, z: sz, attackMove: !!adv });
        continue;
      }
      let near = null, nd = 55 * 55;
      for (const e of vis) { if (e.type.structure || (e.pos.x - mx) ** 2 + (e.pos.z - mz) ** 2 > 62 * 62) continue; const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
      const radarT = ph === 'radar' && S.wi >= 1 ? vis.find((e) => /radar/.test(e.type.key)) : null;
      const slr = (S.sl = S.sl || {})[u.id] ?? (S.sl[u.id] = (S.nsl = (S.nsl || 0) + 1) - 1);
      if (!near && radarT && slr % 4 !== 0) { const k7 = 'rs'; if (S['l' + u.id] !== k7 || !u.order) { S['l' + u.id] = k7; cmd({ t: 'move', ids: [u.id], x: 172 + (slr % 5 - 2) * 8, z: -96 + Math.floor(slr / 5) * 8, attackMove: true }); } continue; } // E2a: nur jeder vierte auf das Radar, die anderen sichern verteilt (Handgranaten)
      if (!near && radarT && !vis.some((e) => /flak/.test(e.type.key))) { const k3 = 'r' + radarT.id; if (S['l' + u.id] !== k3 || !u.order) { S['l' + u.id] = k3; cmd({ t: 'attack', ids: [u.id], target: radarT.id }); } continue; }
      const sniper = /sniper/.test(u.type.key);
      const lag = (u.pos.x - mx) * dx / L + (u.pos.z - mz) * dz / L;
      const k = near ? 'e' + near.id : wait ? 'c' : lag > 12 ? 'h' + Math.round(u.pos.x / 8) + Math.round(u.pos.z / 8) : 'j' + Math.round(hx / 6) + ',' + Math.round(hz / 6);
      if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
      if (near) cmd({ t: 'attack', ids: [u.id], target: near.id }); // E2a: Angriffsbefehl statt Hinlaufen (kein Klumpen am Feind)
      else if (wait) cmd({ t: 'move', ids: [u.id], x: mx + (u.id % 5 - 2) * 4, z: mz + ((u.id >> 2) % 5 - 2) * 4 });
      else if (lag > 12) cmd({ t: 'move', ids: [u.id], x: u.pos.x, z: u.pos.z });
      else cmd({ t: 'move', ids: [u.id], x: hx + (u.id % 5 - 2) * 5 - (sniper ? 8 * dx / L : 0), z: hz + ((u.id >> 2) % 5 - 2) * 5 - (sniper ? 8 * dz / L : 0), attackMove: !exiting });
    }
    // Pioniere/Sanitäter: Prüfstand sprengen, sonst hinter der Gruppe
    const STAND = [168, -62];
    // MG-Nester/Bunker (Besatzung nur mit Ladung zu knacken): Rauch auf das Nest, dann greifen die Pioniere mit Hohlladung an
    let nest = null, ndn = 60 * 60; for (const e of vis) if (((e.type.structure && e.weapons.length) || /flak/.test(e.type.key) || (ph === 'radar' && /radar/.test(e.type.key) && !vis.some((q) => /flak/.test(q.type.key)))) && !/stand/.test(e.type.key)) { const d = (e.pos.x - mx) ** 2 + (e.pos.z - mz) ** 2; if (d < ndn) { ndn = d; nest = e; } }
    if (nest && !S['sm' + nest.id] && g.time > 60) { const pl0 = g.playerById(me); for (const a of pl0?.abilities || []) if (/smoke/.test(a.id) && g.abilityAvailable(a) && Math.hypot(nest.pos.x - mx, nest.pos.z - mz) < 55) { S['sm' + nest.id] = 1; g.useAbility(me, a.id, nest.pos.x - 6, nest.pos.z + 6); break; } }
    const standFoes = vis.filter((e) => !e.type.structure && (e.pos.x - STAND[0]) ** 2 + (e.pos.z - STAND[1]) ** 2 < 30 * 30).length;
    const charged = !!g.mission?.charge;
    if (ph === 'radar' && flaks.length && S.fhT && known.length) {
      const f = known[0], fp = S.fk[f.id], pl0 = g.playerById(me);
      if (!S['fs' + f.id]) { for (const a of pl0?.abilities || []) if (/smoke/.test(a.id) && g.abilityAvailable(a)) { const d0 = Math.hypot(HOLDP[0] - fp[0], HOLDP[1] - fp[1]) || 1; if (g.useAbility(me, a.id, fp[0] + (HOLDP[0] - fp[0]) / d0 * 8, fp[1] + (HOLDP[1] - fp[1]) / d0 * 8)) { S['fs' + f.id] = g.time; S.log.push(Math.round(g.time) + ' Nebel vor Flak@' + Math.round(fp[0]) + ',' + Math.round(fp[1])); } break; } }
      const go = S['fs' + f.id] && g.time - S['fs' + f.id] > 4;
      const gam = (u) => u.weapons.find((w) => w.def.kind === 'charge')?.stock || 0;
      const one = eng.filter((u) => gam(u) >= 1).sort((a, b) => Math.hypot(a.pos.x - fp[0], a.pos.z - fp[1]) - Math.hypot(b.pos.x - fp[0], b.pos.z - fp[1])).slice(0, 2); // nur zwei Pioniere je Flak (Ladungen sind knapp: 2 je Mann), einer bleibt für das Radar
      for (const u of eng) {
        const k5 = go && one.includes(u) ? (f.visibleTo(side) && Math.hypot(u.pos.x - f.pos.x, u.pos.z - f.pos.z) < 5 ? 'fa' + f.id : 'fm' + f.id) : 'fw'; // Ladung: erst auf 5 m heran
        if (S['l' + u.id] === k5 && (u.order || u.moving)) continue; S['l' + u.id] = k5;
        if (k5 === 'fa' + f.id) cmd({ t: 'attack', ids: [u.id], target: f.id });
        else if (go) cmd({ t: 'move', ids: [u.id], x: f.pos.x + (u.id % 3 - 1) * 1.5, z: f.pos.z + 3 });
        else cmd({ t: 'move', ids: [u.id], x: HOLDP[0] + (u.id % 3) * 3, z: HOLDP[1] - 6 });
      }
    }
    // Flak erledigt, Radar steht noch: die Pioniere gehen mit Ladungen an das Radar (Marker „Radar und Flak“), die Schützen decken
    const radarU = g.units.find((e) => e.alive && e.tags.has('radar'));
    const radarRun = ph === 'radar' && !flaks.length && radarU && S.fhT;
    if (radarRun && !S.rrLog) { S.rrLog = 1; S.log.push(Math.round(g.time) + ' Flak aus – Pioniere ans Radar'); }
    const gam2 = (u) => u.weapons.find((w) => w.def.kind === 'charge')?.stock || 0;
    const oneR = radarRun ? eng.filter((u) => gam2(u) >= 1)[0] : null;
    if (radarRun) for (const u of eng) {
      if (oneR && u !== oneR) { if (S['l' + u.id] !== 'rw') { S['l' + u.id] = 'rw'; cmd({ t: 'move', ids: [u.id], x: radarU.pos.x + 14 + (u.id % 3) * 3, z: radarU.pos.z + 16 }); } continue; }
      const k8 = radarU.visibleTo(side) && Math.hypot(u.pos.x - radarU.pos.x, u.pos.z - radarU.pos.z) < 5 ? 'ra' : 'rm'; // erst heran (Ladung: 5 m), dann angreifen
      if (S['l' + u.id] === k8 && (u.order || u.moving)) continue; S['l' + u.id] = k8;
      if (k8 === 'ra') cmd({ t: 'attack', ids: [u.id], target: radarU.id }); else cmd({ t: 'move', ids: [u.id], x: radarU.pos.x + (u.id % 3 - 1) * 1.5, z: radarU.pos.z + 3.4 });
    }
    for (const [i, u] of [...eng, ...mine.filter((q) => q.type.medic)].entries()) {
      if (u.type.engineer && ph === 'radar' && flaks.length && S.fhT && known.length) continue;
      if (u.type.engineer && radarRun) continue;
      let k, to;
      if (u.type.engineer && nest && ph !== 'exit' && foesNear.filter((q) => !/flak/.test(q.type.key)).length <= 2 && Math.hypot(nest.pos.x - mx, nest.pos.z - mz) < 45) { k = 'nest' + nest.id; to = null; if (S['l' + u.id] !== k || !u.order) { S['l' + u.id] = k; cmd({ t: 'attack', ids: [u.id], target: nest.id }); } continue; }
      if (u.type.engineer && ob('stand') === 'open' && ph === 'stand' && S.wi >= 1 && standFoes === 0 && !charged) { k = 'plant'; to = [STAND[0] - 2 + (i % 3) * 2, STAND[1] + 1]; }
      else if (u.type.engineer && charged && ob('stand') === 'open') { k = 'away'; to = [135, -80]; }
      else { k = 'f' + Math.round(W[0] / 12) + ',' + Math.round(W[1] / 12); to = [mx - (W[0] - mx) / (dist || 1) * 8 + (i % 3) * 3, mz - (W[1] - mz) / (dist || 1) * 8]; if (dist < 30) to = [mx + (i % 3) * 3, mz + 3]; }
      if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
      cmd({ t: 'move', ids: [u.id], x: to[0], z: to[1] });
    }
    // Lager: Wachen weg -> ein Mann ins Lager (Befreiung), danach geschlossen zum Ausgang
    // Rauch auf den Rückweg beim Aufbruch
    const pl = g.playerById(me);
    if (exiting && !S.smk && pl) { for (const a of pl.abilities) if (/smoke/.test(a.id) && g.abilityAvailable(a)) { S.smk = 1; g.useAbility(me, a.id, mx - 10, mz + 10); } }
    if (g.time > 300 && g.time < 330 && g.time % 6 < 3) S.log.push(Math.round(g.time) + ' NEST ' + (nest ? nest.type.key + '@' + Math.round(nest.pos.x) + ',' + Math.round(nest.pos.z) + ':' + Math.round(nest.hp) : 'none') + ' eng ' + eng.map((u) => Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + (u.order ? ':' + (u.order.type || u.order.t || 'o') : ':idle')).join(' ') + ' | foesNear ' + foesNear.length + ' vis ' + vis.map((e) => e.type.key.replace('ww2_', '') + '@' + Math.round(e.pos.x) + ',' + Math.round(e.pos.z) + ':' + Math.round(e.hp)).join(' '));
    if (g.time > 0 && g.time < 0 && g.time % 6 < 3) S.log.push(Math.round(g.time) + ' VIS ' + vis.map((e) => e.type.key.replace('ww2_', '') + '@' + Math.round(e.pos.x) + ',' + Math.round(e.pos.z) + ':' + Math.round(e.hp) + (e.type.structure ? 'S' : '')).join(' ') + ' | team ' + mine.map((u) => u.type.key.replace('ww2_', '').replace('uk_', '') + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ':' + Math.round(u.hp)).join(' '));
    if (g.mission?.alarm && !S.al) { S.al = 1; S.log.push(Math.round(g.time) + ' ALARM bei m=' + Math.round(mx) + ',' + Math.round(mz)); }
    if (g.time % 45 < 3) S.log.push(Math.round(g.time) + ' ' + ph + S.wi + ' m=' + Math.round(mx) + ',' + Math.round(mz) + ' team' + mine.length + ' vis' + vis.length + ' alarm' + !!g.mission?.alarm + ' ' + g.objectives.map((o) => o.id + ':' + o.state).join(' '));
  },
  post(g, m, S) { // Diagnose: eigene Verluste mit Zeit/Ort/Schütze (nur Beobachtung)
    S.kb = {}; S.ek = {}; g.on('kill', (u, k) => { if (u.side === 'RU' && !u.type.structure) { const kk = (k?.type?.key || 'none').replace('ww2_', ''); S.ek[kk] = (S.ek[kk] || 0) + 1; } if (u.side !== g.localSide || u.type.structure || u.tags?.has('pris')) return; const key = (k ? (k.type?.key || '?') : 'none').replace('ww2_', ''); S.kb[key] = (S.kb[key] || 0) + 1; if (S.log.length < 400) S.log.push('K ' + Math.round(g.time) + ' ' + u.type.key.replace(/ww2_(uk|us)_/, '') + '@' + Math.round(u.pos.x) + ',' + Math.round(u.pos.z) + ' <- ' + key + (k ? '@' + Math.round(k.pos.x) + ',' + Math.round(k.pos.z) : '')); });
  },
  fin(g, S) { S.log.push('KILLERS ' + JSON.stringify(S.kb) + ' | FEIND-VERLUSTE ' + JSON.stringify(S.ek)); return { team: g.units.filter((u) => u.alive && u.owner === g.localPlayerId && u.tags.has('team')).length, pris: g.units.filter((u) => u.alive && u.tags.has('pris')).length }; },
};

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
      pass: [[-150, 128], [-110, 100], [-70, 62], [-40, 30], [-4, 8], [40, -12]],
      gate: [[62, -26], [92, -30]],
      stand: [[100, -44], [120, -62], [150, -64]],
      radar: [[150, -90], [150, -108]],
      docs: [[150, -68], [120, -62], [100, -44], [66, -26], [40, -56], [34, -60]],
      camp: [[20, -84], [-8, -100]],
      exit: [[10, -98], [40, -62], [66, -26], [40, -12], [-4, 8], [-40, 30], [-70, 62], [-110, 100], [-150, 128], [-214, 176]],
    };
    const order = ['pass', 'gate', 'stand', 'radar', 'docs', 'camp', 'exit'];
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
    for (const u of fight) {
      let near = null, nd = 55 * 55;
      for (const e of vis) { if (e.type.structure || (e.pos.x - mx) ** 2 + (e.pos.z - mz) ** 2 > 62 * 62) continue; const d = (e.pos.x - u.pos.x) ** 2 + (e.pos.z - u.pos.z) ** 2; if (d < nd) { nd = d; near = e; } }
      const radarT = ph === 'radar' && S.wi >= 1 ? vis.find((e) => /radar/.test(e.type.key)) : null;
      if (!near && radarT && !vis.some((e) => /flak/.test(e.type.key))) { const k3 = 'r' + radarT.id; if (S['l' + u.id] !== k3 || !u.order) { S['l' + u.id] = k3; cmd({ t: 'attack', ids: [u.id], target: radarT.id }); } continue; }
      const sniper = /sniper/.test(u.type.key);
      const lag = (u.pos.x - mx) * dx / L + (u.pos.z - mz) * dz / L;
      const k = near ? 'e' + near.id : wait ? 'c' : lag > 12 ? 'h' + Math.round(u.pos.x / 8) + Math.round(u.pos.z / 8) : 'j' + Math.round(hx / 6) + ',' + Math.round(hz / 6);
      if (S['l' + u.id] === k && u.order) continue; S['l' + u.id] = k;
      if (near) cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true });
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
    for (const [i, u] of [...eng, ...mine.filter((q) => q.type.medic)].entries()) {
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
    if (g.time % 45 < 3) S.log.push(Math.round(g.time) + ' ' + ph + S.wi + ' m=' + Math.round(mx) + ',' + Math.round(mz) + ' team' + mine.length + ' vis' + vis.length + ' alarm' + !!g.mission?.alarm + ' ' + g.objectives.map((o) => o.id + ':' + o.state).join(' '));
  },
  fin(g) { return { team: g.units.filter((u) => u.alive && u.owner === g.localPlayerId && u.tags.has('team')).length, pris: g.units.filter((u) => u.alive && u.tags.has('pris')).length }; },
};

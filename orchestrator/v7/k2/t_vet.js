// V7-K2: Flattert t_all „5_veteranenaufstieg“? Gleiches Szenario mehrfach, vorher unterschiedlich lange Leerlaufschritte
// (anderer Zustand des Sim-Zufallsstroms g.rng wie nach unterschiedlich vielen Echtzeitbildern vor dem Test).
const R = {}; const rows = [];
for (let n = 0; n < 16; n++) {
  H.clear(); step(0.05 + n * 0.35);
  const s = H.spot();
  const lp = H.sp('leopard', 'UA', s.x, s.z - 12);
  const foes = [-6, -3, 0, 3, 6, 9].map((o) => { const u = H.sp('e_rifle', 'RU', s.x + o, s.z + 14); u.holdFire = true; return u; });
  const shots = {}; const fired = (u, w) => { if (u === lp) shots[w?.name || w?.id || '?'] = (shots[w?.name || w?.id || '?'] || 0) + 1; };
  g.on('fired', fired);
  const tl = []; let firstT = null;
  for (let k = 0; k < 120; k++) {
    step(0.25);
    if (k % 20 === 0) tl.push(lp.weapons.map((w) => (w.target ? 'T' + w.target.id : '-') + ':' + (w.def.name || w.def.id || '').slice(0, 8) + ':' + (w.cd ?? w.cool ?? '').toString().slice(0, 4)).join('|') + ' h' + lp.heading.toFixed(2) + ' tur' + (lp.turretYaw ?? lp.turret ?? '').toString().slice(0, 5));
    if (firstT === null && lp.kills > 0) firstT = +(k * 0.25).toFixed(2);
  }
  g.off?.('fired', fired);
  const los = foes.filter((f) => f.alive).map((f) => (lp.hasLos(f, lp.weapons[0].def) ? 1 : 0) + '/' + (f.visibleTo('UA') ? 'v' : '-'));
  rows.push({ n, kills: lp.kills, xp: +lp.xp.toFixed(1), vet: lp.vet, ersterKill: firstT, shots, los, foesHp: foes.map((f) => (f.alive ? Math.round(f.hp) : 0)), tl: lp.kills === 0 ? tl : undefined });
  for (const u of [lp, ...foes]) if (u.alive) { u.alive = false; g.scene.remove(u.root); g.removeUnit(u); }
}
for (const r of rows) log('RUN ' + JSON.stringify(r));
R.ohneKill = rows.filter((r) => r.kills === 0).length;
R.unterVet1 = rows.filter((r) => r.vet < 1).length;
return R;

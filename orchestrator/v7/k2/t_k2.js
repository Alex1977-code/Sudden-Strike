// V7-K2: Prüftests zu den E3-Befunden W2 (Räumpionier und bekannte Nachbarfelder) und W3 (gebündelte Neuplanung beim Bekanntwerden).
const R = {};
const ok = (name, pass, info) => { R[name] = !!pass; log((pass ? 'PASS ' : 'FAIL ') + name + ' ' + JSON.stringify(info)); };
const me = g.localPlayerId;
const r1 = (v) => Math.round(v * 10) / 10;
const spotOr = (w, d) => H.spot(w, d) || H.spot(w, d, 8) || H.spot(w - 20, d - 10, 8);
const trig = []; g.on('mineTriggered', (m, u) => trig.push([m.id, u.id]));
const off = (u) => { u.alive = false; g.scene.remove(u.root); g.removeUnit(u); };

// ---------- W2: Pionier räumt Feld B, davor liegt das bekannte Schützenminenfeld A (Kontrolle: Marschbefehl) ----------
{
  const res = {};
  for (const mode of ['clear', 'pick', 'move']) {
    H.clear(); const s = spotOr(60, 90);
    const A = g.spawn('ww2_mines_ap', 'RU', s.x, s.z, { build: { progress: 1, time: 0 }, mines: 50 });
    const B = g.spawn('ww2_mines_at', 'RU', s.x, s.z + 22, { build: { progress: 1, time: 0 }, mines: 2 });
    A.seenBy.UA = true; B.seenBy.UA = true; step(0.25);
    const eng = H.sp('ww2_uk_engineer', 'UA', s.x, s.z - 28); eng.holdFire = true;
    const n0 = trig.length; let minD = 1e9;
    let okCmd;
    if (mode === 'move') okCmd = g.command(me, { t: 'move', ids: [eng.id], x: B.pos.x, z: B.pos.z + 8 });
    else okCmd = g.command(me, { t: mode === 'pick' ? 'pickmines' : 'clearmines', ids: [eng.id], x: B.pos.x, z: B.pos.z });
    for (let t = 0; t < 90; t += 0.25) { step(0.25); if (eng.alive) minD = Math.min(minD, Math.hypot(eng.pos.x - A.pos.x, eng.pos.z - A.pos.z)); }
    const hitA = trig.slice(n0).filter((q) => q[0] === A.id && q[1] === eng.id).length;
    res[mode] = { befehl: okCmd, ausgeloestA: hitA, minAbstandA: r1(minD), pionierLebt: eng.alive, Bgeraeumt: !B.alive };
    if (eng.alive) off(eng);
    if (A.alive) off(A); if (B.alive) off(B);
  }
  ok('W2_raeumpionier_meidet_bekannte_nachbarfelder', res.clear.ausgeloestA === 0 && res.clear.pionierLebt && res.clear.Bgeraeumt
    && res.pick.ausgeloestA === 0 && res.pick.pionierLebt && res.move.ausgeloestA === 0, res);
}

// ---------- W2b: Zielfeld B grenzt direkt an das bekannte Feld A (Sperrkreise überlappen) – B wird trotzdem erreicht und geräumt ----------
{
  H.clear(); const s = spotOr(60, 90);
  const A = g.spawn('ww2_mines_ap', 'RU', s.x, s.z, { build: { progress: 1, time: 0 }, mines: 50 });
  const B = g.spawn('ww2_mines_ap', 'RU', s.x, s.z + 11, { build: { progress: 1, time: 0 }, mines: 2 });
  A.seenBy.UA = true; B.seenBy.UA = true; step(0.25);
  const eng = H.sp('ww2_uk_engineer', 'UA', s.x + 3, s.z + 40); eng.holdFire = true;
  const n0 = trig.length;
  g.command(me, { t: 'clearmines', ids: [eng.id], x: B.pos.x, z: B.pos.z });
  let t = 0; for (; t < 90 && B.alive; t += 0.25) step(0.25);
  const hitA = trig.slice(n0).filter((q) => q[0] === A.id).length;
  ok('W2b_angrenzendes_zielfeld_wird_geraeumt', !B.alive && hitA === 0 && eng.alive, { Bgeraeumt: !B.alive, zeit: t, ausgeloestA: hitA, pionierLebt: eng.alive });
  if (eng.alive) off(eng); if (A.alive) off(A);
}

// ---------- W3: 60 Felder werden in einem Schritt bekannt, 40 Einheiten haben einen Weg durch den Gürtel ----------
{
  H.clear(); const s = H.spot(100, 110, 10) || H.spot(90, 100, 14) || H.spot(70, 90, 20);
  const fields = [];
  for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) fields.push(g.spawn('ww2_mines_ap', 'RU', s.x - 44 + i * 8, s.z - 8 + j * 4, { build: { progress: 1, time: 0 }, mines: 50 }));
  step(0.25);
  const tanks = []; for (let i = 0; i < 16; i++) { const u = H.sp('ww2_sherman', 'UA', s.x - 45 + i * 6, s.z - 50); u.holdFire = true; tanks.push(u); }
  const inf = []; for (let i = 0; i < 24; i++) { const u = H.sp('ww2_us_rifle', 'UA', s.x - 46 + i * 4, s.z - 44); u.holdFire = true; inf.push(u); }
  const all = [...tanks, ...inf];
  g.command(me, { t: 'move', ids: tanks.map((u) => u.id), x: s.x, z: s.z + 50 });
  g.command(me, { t: 'move', ids: inf.map((u) => u.id), x: s.x, z: s.z + 50 });
  step(0.5);
  const withPath = all.filter((u) => u.path?.length).length;
  // Wegsuchen zählen, je Schritt und je Einheit (Einheit über den Startpunkt der Suche)
  const pf = g.pathfinder; let finds = 0, perUnit = new Map();
  const f0 = pf.find; pf.find = function (sx, sz, ...a) { finds++; const k = sx.toFixed(3) + ',' + sz.toFixed(3); perUnit.set(k, (perUnit.get(k) || 0) + 1); return f0.call(this, sx, sz, ...a); };
  const ref = []; for (let k = 0; k < 10; k++) { const a = performance.now(); step(0.05, 0.05); ref.push(performance.now() - a); }
  // Weg kreuzt den Auslösekreis eines bekannten Felds?
  const crosses = (u) => {
    if (!u.path?.length) return false;
    let px = u.pos.x, pz = u.pos.z;
    for (const [wx, wz] of u.path) {
      for (const m of fields) {
        if (!m.alive) continue;
        const dx = wx - px, dz = wz - pz, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((m.pos.x - px) * dx + (m.pos.z - pz) * dz) / l2));
        if (Math.hypot(px + dx * t - m.pos.x, pz + dz * t - m.pos.z) < m.radius * 0.9) return true;
      }
      px = wx; pz = wz;
    }
    return false;
  };
  const crossBefore = all.filter(crosses).length;
  finds = 0; perUnit = new Map();
  for (const m of fields) m.seenBy.UA = true;
  const a = performance.now(); step(0.05, 0.05); const revealMs = performance.now() - a;
  const steps = [{ ms: +revealMs.toFixed(1), finds, maxJeEinheit: Math.max(0, ...perUnit.values()) }];
  let total = finds;
  for (let k = 0; k < 9; k++) {
    finds = 0; perUnit = new Map();
    const b = performance.now(); step(0.05, 0.05);
    steps.push({ ms: +(performance.now() - b).toFixed(1), finds, maxJeEinheit: Math.max(0, ...perUnit.values()) });
    total += finds;
  }
  pf.find = f0;
  const crossAfter = all.filter(crosses).length;
  const maxFinds = Math.max(...steps.map((q) => q.finds)), maxPer = Math.max(...steps.map((q) => q.maxJeEinheit)), maxMs = Math.max(...steps.map((q) => q.ms));
  const info = { felder: fields.length, einheitenMitWeg: withPath, schritt_ms_median: +ref.sort((x, y) => x - y)[5].toFixed(2), aufdecken: steps[0],
    max_ms: maxMs, maxFindsJeSchritt: maxFinds, maxJeEinheitJeSchritt: maxPer, findsGesamt10Schritte: total, kreuzenVorher: crossBefore, kreuzenNachher: crossAfter, findsJeSchritt: steps.map((q) => q.finds).join('/'), msJeSchritt: steps.map((q) => q.ms).join('/') };
  ok('W3_neuplanung_gebuendelt', maxPer <= 1 && total <= withPath && crossAfter === 0 && crossBefore > 0, info);
  for (const u of all) if (u.alive) off(u);
  for (const m of fields) if (m.alive) off(m);
}
return R;

// V7-K1 Kernfehler: Einzeltests je Punkt (M Minen, A verlassenes Gerät, G Garnison, B Fernglas nachts, K Kill-Quellen, C Ladungen).
// Läuft über orchestrator/v3/m1/run.cjs (Gefecht klein, Seed 7) mit tools/autoplayer/route_shim.cjs (ROOT = Stand), siehe run_t.sh.
const R = {};
const ok = (name, pass, info) => { R[name] = !!pass; log((pass ? 'PASS ' : 'FAIL ') + name + ' ' + JSON.stringify(info)); };
const me = g.localPlayerId;
const r1 = (v) => Math.round(v * 10) / 10;
const spotOr = (w, d) => H.spot(w, d) || H.spot(w, d, 8) || H.spot(w - 20, d - 10, 8);
const trig = []; g.on('mineTriggered', (m, u) => trig.push([m.id, u.id]));
const kills = []; g.on('kill', (u, k) => kills.push([u.id, k]));
const off = (u) => { u.alive = false; g.scene.remove(u.root); g.removeUnit(u); };

// ---------- M. Bekanntes Schützenminenfeld: Infanterie und Fahrzeuge lösen nichts aus ----------
{
  const res = [];
  for (const lat of [0, 2.5, 4.5]) {
    H.clear(); const s = spotOr(70, 80);
    const m = g.spawn('ww2_mines_ap', 'RU', s.x + lat, s.z, { build: { progress: 1, time: 0 }, mines: 50 });
    m.seenBy.UA = true; step(0.25);
    const inf = [0, 1, 2, 3].map((i) => H.sp('ww2_us_rifle', 'UA', s.x - 3 + i * 2, s.z - 30));
    for (const u of inf) u.holdFire = true;
    const ids = new Set(inf.map((u) => u.id));
    const n0 = trig.length;
    g.command(me, { t: 'move', ids: inf.map((u) => u.id), x: s.x, z: s.z + 30 });
    let minD = 1e9;
    for (let t = 0; t < 40; t += 0.25) { step(0.25); for (const u of inf) if (u.alive) minD = Math.min(minD, Math.hypot(u.pos.x - m.pos.x, u.pos.z - m.pos.z)); }
    const hitI = trig.slice(n0).filter((q) => ids.has(q[1])).length;
    const arrived = inf.filter((u) => u.alive && u.pos.z > s.z + 22).length;
    for (const u of inf) if (u.alive) off(u);
    // Fahrzeug (Schützenmine: Fahrzeugsperre)
    const tk = H.sp('ww2_sherman', 'UA', s.x, s.z - 30);
    const n1 = trig.length; let minV = 1e9;
    g.command(me, { t: 'move', ids: [tk.id], x: s.x, z: s.z + 30 });
    for (let t = 0; t < 30; t += 0.25) { step(0.25); minV = Math.min(minV, Math.hypot(tk.pos.x - m.pos.x, tk.pos.z - m.pos.z)); }
    const hitV = trig.slice(n1).filter((q) => q[1] === tk.id).length;
    off(tk);
    res.push({ lat, infAusgeloest: hitI, infMinAbstand: r1(minD), angekommen: arrived, fzAusgeloest: hitV, fzMinAbstand: r1(minV) });
  }
  const trigR = 5 * 0.9;
  ok('M_bekannte_schuetzenminen_nicht_ausgeloest', res.every((q) => q.infAusgeloest === 0 && q.fzAusgeloest === 0 && q.infMinAbstand > trigR && q.angekommen >= 3), { ausloeseradius: trigR, laeufe: res });
}

// ---------- A. Verlassenes Geschütz zählt nicht mehr als Gegner, bis es wieder besetzt wird ----------
{
  H.clear(); const s = spotOr(40, 40);
  const ai = g.players.find((p) => p.team === 'RU' && p.ai) || g.playersOfTeam('RU')[0];
  const flak = g.spawn('ww2_flak37', 'RU', s.x, s.z, { owner: ai?.id, tags: ['flak', 'gar'] });
  flak.ai = null;
  // Zählmuster wie in Missionen (Pandschir „flak“, Krynky „arty“, missionkit trig killed, Adlerhorst vorher)
  const enemyFlak = () => g.units.filter((u) => u.alive && u.tags.has('flak')).length;
  const c0 = enemyFlak();
  const bailed = g.logi.bailOut(flak); step(0.5);
  const c1 = enemyFlak(), ct1 = g.countTag('flak'), sideAb = flak.side;
  // Die eigene Besatzung (KI) besetzt wieder: zählt wieder für die KI-Seite
  const crew = g.units.find((u) => u.alive && u.crewOf === flak.id);
  if (crew) g.logi.takeOver(flak, crew);
  step(0.25);
  const c2 = enemyFlak(), side2 = flak.side, gar2 = flak.tags.has('gar');
  // Erneut verlassen, der Spieler übernimmt: zählt nicht als Gegner, sondern gehört dem Spieler
  g.logi.bailOut(flak); step(0.25);
  const ua = H.sp('ww2_us_rifle', 'UA', s.x + 4, s.z);
  g.logi.takeOver(flak, ua); step(0.25);
  const c3 = g.units.filter((u) => u.alive && u.side === 'RU' && u.tags.has('flak')).length, c3all = enemyFlak(), side3 = flak.side;
  // Gefecht: ein Spieler, dem nur verlassenes Gerät bleibt, hat keine Kampfeinheiten (unverändert)
  const flak2 = g.spawn('ww2_flak37', 'RU', s.x + 12, s.z, { owner: ai?.id }); flak2.ai = null;
  for (const u of [...g.units]) if (u.alive && u.owner === ai?.id && u !== flak2) off(u);
  g.logi.bailOut(flak2); for (const u of [...g.units]) if (u.alive && u.crewOf === flak2.id) off(u);
  const combatLeft = ai ? g.hasCombatUnits(ai) : null;
  ok('A_verlassenes_geraet_zaehlt_nicht', bailed && c0 === 1 && c1 === 0 && ct1 === 0 && sideAb === 'N' && c2 === 1 && side2 === 'RU' && gar2 && c3 === 0 && c3all === 0 && side3 === 'UA' && combatLeft === false,
    { vorher: c0, verlassen: c1, countTag: ct1, kiBesetztWieder: c2, kiSeite: side2, tagsZurueck: gar2, spielerUebernimmt_gegnerZaehler: c3, alleMitTag: c3all, seite: side3, gefechtKampfeinheiten: combatLeft });
}

// ---------- G. Missions-KI wählt keine Schutz-/Zivilhäuser als Garnison ----------
{
  H.clear();
  // Prüfhaus: freies Vorfeld (begehbar) in einer Richtung, und von dort aus ist es die nächste Hausmitte (die KI würde es wählen)
  const T = g.terrain, houses = g.units.filter((q) => q.alive && q.type.key === 'house');
  let hs = null;
  for (const h of houses) {
    const ext = Math.max(h.houseDef.w, h.houseDef.d) / 2 + 6;
    for (let a = 0; a < 6.28 && !hs; a += 0.5) {
      const px = h.pos.x + Math.sin(a) * ext, pz = h.pos.z + Math.cos(a) * ext;
      let free = true;
      for (let d = ext - 4; d < ext + 8; d += 1) { const k = T.cellIndex(h.pos.x + Math.sin(a) * d, h.pos.z + Math.cos(a) * d); if (k < 0 || T.gBlocked[k] || T.gWater[k]) { free = false; break; } }
      if (!free) continue;
      const near = houses.reduce((b, q) => (Math.hypot(q.pos.x - px, q.pos.z - pz) < Math.hypot(b.pos.x - px, b.pos.z - pz) ? q : b), h);
      if (near === h) hs = { h, a, ext };
    }
    if (hs) break;
  }
  if (!hs) log('G: kein Haus');
  else {
    const h = hs.h;
    const at = (k) => [h.pos.x + Math.sin(hs.a) * (hs.ext + k), h.pos.z + Math.cos(hs.a) * (hs.ext + k)];
    const { MissionAI } = await import('/js/game/missionkit.js');
    const M = new MissionAI(g);
    const tryG = (setup) => {
      const [x, z] = at(0);
      const u = g.spawn('ww2_de_rifle', 'RU', x, z); u.ai = null;
      const undo = setup(u);
      const any = M._garrisonNear(u, 30), chosen = u.garrisonGoal === h, other = any && !chosen ? (u.garrisonGoal?.houseDef?.kind || 'haus') + '#' + u.garrisonGoal?.id : null;
      let inside = false;
      for (let t = 0; t < 8; t += 0.5) { step(0.5); if (u.garrison === h || h.occupants?.includes(u)) inside = true; }
      if (!inside && chosen) log('G-dbg', JSON.stringify({ d: r1(Math.hypot(u.pos.x - h.pos.x, u.pos.z - h.pos.z)), goal: u.garrisonGoal?.id ?? null, gar: u.garrison?.id ?? null, alive: u.alive, occ: h.occupants?.length || 0, pend: g.gar.pending.length, moving: u.moving, path: u.path?.length ?? null }));
      if (u.garrison) g.gar.leave(u);
      u.garrisonGoal = null; off(u); undo?.();
      for (const o of [...(h.occupants || [])]) { g.gar.leave(o); off(o); }
      return { chosen, inside: !!inside, anderesHaus: other };
    };
    const plain = tryG(() => null);
    const prot = tryG(() => { h.houseDef.protect = true; return () => { delete h.houseDef.protect; }; });
    const civ = tryG(() => { h.houseDef.civil = true; return () => { delete h.houseDef.civil; }; });
    const tagP = tryG(() => { h.tags.add('protect'); return () => h.tags.delete('protect'); });
    const occ = tryG(() => { const [x, z] = at(2); const c = g.spawn('ww2_de_rifle', 'RU', x, z, { tags: ['civil'] }); c.ai = null; g.gar.enter(c, h); return null; });
    ok('G_schutzhaus_keine_garnison', plain.chosen && plain.inside && !prot.chosen && !prot.inside && !civ.chosen && !civ.inside && !tagP.chosen && !occ.chosen,
      { normalesHaus: plain, schutzKennzeichen: prot, zivilhaus: civ, tagProtect: tagP, zivilistDarin: occ, art: h.houseDef.kind || 'generisch' });
  }
}

// ---------- B. Fernglas nachts: deutlich kürzer, unter Leuchtrakete wieder voll ----------
{
  H.clear(); const s = spotOr(20, 140);
  const W = g.weather, keep = { idle: W.idle, sightRed: W.sightRed, nightRed: W.nightRed, nightF: W.nightF, flares: W.flares };
  const z0 = s.z - 60;
  const offc = H.sp('ww2_uk_officer', 'UA', s.x, z0); offc.holdFire = true;
  const tgt = H.sp('ww2_de_rifle', 'RU', s.x, z0 + 30); tgt.holdFire = true;
  offc.bino.yaw = 0; offc.heading = 0;
  step(3);
  const reach = () => { let best = 0; for (let d = 10; d <= 116; d += 2) { tgt.pos.x = s.x; tgt.pos.z = z0 + d; tgt.pos.y = g.terrain.height(tgt.pos.x, tgt.pos.z); tgt._visObs = null; g.updateVision(0, true); if (tgt.seenBy.UA) best = d; } return best; };
  const set = (nr, fl) => { W.idle = false; W.sightRed = 0; W.nightRed = nr; W.nightF = nr / 0.3; W.flares = fl; for (const u of g.units) u._sec = null; };
  set(0, []); const day = reach(), binoOn = !!offc.bino.on;
  set(0.3, []); const night = reach();
  const sightNight = r1(g.sightOf(offc));
  set(0.3, [{ id: 999, x: s.x, z: z0, team: 'UA', t: 20, t0: 20, r: 40 }]); const flareObs = reach();
  set(0.3, [{ id: 998, x: s.x, z: z0 + 80, team: 'UA', t: 20, t0: 20, r: 40 }]); const flareTgt = reach();
  Object.assign(W, keep); for (const u of g.units) u._sec = null;
  // Erwartung aus der Stellschraube (weather.js BINO_NIGHT; volle Nacht nightRed 0,3): Reichweite ≈ Tag × (1 − BINO_NIGHT·0,3), ±2 m Raster
  const { BINO_NIGHT } = await import('/js/engine/weather.js');
  const want = BINO_NIGHT ? day * (1 - BINO_NIGHT * 0.3) : null;
  ok('B_fernglas_nachts_vermindert', binoOn && day >= 70 && want !== null && night < day && Math.abs(night - want) <= 3 && night > sightNight && flareObs >= day - 2 && flareTgt >= day - 2,
    { fernglasAn: binoOn, BINO_NIGHT: BINO_NIGHT ?? null, tag: day, nacht: night, erwartet: want && r1(want), anteil: r1(night / Math.max(1, day)), nachtSichtOhneGlas: sightNight, leuchtraketeBeimBeobachter: flareObs, leuchtraketeAmZiel: flareTgt });
}

// ---------- K. Verlustprotokoll: Quellen von Minen und Artillerie haben einen Typ ----------
{
  H.clear(); const s = spotOr(60, 60);
  g.spawn('ww2_mines_ap', 'RU', s.x, s.z, { build: { progress: 1, time: 0 }, mines: 20 });
  const a = H.sp('ww2_us_rifle', 'UA', s.x, s.z - 12); a.hp = 1;
  g.command(me, { t: 'move', ids: [a.id], x: s.x, z: s.z + 12 });
  for (let t = 0; t < 12 && a.alive; t += 0.25) step(0.25);
  const kMine = kills.find((q) => q[0] === a.id)?.[1];
  g.spawn('ww2_mines_at', 'RU', s.x + 20, s.z, { build: { progress: 1, time: 0 }, mines: 20 });
  const tk = H.sp('ww2_sherman', 'UA', s.x + 20, s.z - 14); tk.hp = 1;
  g.command(me, { t: 'move', ids: [tk.id], x: s.x + 20, z: s.z + 14 });
  for (let t = 0; t < 12 && tk.alive; t += 0.25) step(0.25);
  const kAT = kills.find((q) => q[0] === tk.id)?.[1];
  const b = H.sp('ww2_us_rifle', 'UA', s.x - 20, s.z); b.hp = 1;
  const { KIT_SHELLS } = await import('/js/game/missionkit.js');
  g.combat.incomingShell(b.pos.x, b.pos.z, KIT_SHELLS.howitzer, 'RU', 0.3);
  step(1);
  const kArt = kills.find((q) => q[0] === b.id)?.[1];
  const nm = (k) => k ? (k.type ? `${k.type.key}|${k.type.name}` : 'ohne type') : 'kein';
  ok('K_killquellen_mit_typ', !!kMine?.type?.name && !!kAT?.type?.name && !!kArt?.type?.name && /Schützenmine/.test(kMine.type.name) && /Panzermine/.test(kAT.type.name) && /artillery/.test(kArt.type.key),
    { schuetzenmine: nm(kMine), panzermine: nm(kAT), artillerie: nm(kArt) });
}

// ---------- C. Geballte Ladung / Satchel: eigene Pioniere am selben Ziel ----------
{
  const res = {};
  for (const key of ['ww2_de_engineer', 'ww2_uk_engineer']) {
    H.clear(); const s = spotOr(40, 40);
    const bk = g.spawn('ww2_bunker', 'RU', s.x, s.z, { build: { progress: 1, time: 0 } });
    bk.weapons.forEach((w) => { w.stock = 0; }); bk.holdFire = true; bk.hp = bk.maxHp = 5000;
    const eng = [0, 1, 2, 3].map((i) => H.sp(key, 'UA', s.x - 3 + i * 2, s.z - 9));
    const hp0 = eng.reduce((n, u) => n + u.hp, 0);
    const cs = (u) => u.weapons.find((w) => w.def.kind === 'charge')?.stock ?? 0;
    const ws0 = eng.map(cs);
    g.command(me, { t: 'attack', ids: eng.map((u) => u.id), target: bk.id });
    for (let t = 0; t < 30; t += 0.25) step(0.25);
    const charges = eng.reduce((n, u, i) => n + (ws0[i] - cs(u)), 0);
    const dead = eng.filter((u) => !u.alive).length, hp1 = eng.reduce((n, u) => n + (u.alive ? u.hp : 0), 0);
    res[key] = { ladungen: r1(charges), bunkerSchaden: Math.round(5000 - bk.hp), eigeneTote: dead, eigenerSchaden: r1(hp0 - hp1), minAbstand: r1(Math.min(...eng.map((u) => Math.hypot(u.pos.x - s.x, u.pos.z - s.z)))) };
  }
  // Wurfladung (Wurfpfad tactics.throwAt, Splash 4,5): eigene Nachbarn am Ziel
  {
    H.clear(); const s = spotOr(40, 40);
    const bk = g.spawn('ww2_bunker', 'RU', s.x, s.z, { build: { progress: 1, time: 0 } }); bk.weapons.forEach((w) => { w.stock = 0; }); bk.holdFire = true; bk.hp = bk.maxHp = 5000;
    const eng = [0, 1, 2].map((i) => H.sp('ww2_de_engineer', 'UA', s.x - 2 + i * 2, s.z - 3.5));
    const w = eng[0].weapons.find((q) => q.def.kind === 'charge').def;
    const hp0 = eng.map((u) => u.hp);
    g.tac.throwAt(eng[0], w, bk.pos.x, bk.pos.z, bk); step(3);
    res.wurf_geballte = { eigenerSchaden: eng.map((u, i) => r1(hp0[i] - (u.alive ? u.hp : 0))), tote: eng.filter((u) => !u.alive).length, splash: w.splash, vsSoft: w.vs.soft };
  }
  const bad = Object.values(res).some((q) => (q.eigeneTote || q.tote || 0) > 0);
  ok('C_ladung_keine_eigenen_toten', !bad, res);
}

const n = Object.keys(R).length, p = Object.values(R).filter(Boolean).length;
log('SUMMARY ' + p + '/' + n);
return R;

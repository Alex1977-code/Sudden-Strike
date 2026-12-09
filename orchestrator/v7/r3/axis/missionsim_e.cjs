// V7-LAI Missions-Simulator: spielt Kampagnenmissionen ohne Rendern im schnellen Takt mit einem automatischen Spielerkommandeur
// und gibt Sieg/Niederlage/Verluste/Zielfortschritt je Schwierigkeit aus. Für Missions-Agenten (Balance-Nachweis).
//
// Aufruf (Playwright, kein lokaler HTTP-Server nötig – Dateien werden per Routing aus dem Repo geliefert):
//   NODE_PATH=/opt/node-tools/node_modules node orchestrator/v7/lai/missionsim.cjs <missionen> [optionen-json]
//     <missionen>  'ww2-allies:4'  ·  'ww2-allies:4,ukraine:0'  ·  'list' (alle Kampagnen/Missionen ausgeben)  ·  'all' (alle)
//     optionen     { "diff": ["easy","normal","hard"], "mode": ["auto","rush"], "min": 10, "seed": 1234, "dt": 0.05,
//                    "seeds": 1, "par": 1, "out": "datei.jsonl", "quiet": false, "log": false }
//       diff   Schwierigkeitsgrade (easy|normal|hard|veteran)
//       mode   auto  = Playbook-Kommandeur: Gruppen rücken in Sprüngen auf Missionsmarker/erkannte Feinde vor (Angriffsbewegung),
//                      Infanterie vorn, Fahrzeuge dahinter, beschädigte Fahrzeuge ziehen zurück, Fähigkeiten auf Feindballungen
//              rush  = „Durchmarsch“: alle Einheiten alle 20 s Rechtsklick (Bewegen) auf das nächste Ziel (Marker/Feindmitte)
//              idle  = keine Befehle (Rauchtest: Skripte laufen, keine Fehler/NaN)
//       min    simulierte Minuten (Abbruch früher bei Sieg/Niederlage)
//       seed   fester Zufallsstartwert (deterministisch: gleiche Version + gleicher Seed = gleiches Ergebnis); seeds = Anzahl
//              Läufe mit seed, seed+1, …
//       par    parallele Browser (je ca. 1 CPU-Kern)
//       tune   { …AI_TUNE-Felder } überschreibt die Missions-KI-Parameter (Versuche)
//       perf   true → Handy-Profil (Qualität low, 844×390, CPU 4× gedrosselt), dt 1/60, misst ms je Simulationsschritt
//              (gesamt und Anteil Missions-KI game.mai) über "min" Minuten statt Sieg/Niederlage
//   Umgebung: ROOT=<Verzeichnis> spielt einen anderen Stand (z. B. Schnappschuss „vorher“) statt des Repos.
// Ausgabe je Lauf eine Zeile „RUN {json}“ und am Ende eine Tabelle „SUM“ (Siegquote, Spielerverluste in %, Zielfortschritt).
//   Felder: res win|lose|open · t (Spielsekunden) · own (eigene Einheiten insgesamt inkl. Verstärkungen) · lost (gefallen) ·
//   lossPct · kills · foe (Gegner insgesamt) · obj „erledigt/Pflichtziele“ · err (Seitenfehler) · nan · aiMs (Ø ms Missions-KI je s)
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const ROUTE = require('/home/user/Sudden-Strike/orchestrator/v6/c/route.cjs');

const argv = process.argv.slice(2);
const spec = argv[0] || 'list';
const O = Object.assign({ diff: ['easy', 'normal', 'hard'], mode: ['auto', 'rush'], min: 10, seed: 4242, seeds: 1, dt: 0.05, par: 1, quiet: false }, JSON.parse(argv[1] || '{}'));
if (typeof O.diff === 'string') O.diff = [O.diff];
if (typeof O.mode === 'string') O.mode = [O.mode];

// ---------------------------------------------------------------------------------------------------------------
// Im Browser: automatischer Spielerkommandeur (läuft im Sim-Strom, Befehle über game.command wie ein Spieler)
function installAutoplayer(mode) {
  const g = window.__game;
  const S = { mode, t: 0, done: new Set(), held: new Map(), hold: new Map(), home: null, last: new Map(), tgt: null, abT: 0, own: new Set(), foe: new Set() };
  const d2 = (a, b, x, z) => (a - x) * (a - x) + (b - z) * (b - z);
  const markers = () => (g.mission?.markers || []).map((m, i) => ({ ...m, i })).filter((m) => !m.hidden && (m.r || 0) >= 10);
  // Erreichter Marker wird gehalten: ~35 % der Truppe (max. 8, mind. 2) bleibt als Besatzung dort
  function assignHolders(m, mine) {
    const free = mine.filter((u) => !S.hold.has(u.id) && u.weapons.length && !u.weapons.some((w) => w.def.indirect));
    free.sort((a, b) => d2(a.pos.x, a.pos.z, m.x, m.z) - d2(b.pos.x, b.pos.z, m.x, m.z));
    const n = Math.max(2, Math.min(8, Math.ceil(mine.length * 0.35 / Math.max(1, markers().length))));
    for (const u of free.slice(0, n)) S.hold.set(u.id, m);
  }
  function target(team, foe, cx, cz, mine) {
    // Missionsmarker (Ziele): erreicht, wenn ≥ 2 eigene drin und kein sichtbarer Feind darin
    const ms = markers();
    for (const m of ms) {
      if (S.done.has(m.i)) continue;
      const ours = mine.filter((u) => d2(u.pos.x, u.pos.z, m.x, m.z) < m.r * m.r).length;
      const foes = g.units.some((u) => u.alive && u.side === foe && !u.type.structure && u.visibleTo(team) && d2(u.pos.x, u.pos.z, m.x, m.z) < m.r * m.r);
      if (ours >= 2 && !foes) { const h = (S.held.get(m.i) || 0) + 1; S.held.set(m.i, h); if (h >= 3) { S.done.add(m.i); assignHolders(m, mine); } } else S.held.set(m.i, 0);
    }
    const open = ms.filter((m) => !S.done.has(m.i));
    if (open.length) { open.sort((a, b) => d2(a.x, a.z, cx, cz) - d2(b.x, b.z, cx, cz)); return [open[0].x, open[0].z]; }
    // sonst: nächster Gegner (Kommandeur „kennt“ die Lage grob – Aufklärung vorausgesetzt)
    let best = null, bd = Infinity;
    for (const u of g.units) {
      if (!u.alive || u.side !== foe || u.type.air || u.type.build) continue;
      const d = d2(u.pos.x, u.pos.z, cx, cz) * (u.visibleTo(team) ? 0.5 : 1);
      if (d < bd) { bd = d; best = u; }
    }
    return best ? [best.pos.x, best.pos.z] : null;
  }
  function tick() {
    const me = g.localPlayerId, team = g.localSide, foe = team === 'UA' ? 'RU' : 'UA';
    S.track();
    const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure && !u.type.air && !u.carrier && !u.type.naval && !u.train && u.type.speed > 0);
    for (const u of g.units) if (u.alive && !u.type.structure) { if (u.owner === me) S.own.add(u.id); else if (u.side === foe) S.foe.add(u.id); }
    if (!mine.length) return;
    if (S.mode === 'auto' && S.hold.size && mine.filter((u) => !S.hold.has(u.id) && u.weapons.length).length < 2 && markers().some((m) => !S.done.has(m.i))) S.hold.clear(); // alle gebunden → weiter
    const base = S.mode === 'auto' && mine.some((u) => !S.hold.has(u.id)) ? mine.filter((u) => !S.hold.has(u.id)) : mine;
    let cx = 0, cz = 0; for (const u of base) { cx += u.pos.x; cz += u.pos.z; } cx /= base.length; cz /= base.length;
    if (!S.home) S.home = [cx, cz];
    S.c = [Math.round(cx), Math.round(cz)];
    const T = target(team, foe, cx, cz, mine);
    S.tgt = T;
    if (!T) return;
    const cmd = (c) => { const ok = g.command(me, c); if (ok) S.cmds = (S.cmds || 0) + 1; return ok; };
    const vis = g.units.filter((u) => u.alive && u.side === foe && !u.type.build && u.visibleTo(team) && !(u.type.air && u.curAlt > 6));
    // V7-L4-Playbook (übernommen für V7-E): Pioniere des Autospielers schlagen zerstörte Brücken (Ponton) – wie ein Spieler
    if (S.mode === 'auto' && (S.bt === undefined || S.t - S.bt >= 9)) { S.bt = S.t;
      const brs = (g.mapobj?.br?.list || []).filter((b) => b.state === 'destroyed');
      const engs = mine.filter((u) => u.type.engineer && !u.bridgeJob);
      if (brs.length && engs.length) {
        let bb = null, bd = 1e9; for (const b of brs) { const d = d2(b.cx, b.cz, cx, cz); if (d < bd && d < 260 * 260) { bd = d; bb = b; } }
        if (bb) cmd({ t: 'buildbridge', ids: engs.map((u) => u.id), target: bb.id });
      }
    }
    if (S.mode === 'rush') {
      if (S.t % 20 < 3) cmd({ t: 'move', ids: mine.map((u) => u.id), x: T[0], z: T[1] });
      return;
    }
    // ---- auto: Playbook ----
    const dx = T[0] - cx, dz = T[1] - cz, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
    const arty = [], veh = [], inf = [];
    for (const u of mine) {
      if (!u.weapons.length || u.supply || u.type.repair) continue; // Versorger/Sanitäter bleiben, wo sie sind
      const hm = S.hold.get(u.id);
      if (hm) { // Besatzung eines erreichten Markers: Feinde im Umkreis bekämpfen, sonst zurück an den Marker
        let near = null, nd = (hm.r + 35) ** 2;
        for (const e of vis) { const d = d2(e.pos.x, e.pos.z, hm.x, hm.z); if (d < nd) { nd = d; near = e; } }
        const k = near ? 'h' + near.id : 'm';
        if (near && S.last.get(u.id) !== k) { S.last.set(u.id, k); cmd({ t: 'move', ids: [u.id], x: near.pos.x, z: near.pos.z, attackMove: true }); }
        else if (!near && d2(u.pos.x, u.pos.z, hm.x, hm.z) > hm.r * hm.r && S.last.get(u.id) !== k) { S.last.set(u.id, k); cmd({ t: 'move', ids: [u.id], x: hm.x + (u.id % 5 - 2) * 4, z: hm.z + ((u.id >> 2) % 5 - 2) * 4, attackMove: true }); }
        continue;
      }
      if (u.weapons.some((w) => w.def.indirect)) arty.push(u); else if (u.type.infantry) inf.push(u); else veh.push(u);
    }
    // Infanteriespitze: Projektion auf die Angriffsachse
    const proj = (u) => (u.pos.x - cx) * ux + (u.pos.z - cz) * uz;
    const front = inf.length ? Math.max(...inf.map(proj)) : 0;
    const step = Math.min(L, 45);
    for (const u of [...inf, ...veh]) {
      // beschädigte Fahrzeuge zurück
      if (u.type.vehicle && u.hp < u.maxHp * 0.3) { if (!S.last.has(u.id) || S.last.get(u.id) !== 'back') { cmd({ t: 'move', ids: [u.id], x: S.home[0], z: S.home[1] }); S.last.set(u.id, 'back'); } continue; }
      let near = null, nd = 75 * 75;
      for (const e of vis) { const d = d2(e.pos.x, e.pos.z, u.pos.x, u.pos.z); if (d < nd) { nd = d; near = e; } }
      let x, z;
      if (near) { x = near.pos.x; z = near.pos.z; }
      else {
        const p = proj(u);
        if (p > 25) continue;                                   // zu weit vorn: auf die anderen warten
        const back = u.type.vehicle && inf.length ? -15 : 0;   // Fahrzeuge hinter der Infanteriespitze
        const s = Math.min(step, Math.max(8, front + step * 0.6 + back - p));
        x = u.pos.x + ux * s; z = u.pos.z + uz * s;
        if (Math.hypot(T[0] - u.pos.x, T[1] - u.pos.z) < s) { x = T[0] + (u.id % 7 - 3) * 3; z = T[1] + ((u.id >> 3) % 7 - 3) * 3; }
      }
      const key = Math.round(x / 6) + ',' + Math.round(z / 6);
      if (S.last.get(u.id) === key && u.order) continue;
      S.last.set(u.id, key);
      cmd({ t: 'move', ids: [u.id], x, z, attackMove: true });
    }
    // Fähigkeiten auf Feindballungen (nicht in der Nähe eigener Truppen)
    const pl = g.playerById(me);
    if (pl && vis.length) {
      for (const a of pl.abilities) {
        if (!g.abilityAvailable(a) || /smoke|airdrop|paradrop|ew|medevac|seadrone/.test(a.id)) continue;
        let best = null, bs = 1.5;
        for (const e of vis) {
          if (e.type.air) continue;
          let s = 0; for (const f of vis) if (d2(f.pos.x, f.pos.z, e.pos.x, e.pos.z) < 15 * 15) s += f.type.vehicle || f.type.structure ? 2 : 1;
          if (s <= bs) continue;
          if (mine.some((m) => d2(m.pos.x, m.pos.z, e.pos.x, e.pos.z) < 24 * 24)) continue;
          bs = s; best = e;
        }
        if (best && g.useAbility(me, a.id, best.pos.x, best.pos.z)) break;
      }
    }
  }
  // Verhalten der Gegner-KI: wo sterben ihre Einheiten? (offen = nicht in Haus/Graben/Wald/an Hauswand; weit = > 40 m vom Startpunkt)
  const K = S.kia = { n: 0, open: 0, far: 0, inf: 0 };
  const spawnPos = new Map();
  g.on('kill', (u) => {
    if (!u || u.side === g.localSide || u.side === 'N' || u.type.structure || u.type.air || u.type.build) return;
    K.n++;
    if (u.type.infantry) {
      K.inf++;
      const cover = !!(u.garrison || g.logi?.coverOf(u) || g.terrain.inForest(u.pos.x, u.pos.z) || g.nearHouse(u.pos.x, u.pos.z));
      if (!cover) K.open++;
    }
    const sp = spawnPos.get(u.id); if (sp && Math.hypot(u.pos.x - sp[0], u.pos.z - sp[1]) > 40) K.far++;
  });
  S.track = () => { for (const u of g.units) if (u.alive && u.side !== g.localSide && u.side !== 'N' && !spawnPos.has(u.id)) spawnPos.set(u.id, [u.pos.x, u.pos.z]); };
  S.track();
  window.__ap = { S, tick, stats: () => ({ own: S.own.size, foe: S.foe.size, done: S.done.size, tgt: S.tgt && S.tgt.map(Math.round), home: S.home && S.home.map(Math.round), c: S.c, cmds: S.cmds || 0, kia: S.kia }) };
}

// ---------------------------------------------------------------------------------------------------------------
const POOL = new Map();
async function getPage(b, perf) {
  let e = POOL.get(b);
  if (e && !perf && e.n < (O.reuse || 6)) { e.n++; return e; }
  if (e) { try { await e.ctx.close(); } catch (x) {} POOL.delete(b); }
  const ctx = await b.newContext({ viewport: perf ? { width: 844, height: 390 } : { width: 800, height: 500 }, deviceScaleFactor: 1, serviceWorkers: 'block', ...(perf ? { isMobile: true, hasTouch: true } : {}) });
  await ROUTE(ctx);
  const p = await ctx.newPage(); p.setDefaultTimeout(1800000);
  const errs = [];
  p.on('pageerror', (e2) => errs.push('PE ' + e2.message + ' ' + (e2.stack || '').split('\n').slice(1, 3).join(' | ')));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await p.addInitScript((q) => { try { localStorage.setItem('steppensturm.settings.v2', JSON.stringify({ quality: q, upscale: 'native', bloom: false, shadows: false })); } catch (x) {} }, 'low');
  if (O.tune) await p.addInitScript((t) => { globalThis.__maiTune = t; }, O.tune);
  const tGo = Date.now();
  await p.goto('http://localhost:8765/?unlock=all');
  await p.waitForFunction(() => !!window.__startMission && window.__game, null, { timeout: 1800000 });
  e = { ctx, p, errs, n: 1, tBoot: Date.now() - tGo, fresh: true };
  if (!perf) POOL.set(b, e);
  return e;
}
async function runOne(b, job) {
  const perf = !!O.perf;
  const E = await getPage(b, perf && !job.list);
  const { ctx, p, errs } = E; errs.length = 0;
  const tBoot = E.fresh ? E.tBoot : 0; E.fresh = false;
  if (job.list) { const r = await p.evaluate(() => window.__campaigns.getCampaigns().map((c) => ({ id: c.id, missions: c.missions.map((m, i) => `${i}:${m.id}:${m.title}`) }))); await ctx.close(); POOL.delete(b); return r; }
  await p.evaluate(([diff, seed]) => {
    const g = window.__game, rec = window.__saves.rec;
    window.__job = { diff, seed };
    if (!g.__sim_patched) {
      g.__sim_patched = true;
      const rl = rec.runLoad.bind(rec); rec.runLoad = (c, s, fn) => rl(c, s || window.__job.seed, fn);   // fester Seed
      const L = g.load.bind(g); g.load = function (m, o) { this.difficulty = window.__job.diff; const r = L(m, o); this.paused = true; return r; };
      g.update = function () {};
      g.gr.render = function () {};
      g.__win0 = g.win.bind(g); g.__lose0 = g.lose.bind(g);
    }
    g._endT = 0;
  }, [job.diff, job.seed]);
  const t0 = Date.now();
  await p.evaluate(([c, i]) => window.__startMission(c, +i), [job.cid, job.idx]);
  await p.waitForFunction(() => window.__game.active && window.__game.units.length > 0 && window.__game.time < 5, null, { timeout: 1800000 });
  if (perf) { const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); }
  await p.evaluate(installAutoplayer, job.mode);
  const out = await p.evaluate(async ([sec, dt, mode, perf]) => {
    const g = window.__game, rec = window.__saves.rec, ap = window.__ap;
    let res = null, why = '';
    const W = g.__win0, Lz = g.__lose0;
    g.win = (t) => { if (!res && !g.ended) { res = 'win'; why = t; } return W(t); };
    g.lose = (t) => { if (!res && !g.ended) { res = 'lose'; why = t; } return Lz(t); };
    const n = Math.round(sec / dt), w0 = performance.now();
    let apAcc = 0, stepMs = 0, aiMs = 0, maxStep = 0, steps = 0;
    const mai = () => g.mai;
    let aiAcc0 = mai()?.prof?.ms || 0;
    for (let i = 0; i < n; i++) {
      rec.enter();
      try {
        const s0 = performance.now();
        g.time += dt; g.weather?.update(dt); g.stepSim(dt);
        const s1 = performance.now(); stepMs += s1 - s0; maxStep = Math.max(maxStep, s1 - s0); steps++;
        apAcc += dt;
        if (apAcc >= 3 && mode !== 'idle' && !g.ended) { apAcc = 0; ap.S.t = Math.round(g.time); ap.tick(); }
      } finally { rec.exit(); }
      if (i % 10 === 0) g.effects.update(dt * 10);
      if (res && g.ended && g.timers.length === 0) break;
      if (res && g.ended) { if (!g._endT) g._endT = g.time; if (g.time - g._endT > 3) break; }
      if (i % 200 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    aiMs = (mai()?.prof?.ms || 0) - aiAcc0;
    const me = g.localPlayerId, pl = g.playerById(me), st = ap.stats();
    let nan = 0; for (const u of g.units) if (![u.pos.x, u.pos.y, u.pos.z, u.hp].every(Number.isFinite)) nan++;
    const req = g.objectives.filter((o) => !o.optional), opt = g.objectives.filter((o) => o.optional);
    const foeAlive = g.units.filter((u) => u.alive && u.side !== g.localSide && u.side !== 'N' && !u.type.structure).length;
    return { res: res || 'open', why: (why || '').slice(0, 90), t: Math.round(g.time), own: st.own, lost: pl?.stats.lost ?? 0, kills: pl?.stats.kills ?? 0, foe: st.foe, foeAlive,
      obj: `${req.filter((o) => o.state === 'done').length}/${req.length}`, objF: req.filter((o) => o.state === 'failed').length, opt: `${opt.filter((o) => o.state === 'done').length}/${opt.length}`,
      kia: st.kia, marks: st.done, ap: [st.home, st.c, st.tgt, st.cmds], nan, wall: Math.round(performance.now() - w0), stepMs: +(stepMs / Math.max(1, steps)).toFixed(3), maxStep: +maxStep.toFixed(1), aiMsPerStep: +(aiMs / Math.max(1, steps)).toFixed(4), mai: g.mai ? g.mai.statsLine?.() : null, maiMax: g.mai ? +g.mai.prof.max.toFixed(1) : null, maiN: g.mai?.prof.n };
  }, [O.min * 60, perf ? 1 / 60 : O.dt, job.mode, perf]);
  out.lossPct = out.own ? Math.round(100 * out.lost / out.own) : 0;
  out.err = errs.length; out.errs = errs.slice(0, 3); out.bootMs = tBoot; out.loadMs = Date.now() - t0 - (out.wall || 0);
  if (perf) await ctx.close();
  return out;
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  if (spec === 'list' || spec === 'all') {
    const l = await runOne(b, { list: true });
    if (spec === 'list') { for (const c of l) { console.log(c.id); for (const m of c.missions) console.log('   ' + m); } await b.close(); return; }
    O._all = l.flatMap((c) => c.missions.map((_, i) => `${c.id}:${i}`));
  }
  const specs = O._all || spec.split(',');
  const jobs = [];
  for (const s of specs) { const [cid, idx] = s.split(':'); for (const diff of O.diff) for (const mode of O.mode) for (let k = 0; k < O.seeds; k++) jobs.push({ cid, idx: +idx, diff, mode, seed: O.seed + k }); }
  if (O.skip) { // schon gemessene Läufe (deterministisch) überspringen
    const have = new Set();
    for (const f of [].concat(O.skip)) { if (!fs.existsSync(f)) continue; for (const l of fs.readFileSync(f, 'utf8').split('\n')) { if (!l.trim()) continue; try { const r = JSON.parse(l); if (r.res && r.res !== 'FATAL') have.add(`${r.m}|${r.diff}|${r.mode}|${r.seed}`); } catch (e) { /* skip */ } } }
    for (let i = jobs.length - 1; i >= 0; i--) { const j = jobs[i]; if (have.has(`${j.cid}:${j.idx}|${j.diff}|${j.mode}|${j.seed}`)) jobs.splice(i, 1); }
    console.log('SKIP-FILTER: ' + jobs.length + ' Läufe übrig');
  }
  const results = [];
  let next = 0;
  const worker = async () => {
    let bb = O.par > 1 ? await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }) : b;
    while (next < jobs.length) {
      const j = jobs[next++];
      let r;
      try { r = await runOne(bb, j); } catch (e) {
        r = { res: 'FATAL', why: e.message.slice(0, 200) };
        if (bb !== b) { try { await bb.close(); } catch (e2) {} bb = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); }
      }
      const row = { m: `${j.cid}:${j.idx}`, diff: j.diff, mode: j.mode, seed: j.seed, ...r };
      results.push(row);
      console.log('RUN ' + JSON.stringify(row));
      if (O.out) fs.appendFileSync(O.out, JSON.stringify(row) + '\n');
    }
    if (bb !== b) await bb.close();
  };
  await Promise.all(Array.from({ length: Math.max(1, O.par) }, worker));
  await b.close();
  // Zusammenfassung je Mission × Schwierigkeit × Modus
  const key = (r) => `${r.m} ${r.diff} ${r.mode}`;
  const grp = new Map(); for (const r of results) { const k = key(r); if (!grp.has(k)) grp.set(k, []); grp.get(k).push(r); }
  console.log('SUM mission diff mode | siege/läufe | Ø verluste% | Ø ziele | Ø t | fehler');
  for (const [k, rs] of grp) {
    const w = rs.filter((r) => r.res === 'win').length, lp = rs.reduce((s, r) => s + (r.lossPct || 0), 0) / rs.length, tt = rs.reduce((s, r) => s + (r.t || 0), 0) / rs.length;
    console.log(`SUM ${k} | ${w}/${rs.length} | ${lp.toFixed(0)} | ${rs.map((r) => r.obj).join(' ')} | ${tt.toFixed(0)} | ${rs.reduce((s, r) => s + (r.err || 0) + (r.nan || 0), 0)}`);
  }
})().catch((e) => { console.log('FATAL ' + e.message); process.exit(1); });

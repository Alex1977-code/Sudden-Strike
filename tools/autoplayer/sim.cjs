// Testharness für den universellen Missions-Kommandeur (js/game/autoplayer/).
// Spielt Kampagnenmissionen ohne Rendern im schnellen Takt; der Kommandeur führt die Spielerseite ausschließlich über game.command.
//
//   NODE_PATH=/opt/node-tools/node_modules node tools/autoplayer/sim.cjs <missionen> [optionen-json]
//     <missionen>  'ww2-allies:4' · 'ww2-allies:4,ukraine:0' · 'list' · 'all'
//     optionen     { "diff": ["easy","normal"], "mode": "uni", "min": 20, "seed": 4242, "seeds": 3, "dt": 0.2,
//                    "out": "datei.jsonl", "skip": "datei.jsonl", "trace": 60, "hints": true, "reuse": 6, "opts": {…} }
//       mode   uni  = universeller Kommandeur · idle = keine Befehle (Rauchtest) · scan = nur Missionsdaten ausgeben
//       trace  n    = alle n Spielsekunden Lagezeile (Ziele, Plan, Kräfte) + Funk/Alarme in die Ausgabe
//       hints  false = ohne die Hinweisschicht (hints.js) spielen
//       reuse  n    = n Läufe je Seite (Standard 1 = jede Mission auf frischer Seite; größer ist schneller, aber einige Missionen
//                    behalten beim Neustart in derselben Sitzung Zustand, dann hängt das Ergebnis von der Reihenfolge ab)
//       opts   wird an createCommander durchgereicht (z. B. { "period": 2 })
//   Umgebung: ROOT=<Verzeichnis> spielt einen anderen Stand (Standard: diese Arbeitskopie). Kein lokaler HTTP-Server:
//   die Dateien liefert route.cjs per Playwright-Routing (wie orchestrator/v6/a/route_shim.cjs).
// Die Kernarmee ist abgeschaltet (Einstellung coreArmy: false), damit jeder Lauf unabhängig von vorherigen Siegen ist.
// Ausgabe je Lauf „RUN {json}“, am Ende „SUM“. Felder: res win|lose|open · t · own/lost/lossPct · kills · obj erledigt/Pflicht ·
//   objs (id:zustand) · err/nan · hash (Zustandsprüfsumme für den Determinismus-Vergleich) · cmds · apMs (ms Kommandeur je Spielsekunde)
const fs = require('fs');
const { chromium } = require('playwright');
const ROUTE = require('./route.cjs');

const argv = process.argv.slice(2);
const spec = argv[0] || 'list';
const O = Object.assign({ diff: ['easy'], mode: ['uni'], min: 20, seed: 4242, seeds: 1, dt: 0.2, quiet: false, hints: true }, JSON.parse(argv[1] || '{}'));
if (typeof O.diff === 'string') O.diff = [O.diff];
if (typeof O.mode === 'string') O.mode = [O.mode];
const LAUNCH = { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };

let POOL = null;
async function getPage(b) {
  if (POOL && POOL.n < (O.reuse || 1)) { POOL.n++; return POOL; }
  if (POOL) { try { await POOL.ctx.close(); } catch (x) { /* egal */ } POOL = null; }
  const ctx = await b.newContext({ viewport: { width: 800, height: 500 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await ROUTE(ctx);
  const p = await ctx.newPage(); p.setDefaultTimeout(1800000);
  const errs = [];
  p.on('pageerror', (e) => errs.push('PE ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' | ')));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await p.addInitScript(() => { try { localStorage.setItem('steppensturm.settings.v2', JSON.stringify({ quality: 'low', upscale: 'native', bloom: false, shadows: false, coreArmy: false })); } catch (x) { /* egal */ } });
  await p.goto('http://localhost:8765/?unlock=all');
  await p.waitForFunction(() => !!window.__startMission && window.__game, null, { timeout: 1800000 });
  POOL = { ctx, p, errs, n: 1 };
  return POOL;
}

async function runOne(b, job) {
  const E = await getPage(b);
  const { p, errs } = E; errs.length = 0;
  if (job.list) return p.evaluate(() => window.__campaigns.getCampaigns().map((c) => ({ id: c.id, missions: c.missions.map((m, i) => `${i}:${m.id}:${m.title}`) })));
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
      g.on('say', (s, t) => { window.__radio?.push([Math.round(g.time), 'say', String(s), String(t)]); });
      g.on('alert', (t) => { window.__radio?.push([Math.round(g.time), 'alert', '', String(t)]); });
    }
    window.__radio = [];
    g._endT = 0;
  }, [job.diff, job.seed]);
  const t0 = Date.now();
  await p.evaluate(([c, i]) => window.__startMission(c, +i), [job.cid, job.idx]);
  await p.waitForFunction(() => window.__game.active && window.__game.units.length > 0 && window.__game.time < 5, null, { timeout: 1800000 });
  if (job.mode === 'scan') {
    return p.evaluate(() => {
      const g = window.__game, m = g.mission, me = g.localPlayerId;
      const cnt = (l) => { const c = {}; for (const u of l) c[u.type.key] = (c[u.type.key] || 0) + 1; return c; };
      return { id: m.id, title: m.title, size: m.map?.size, side: g.localSide,
        obj: g.objectives.map((o) => `${o.id}${o.optional ? '?' : ''}${o.hidden ? '~' : ''}: ${o.text}`),
        markers: (m.markers || []).map((k) => `${k.label}@${Math.round(k.x)},${Math.round(k.z)} r${k.r}${k.hidden ? ' hidden' : ''}`),
        abilities: (g.playerById(me)?.abilities || []).map((a) => a.id + ':' + a.charges),
        own: cnt(g.units.filter((u) => u.alive && u.owner === me && !u.type.structure)),
        ally: cnt(g.units.filter((u) => u.alive && u.side === g.localSide && u.owner !== me && !u.type.structure)),
        tags: [...new Set(g.units.filter((u) => u.alive && u.side === g.localSide).flatMap((u) => [...u.tags]))],
        bridges: (g.mapobj?.br?.list || []).map((b) => `${b.id}:${b.state}@${Math.round(b.cx)},${Math.round(b.cz)}`),
        preview: m.objectivesPreview, edge: m.friendlyEdge };
    });
  }
  const out = await p.evaluate(async ([sec, dt, mode, trace, hints, copts, cid]) => {
    const g = window.__game, rec = window.__saves.rec;
    let ap = null;
    if (mode === 'uni') {
      const mod = await import('/js/game/autoplayer/index.js');
      ap = mod.createCommander(g, Object.assign({ hints, campaign: cid }, copts || {}));
      window.__cmdr = ap;
    }
    let res = null, why = '';
    const W = g.__win0, Lz = g.__lose0;
    g.win = (t) => { if (!res && !g.ended) { res = 'win'; why = t; } return W(t); };
    g.lose = (t) => { if (!res && !g.ended) { res = 'lose'; why = t; } return Lz(t); };
    const n = Math.round(sec / dt), w0 = performance.now();
    let apMs = 0, apMax = 0, stepMs = 0, steps = 0, trT = 0, rI = 0;
    const lines = [];
    const me = g.localPlayerId;
    const own = new Set();
    const lage = () => {
      const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.structure);
      let cx = 0, cz = 0; for (const u of mine) { cx += u.pos.x; cz += u.pos.z; }
      const vis = g.units.filter((u) => u.alive && u.side !== g.localSide && u.side !== 'N' && !u.type.structure && u.visibleTo(g.localSide)).length;
      return `t${Math.round(g.time)} own ${mine.length}@${mine.length ? Math.round(cx / mine.length) + ',' + Math.round(cz / mine.length) : '-'} vis ${vis} lost ${g.playerById(me)?.stats.lost ?? 0} | ` +
        g.objectives.filter((o) => !o.hidden).map((o) => `${o.id}:${o.state[0]}${o.optional ? '?' : ''}`).join(' ') + (ap ? ' | ' + ap.describe() : '');
    };
    for (let i = 0; i < n; i++) {
      rec.enter();
      try {
        const s0 = performance.now();
        g.time += dt; g.weather?.update(dt); g.stepSim(dt);
        const s1 = performance.now(); stepMs += s1 - s0; steps++;
        if (ap && !g.ended) { ap.update(dt); const d = performance.now() - s1; apMs += d; if (d > apMax) apMax = d; }
      } finally { rec.exit(); }
      for (const u of g.units) if (u.owner === me && !u.type.structure && !own.has(u.id)) own.add(u.id);
      if (trace) {
        trT += dt;
        while (rI < window.__radio.length) { const r = window.__radio[rI++]; lines.push(`  [${r[0]}] ${r[1] === 'say' ? r[2] + ': ' : '⚠ '}${r[3].slice(0, 200)}`); }
        if (trT >= trace) { trT = 0; lines.push(lage()); }
      }
      if (i % 10 === 0) g.effects.update(dt * 10);
      if (res && g.ended && g.timers.length === 0) break;
      if (res && g.ended) { if (!g._endT) g._endT = g.time; if (g.time - g._endT > 3) break; }
      if (i % 100 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    if (trace) lines.push(lage());
    const pl = g.playerById(me);
    let nan = 0, h = 2166136261;
    const mix = (v) => { h ^= v | 0; h = Math.imul(h, 16777619); };
    for (const u of g.units) {
      if (![u.pos.x, u.pos.y, u.pos.z, u.hp].every(Number.isFinite)) nan++;
      mix(Math.round(u.pos.x * 100)); mix(Math.round(u.pos.z * 100)); mix(Math.round(u.hp * 10)); mix(u.alive ? 1 : 0);
    }
    mix(g.units.length); mix(Math.round(g.time * 10));
    const req = g.objectives.filter((o) => !o.optional), opt = g.objectives.filter((o) => o.optional);
    return { res: res || 'open', why: (why || '').slice(0, 90), t: Math.round(g.time), own: own.size, lost: pl?.stats.lost ?? 0, kills: pl?.stats.kills ?? 0,
      obj: `${req.filter((o) => o.state === 'done').length}/${req.length}`, objF: req.filter((o) => o.state === 'failed').length, opt: `${opt.filter((o) => o.state === 'done').length}/${opt.length}`,
      objs: g.objectives.map((o) => o.id + ':' + o.state[0]).join(' '), nan, hash: (h >>> 0).toString(16), cmds: ap ? ap.stats.cmds : 0,
      wall: Math.round(performance.now() - w0), stepMs: +(stepMs / Math.max(1, steps)).toFixed(3), apMs: +(apMs / Math.max(1, g.time)).toFixed(3), apMax: +apMax.toFixed(1),
      hinted: ap ? ap.hinted : false, lines };
  }, [O.min * 60, O.dt, job.mode, O.trace || 0, O.hints !== false, O.opts || null, job.cid]);
  out.lossPct = out.own ? Math.round(100 * out.lost / out.own) : 0;
  out.err = errs.length; out.errs = errs.slice(0, 3); out.loadMs = Date.now() - t0 - (out.wall || 0);
  return out;
}

(async () => {
  let b = await chromium.launch(LAUNCH);
  let all = null;
  if (spec === 'list' || spec === 'all' || /^[a-z0-9-]+:\*$/.test(spec)) {
    const l = await runOne(b, { list: true });
    if (spec === 'list') { for (const c of l) { console.log(c.id); for (const m of c.missions) console.log('   ' + m); } await b.close(); return; }
    all = l.filter((c) => c.id !== 'tutorial' && (spec === 'all' || c.id === spec.split(':')[0])).flatMap((c) => c.missions.map((_, i) => `${c.id}:${i}`));
  }
  const specs = all || spec.split(',');
  const jobs = [];
  for (const s of specs) { const [cid, idx] = s.split(':'); for (const diff of O.diff) for (const mode of O.mode) for (let k = 0; k < O.seeds; k++) jobs.push({ cid, idx: +idx, diff, mode, seed: O.seed + k }); }
  if (O.skip) {
    const have = new Set();
    for (const f of [].concat(O.skip)) { if (!fs.existsSync(f)) continue; for (const l of fs.readFileSync(f, 'utf8').split('\n')) { if (!l.trim()) continue; try { const r = JSON.parse(l); if (r.res && r.res !== 'FATAL') have.add(`${r.m}|${r.diff}|${r.mode}|${r.seed}`); } catch (e) { /* Zeile überspringen */ } } }
    for (let i = jobs.length - 1; i >= 0; i--) { const j = jobs[i]; if (have.has(`${j.cid}:${j.idx}|${j.diff}|${j.mode}|${j.seed}`)) jobs.splice(i, 1); }
    console.log('SKIP-FILTER: ' + jobs.length + ' Läufe übrig');
  }
  const results = [];
  for (const j of jobs) {
    let r;
    try { r = await runOne(b, j); } catch (e) {
      r = { res: 'FATAL', why: e.message.slice(0, 200) };
      try { await b.close(); } catch (e2) { /* egal */ }
      POOL = null; b = await chromium.launch(LAUNCH);
    }
    if (j.mode === 'scan') { console.log('SCAN ' + j.cid + ':' + j.idx + ' ' + JSON.stringify(r, null, 1)); continue; }
    const lines = r.lines || []; delete r.lines;
    const row = { m: `${j.cid}:${j.idx}`, diff: j.diff, mode: j.mode, seed: j.seed, ...r };
    results.push(row);
    for (const l of lines) console.log(l);
    console.log('RUN ' + JSON.stringify(row));
    if (O.out) fs.appendFileSync(O.out, JSON.stringify(row) + '\n');
  }
  await b.close();
  const grp = new Map(); for (const r of results) { const k = `${r.m} ${r.diff} ${r.mode}`; if (!grp.has(k)) grp.set(k, []); grp.get(k).push(r); }
  console.log('SUM mission diff mode | siege/läufe | Ø verluste% | ziele | Ø t | fehler');
  for (const [k, rs] of grp) {
    const w = rs.filter((r) => r.res === 'win').length, lp = rs.reduce((s, r) => s + (r.lossPct || 0), 0) / rs.length, tt = rs.reduce((s, r) => s + (r.t || 0), 0) / rs.length;
    console.log(`SUM ${k} | ${w}/${rs.length} | ${lp.toFixed(0)} | ${rs.map((r) => r.obj).join(' ')} | ${tt.toFixed(0)} | ${rs.reduce((s, r) => s + (r.err || 0) + (r.nan || 0), 0)}`);
  }
})().catch((e) => { console.log('FATAL ' + e.stack); process.exit(1); });

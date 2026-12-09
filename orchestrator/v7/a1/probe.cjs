// V7-E Prüf-Harness: startet eine Kampagnenmission ohne Rendern (wie missionsim.cjs), führt Haken aus und simuliert.
// Aufruf: NODE_PATH=/opt/node-tools/node_modules node probe_e.cjs <cid:idx> <hook.cjs> [json {diff, seed, sec, dt, every}]
// hook.cjs exportiert { pre(g, m) – vor setup (m = Missionsobjekt), post(g, m) – nach dem Laden, tick(g, S) – alle `every` s,
//   fin(g, S) → Rückgabe (JSON) }. Funktionen werden als Text in die Seite übertragen (keine Closures auf Node-Seite).
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROUTE = require('./route.cjs');
const [spec, hookFile, oj] = process.argv.slice(2);
const O = Object.assign({ diff: 'easy', seed: 4242, sec: 300, dt: 0.05, every: 3 }, JSON.parse(oj || '{}'));
const H = require(path.resolve(hookFile));
const src = (f) => { if (!f) return 'null'; const t = f.toString(); return /^(function|async|\(|[A-Za-z_$][\w$]*\s*=>)/.test(t) ? t : 'function ' + t; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 800, height: 500 }, serviceWorkers: 'block' });
  await ROUTE(ctx);
  const p = await ctx.newPage(); p.setDefaultTimeout(1800000);
  const errs = [];
  p.on('pageerror', (e) => errs.push('PE ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' || (O.warn && m.type() === 'warning')) errs.push(m.type() + ': ' + m.text().slice(0, 300)); });
  await p.addInitScript(() => { try { localStorage.setItem('steppensturm.settings.v2', JSON.stringify({ quality: 'low', upscale: 'native', bloom: false, shadows: false })); } catch (e) {} });
  await p.goto('http://localhost:8765/?unlock=all' + (O.qs || ''));
  await p.waitForFunction(() => !!window.__startMission && window.__game, null, { timeout: 600000 });
  const [cid, idx] = spec.split(':');
  await p.evaluate(([diff, seed, cid, idx, pre, post]) => {
    const g = window.__game, rec = window.__saves.rec;
    const m = window.__campaigns.getCampaign(cid).missions[+idx];
    const rl = rec.runLoad.bind(rec); rec.runLoad = (c, s, fn) => rl(c, s || seed, fn);
    const L = g.load.bind(g); g.load = function (mm, o) { this.difficulty = diff; const r = L(mm, o); this.paused = true; return r; };
    g.update = function () {}; g.gr.render = function () {};
    const preF = eval('(' + pre + ')'); window.__postF = eval('(' + post + ')');
    if (preF) preF(g, m);
  }, [O.diff, O.seed, cid, idx, src(H.pre), src(H.post)]);
  await p.evaluate(([c, i]) => window.__startMission(c, +i), [cid, idx]);
  await p.waitForFunction(() => window.__game.active && window.__game.units.length > 0, null, { timeout: 900000 });
  const out = await p.evaluate(async ([sec, dt, every, tick, fin, cid, idx]) => {
    const g = window.__game, rec = window.__saves.rec, S = { log: [] };
    const m = window.__campaigns.getCampaign(cid).missions[+idx];
    let res = null;
    const W = g.win.bind(g), Lz = g.lose.bind(g);
    g.win = (t) => { if (!res) res = 'win ' + g.time.toFixed(0) + ' ' + t; return W(t); };
    g.lose = (t) => { if (!res) res = 'lose ' + g.time.toFixed(0) + ' ' + t; return Lz(t); };
    if (window.__postF) window.__postF(g, m, S);
    const tickF = eval('(' + tick + ')'), finF = eval('(' + fin + ')');
    let acc = 0; const OWN = new Map();
    const n = Math.round(sec / dt);
    for (let i = 0; i < n; i++) {
      rec.enter();
      try {
        g.time += dt; g.weather?.update(dt); g.stepSim(dt);
        acc += dt;
        if (acc >= every && tickF) { acc = 0; tickF(g, S); }
      } finally { rec.exit(); }
      if (i % 10 === 0) { g.effects.update(dt * 10); for (const u of g.units) if (u.alive && u.owner === g.localPlayerId && !u.type.structure && !u.type.air && !u.tags?.has('pris')) OWN.set(u.id, u); } // E2: eigene Einheiten (für Verluste %)
      if (res && g.ended && (S.endT = S.endT || g.time) && g.time - S.endT > 2) break;
      if (i % 200 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    let nan = 0; for (const u of g.units) if (![u.pos.x, u.pos.z, u.hp].every(Number.isFinite)) nan++;
    const dead = [...OWN.values()].filter((u) => !u.alive || u.owner !== g.localPlayerId).length;
    return { res: res || 'open', t: Math.round(g.time), nan, loss: Math.round(100 * dead / Math.max(1, OWN.size)) + '% (' + dead + '/' + OWN.size + ')', obj: g.objectives.map((o) => o.id + ':' + o.state).join(' '), fin: finF ? finF(g, S) : null, log: S.log };
  }, [O.sec, O.dt, O.every, src(H.tick), src(H.fin), cid, idx]);
  out.errs = errs.slice(0, 8);
  console.log(JSON.stringify(out, null, O.pretty ? 1 : 0));
  await b.close();
})().catch((e) => { console.log('FATAL ' + e.stack); process.exit(1); });

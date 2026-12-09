// V5-END (Kopie von v4/end/mrun.cjs, erweitert: Panik/Ende-Protokoll, Skript-Haken o.pre/o.post) – Missionslauf: node mrun.cjs <spec> [opts-json]
//  spec: u:<i> (Ukraine __start), m:<cid>:<i> (__startMission), s:<json> (__startSkirmish)
//  opts: {q:'high'|'medium'|'low', w,h, real:Sek Echtzeit, sim:Sek Spielzeit (stepSim), shot:'pfad.png', dc:true, shotDelay}
const { chromium } = require('playwright');
(async () => {
  const spec = process.argv[2]; const o = Object.assign({ q: 'high', w: 1280, h: 720, real: 5, sim: 0 }, JSON.parse(process.argv[3] || '{}'));
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: o.w, height: o.h }, deviceScaleFactor: 1, ...(o.mobile ? { isMobile: true, hasTouch: true } : {}), serviceWorkers: 'block' });
  await require('/home/user/Sudden-Strike/.claude/worktrees/agent-a521f1e45e6a8a6c5/orchestrator/v7/r2/l3/route.cjs')(ctx); // V6-C
  const p = await ctx.newPage(); p.setDefaultTimeout(900000);
  const errs = [], hosts = new Set(); let crashed = false;
  p.on('crash', () => { crashed = true; });
  p.on('pageerror', (e) => errs.push('PE ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 3).join(' | ')));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  p.on('request', (r) => { try { hosts.add(new URL(r.url()).host); } catch (e) {} });
  await p.addInitScript((q) => { try { localStorage.setItem('steppensturm.settings.v2', JSON.stringify({ quality: q, upscale: 'native', bloom: true, shadows: true })); } catch (e) {} }, o.q);
  await p.goto('http://localhost:8765/?unlock=all');
  await p.waitForFunction(() => !!window.__startMission && window.__game, null, { timeout: 300000 });
  await p.waitForTimeout(500);
  const t0 = Date.now();
  const [k, ...rest] = spec.split(':');
  if (k === 'u') await p.evaluate((i) => window.__start(+i), rest[0]);
  else if (k === 'm') await p.evaluate(([c, i]) => window.__startMission(c, +i), rest);
  else await p.evaluate((s) => window.__startSkirmish(s), JSON.parse(rest.join(':')));
  await p.waitForFunction(() => window.__game.active && window.__game.units.length > 0, null, { timeout: 900000 });
  const loadMs = Date.now() - t0;
  await p.evaluate(() => { const g = window.__game; window.__ev = { panic: [], end: null, msgs: [] }; const me = g.localPlayerId;
    g.on('panic', (u) => { if (u.owner === me) window.__ev.panic.push(+g.time.toFixed(1)); });
    g.on('end', (w, t) => { window.__ev.end = { win: w, text: t, t: +g.time.toFixed(1) }; });
    const on = g.notify?.bind(g); if (on) g.notify = (to, kind, ...a) => { try { if (window.__ev.msgs.length < 80) window.__ev.msgs.push([+g.time.toFixed(1), kind, String(a[0]).slice(0, 80)]); } catch (e) {} return on(to, kind, ...a); }; });
  // Briefing/Overlay schließen, falls vorhanden
  await p.waitForTimeout(1500);
  const out = { spec, q: o.q, loadMs };
  if (o.camDist) { await p.evaluate((d) => { const c = window.__game.camera; c.reset(c.target.x, c.target.z, d, c.yaw); c.update?.(0.016); }, o.camDist); await p.waitForTimeout(1500); }
  if (o.pre) out.pre = await p.evaluate(o.pre);
  if (o.dc) {
    out.dc = await p.evaluate(() => {
      const g = window.__game, r = g.gr.renderer; const was = g.paused; g.paused = true; g.camera.update?.(0.016);
      r.info.autoReset = false; g.gr.render(0.016); r.info.reset(); g.gr.render(0.016);
      const v = { calls: r.info.render.calls, tris: r.info.render.triangles, geos: r.info.memory.geometries, tex: r.info.memory.textures };
      r.info.autoReset = true; g.paused = was; return v;
    });
  }
  if (o.shot) { await p.waitForTimeout(o.shotDelay || 2500); await p.screenshot({ path: o.shot }); }
  if (o.near) {
    await p.evaluate(([d, pine]) => { const g = window.__game, me = g.localPlayerId; const mine = g.units.filter((u) => u.alive && u.owner === me && !u.type.air);
      const veh = mine.filter((u) => u.type.vehicle && !u.type.structure); const pickU = veh[Math.floor(veh.length / 2)] || mine[0] || g.units[0];
      let fx = pickU.pos.x, fz = pickU.pos.z;
      if (pine) { const tr = g.terrain.objects.trees.filter((t) => t.kind === 1); const t = tr[Math.floor(tr.length / 2)]; if (t) { fx = t.x ?? t[0]; fz = t.z ?? t[1]; } }
      g.camera.reset(fx, fz, d, g.camera.yaw); }, [o.nearDist || 30, !!o.pine]);
    await p.waitForTimeout(o.shotDelay || 3000); await p.screenshot({ path: o.near });
  }
  if (o.real) await p.waitForTimeout(o.real * 1000);
  if (o.sim) {
    out.simWall = await p.evaluate(async (sec) => {
      const g = window.__game; g.paused = true; const dt = 0.05, n = Math.round(sec / dt), w0 = performance.now();
      for (let i = 0; i < n; i++) { g.time += dt; g.stepSim(dt); if (i % 10 === 0) g.effects.update(dt * 10); if (i % 200 === 0) await new Promise((r) => setTimeout(r, 0)); }
      g.paused = false; return Math.round(performance.now() - w0);
    }, o.sim);
    await p.waitForTimeout(3000);
  }
  if (o.post) out.post = await p.evaluate(o.post);
  if (o.shot2) { await p.screenshot({ path: o.shot2 }); }
  Object.assign(out, await p.evaluate(() => {
    const g = window.__game; let nan = 0; const bad = [];
    for (const u of g.units) if (![u.pos.x, u.pos.y, u.pos.z, u.hp].every(Number.isFinite)) { nan++; if (bad.length < 3) bad.push(u.type?.id || u.typeId); }
    const cam = g.camera?.cam || g.camera?.camera; const camOk = cam ? [cam.position.x, cam.position.y, cam.position.z].every(Number.isFinite) : null;
    return { ev: window.__ev, time: +g.time.toFixed(1), units: g.units.length, alive: g.units.filter((u) => u.alive).length, nan, bad, camOk, ended: !!g.ended };
  }));
  out.crashed = crashed; out.errors = errs.length; out.errs = errs.slice(0, 5);
  out.hosts = [...hosts].filter((h) => h && h !== 'localhost:8765');
  console.log('RESULT ' + JSON.stringify(out));
  await b.close();
})().catch((e) => { console.log('FATAL ' + e.message.slice(0, 400)); process.exit(1); });

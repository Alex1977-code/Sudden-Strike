// K1: Welche Kampagnenmissionen spielen nachts? Je Mission: Startzeit, Uhrgeschwindigkeit, Nachtanteil (nightF) bei 0/10/20/30 Spielminuten
// und daraus der Fernglasfaktor (weather.binoMul: 1 − BINO_NIGHT·nightRed; moderne Infanterie mit Nachtsicht ein Drittel davon). Aufruf: NODE_PATH=… node nacht_scan.cjs [out.json]
const { chromium } = require('playwright');
const ROUTE = require('../../../tools/autoplayer/route.cjs');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 640, height: 400 }, serviceWorkers: 'block' });
  await ROUTE(ctx);
  const p = await ctx.newPage(); p.setDefaultTimeout(600000);
  await p.addInitScript(() => { try { localStorage.setItem('steppensturm.settings.v2', JSON.stringify({ quality: 'low', upscale: 'native', bloom: false, shadows: false, coreArmy: false })); } catch (x) { /* egal */ } });
  await p.goto('http://localhost:8765/?unlock=all');
  await p.waitForFunction(() => !!window.__startMission && window.__game, null, { timeout: 600000 });
  const list = await p.evaluate(() => window.__campaigns.getCampaigns().map((c) => ({ id: c.id, n: c.missions.length })));
  const out = [];
  for (const c of list) for (let i = 0; i < c.n; i++) {
    await p.evaluate(() => { const g = window.__game; g.update = function () {}; g.gr.render = function () {}; });
    await p.evaluate(([cid, k]) => window.__startMission(cid, k), [c.id, i]);
    await p.waitForFunction(() => window.__game.active && window.__game.units.length > 0, null, { timeout: 600000 });
    const r = await p.evaluate(async () => {
      const g = window.__game, W = g.weather, m = g.mission;
      const { sunAt, BINO_NIGHT } = await import('/js/engine/weather.js');
      const nv = m.era === 'modern' ? 3 : 1; // Beobachter-Infanterie mit Nachtsicht (modern)
      const sm = (a, b2, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b2 - a))); return t * t * (3 - 2 * t); };
      const nf = (T) => {
        if (!W.hasTime) return W.base?.night ? 1 : 0;
        const h = (W.hours + T * (W.speed || 0) / 3600) % 24;
        return 1 - sm(-14, -3, sunAt(h, W.season).elev);
      };
      const at = [0, 600, 1200, 1800].map((T) => Math.round(nf(T) * 100) / 100);
      return { id: m.id, title: m.title, era: m.era, start: m.time?.start || null, speed: W.speed || 0, hasTime: !!W.hasTime, nightF: at, binoMul: at.map((f) => Math.round((1 - (BINO_NIGHT || 0) * Math.round(0.3 * f * 50) / 50 / nv) * 100) / 100) };
    });
    r.campaign = c.id; r.idx = i;
    out.push(r);
    if (Math.max(...r.nightF) > 0.05) console.log('NACHT', JSON.stringify(r));
  }
  if (process.argv[2]) require('fs').writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
  console.log('MISSIONEN', out.length, 'NACHT', out.filter((r) => Math.max(...r.nightF) > 0.05).length);
  await b.close();
})().catch((e) => { console.log('FATAL ' + e.message); process.exit(1); });

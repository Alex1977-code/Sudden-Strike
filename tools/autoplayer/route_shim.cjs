// Wie orchestrator/v6/a/route_shim.cjs, aber auf DIESE Arbeitskopie gerichtet (oder ROOT=<Verzeichnis>):
// jeder mit Playwright gestartete Browser liefert http://localhost:8765/* aus den Dateien der Arbeitskopie.
// Nutzung: NODE_OPTIONS="--require <arbeitskopie>/tools/autoplayer/route_shim.cjs" node run.cjs …
const addRoute = require('./route.cjs');
const pw = require('playwright');
const launch0 = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = async (...a) => {
  const b = await launch0(...a);
  const nc = b.newContext.bind(b);
  b.newContext = async (...o) => { const c = await nc(...o); await addRoute(c); return c; };
  b.newPage = async (...o) => { const c = await b.newContext(...o); return c.newPage(); };
  return b;
};

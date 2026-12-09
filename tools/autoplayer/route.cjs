// Liefert http://localhost:8765/* per Playwright-Routing direkt aus einer Arbeitskopie (kein lokaler HTTP-Server).
// Gleiches Verfahren wie der Routing-Shim orchestrator/v6/a/route_shim.cjs, aber mit wählbarem Wurzelverzeichnis:
// ROOT=<Verzeichnis> (Umgebung) oder Standard = diese Arbeitskopie (zwei Ebenen über tools/autoplayer).
const fs = require('fs'), path = require('path');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.wasm': 'application/wasm', '.txt': 'text/plain', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.woff2': 'font/woff2' };
const ROOT = path.resolve(process.env.ROOT || path.join(__dirname, '../..'));
module.exports = async (target) => {
  await target.route(/^http:\/\/localhost:8765\//, async (route) => {
    const u = new URL(route.request().url());
    let p = decodeURIComponent(u.pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, path.normalize(p).replace(/^([/\\])+/, ''));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' } });
  });
};
module.exports.ROOT = ROOT;

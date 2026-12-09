// V6-C: Spiel ohne lokalen HTTP-Server ausliefern – Playwright fängt http://localhost:8765/* ab und liefert Dateien aus ROOT
// (Standard: Repo; Vorher-Stand: ROOT=<Schnappschuss>). Nutzung: await require('./route.cjs')(pageOderContext)
const fs = require('fs'), path = require('path');
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.wasm': 'application/wasm', '.txt': 'text/plain', '.ico': 'image/x-icon' };
module.exports = async (target) => {
  const ROOT = process.env.ROOT || path.resolve(__dirname, '../../..'); // Standard: die Arbeitskopie, in der dieses Verzeichnis liegt
  await target.route(/^http:\/\/localhost:8765\//, async (route) => {
    const u = new URL(route.request().url());
    let p = decodeURIComponent(u.pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, path.normalize(p).replace(/^([/\\])+/, ''));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' } });
  });
};

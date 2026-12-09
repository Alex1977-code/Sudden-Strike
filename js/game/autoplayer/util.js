// Universeller Missions-Kommandeur – kleine Hilfsfunktionen (rein rechnerisch, kein Zufall).
export const d2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
export const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const GOLD = 2.399963;
// Schlüssel eines Orts (Marker/Hinweis) für Merkzettel
export const skey = (s) => Math.round(s.x) + ':' + Math.round(s.z);

// Text für den Wortvergleich vereinheitlichen (Umlaute, Kleinschreibung, Satzzeichen)
export function norm(s) {
  return String(s || '').toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
const STOP = new Set(('der die das den dem des ein eine einen einem einer und oder mit von vom zum zur zu im in am an auf aus bei bis vor nach uber unter durch gegen ohne fur '
  + 'nicht kein keine mindestens hochstens mehr als alle beide beiden dann bevor sobald ist sind wird werden darf nie ganz noch sich '
  + 'halten nehmen einnehmen besetzen sichern ausschalten zerstoren bringen erreichen raumen schutzen stellung gegner gegnerischen feind feindliche feindlichen '
  + 'den des ein vor bei von bis zum zur mit und aus auf '
  + 'eigene sudlich nordlich ostlich westlich norden suden osten westen nord sud ost west optional mann soldaten').split(' '));
export function tokens(s) {
  return norm(s).split(' ').filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !STOP.has(w));
}
// Ähnlichkeit zweier Texte: gemeinsame Wortstämme (Teilwort ab 4 Zeichen, Zahlen exakt); 0 = nichts gemeinsam
export function overlap(a, b) {
  const ta = tokens(a), tb = tokens(b);
  let s = 0;
  for (const x of ta) for (const y of tb) {
    if (x === y) { s += /^\d+$/.test(x) ? 1.5 : 2; continue; }
    if (/^\d+$/.test(x) || /^\d+$/.test(y)) continue;
    if (x.length < 4 || y.length < 4) { if (x.length === 3 && y.endsWith(x) || y.length === 3 && x.endsWith(y)) s += 1; continue; }
    const sx = x.slice(0, Math.max(4, x.length - 2)), sy = y.slice(0, Math.max(4, y.length - 2));
    if (y.includes(sx) || x.includes(sy)) s += 1;
  }
  return s;
}
// Himmelsrichtung im Text → Einheitsvektor (Norden = −z, Osten = +x); null, wenn keine genannt ist
export function compass(text) {
  let x = 0, z = 0;
  const SUF = '(en|lich\\w*|ufer|rand|hohe|hang|flanke|teil|seite|tor|wald)?';
  const rxEW = new RegExp('^(nord|sud)?(ost|west)' + SUF + '$'), rxNS = new RegExp('^(nord|sud)(ost|west)?' + SUF + '$');
  for (const w of norm(text).split(' ')) {
    const a = rxEW.exec(w), b = rxNS.exec(w);
    if (a) x += a[2] === 'ost' ? 1 : -1;
    if (b) z += b[1] === 'nord' ? -1 : 1;
  }
  if (!x && !z) return null;
  const l = Math.hypot(x, z);
  return [x / l, z / l];
}

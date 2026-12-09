// Zielklassifikation: Was verlangt ein Missionsziel? Gelesen wird nur, was auch der Spieler sieht:
// Zieltext (deutsch), Missionsmarker (Beschriftung, Lage, Radius), Zustand. Ergebnis je Ziel eine „Aufgabe“
// { id, kind, flags, spots:[{x,z,r,label}], optional, text }.
import { overlap, compass, norm } from './util.js';

export const KIND = {
  HOLD: 'hold',         // Ort/Objekt halten, verteidigen, Zeit überstehen
  CAPTURE: 'capture',   // Ort nehmen/besetzen/säubern
  DESTROY: 'destroy',   // bestimmte Gegner/Anlagen ausschalten
  REACH: 'reach',       // mit eigenen Kräften einen Ort erreichen (Ausbruch, Rückzug, Anlanden)
  ESCORT: 'escort',     // Kolonne/Transporte durchbringen
  ENG: 'eng',           // Pionieraufgabe am Ort (räumen, entschärfen, sprengen, Brücke schlagen)
  LIMIT: 'limit',       // Nebenbedingung (Verluste begrenzen …) – keine eigene Handlung
  UNKNOWN: 'unknown',
};

const RX = {
  limit: /hochstens|nicht mehr als|keine (schweren )?schaden|kein haftling|unentdeckt|nie ganz|uberleb|am leben|nicht verlieren|kommt zu schaden|(mindestens|alle) .*(erhalten|behalten|kehren zuruck|kommen durch|kommen an)|^alle (drei|vier|\d+) (lkw|verwundeten)|^alle \w+ lkw$|retten$/,
  eng: /pionier|sprengladung|entscharf|\bsperren?\b|sprengfallen|notbrucke|ponton|instand setzen|sprengen|zunden|\w*minen\b/,
  hold: /\bhalten\b|\bhalt\b|schutzen|verteidig|durchhalten|darf nicht fallen|abwehren|einsatzbereit|nicht .*durchbrechen|entladen|verladen|uberstehen/,
  escort: /(lkw|kolonne|konvoi|karawane|nachschubfahrten|transporte|verwundete).*(bringen|durchbringen)|(bringen).*(lkw|kolonne|konvoi)/,
  reach: /erreichen|anlanden|ubersetzen|zuruckkehren|zuruck ins|zuruck .*bringen|sammeln|sammelpunkt|entkommen|nachziehen|ausbruch|ruckzug|ostufer|westrand|abholpunkt/,
  capture: /einnehmen|nehmen|besetzen|saubern|raumen|erobern|sichern|beziehen|durchbrechen|freimachen|offnen|einrichten|\bbrechen\b/,
  destroy: /zerstor|ausschalten|vernicht|abschiessen|versenken|aufreiben|zerschlagen|stoppen|aufhalten|abfangen|aufspuren/,
};

// Zieltext → Art + Merkmale (ein Ziel kann mehreres verlangen: „einnehmen und halten“, „halten, dann nachziehen“)
export function kindOf(text) {
  const t = norm(text);
  const f = {};
  for (const k in RX) if (RX[k].test(t)) f[k] = true;
  let kind = KIND.UNKNOWN;
  if (f.limit && !f.escort && !f.reach && !f.capture && !f.destroy && !f.eng) kind = KIND.LIMIT;
  else if (f.escort) kind = KIND.ESCORT;
  else if (f.eng && !f.hold && (!f.capture || /raumen|entfernen/.test(t)) && !/einnehmen|besetzen|brechen/.test(t)) kind = KIND.ENG;
  else if (f.capture) kind = KIND.CAPTURE;
  else if (f.destroy) kind = KIND.DESTROY;
  else if (f.hold) kind = KIND.HOLD;
  else if (f.reach) kind = KIND.REACH;
  else if (f.eng) kind = KIND.ENG;
  else if (f.limit) kind = KIND.LIMIT;
  if (/darf nicht fallen|nicht verlieren|durchbruche|nicht .*durchbrechen/.test(t)) { kind = KIND.HOLD; f.hold = true; f.capture = false; }
  // „aufhalten“ heißt: in der bezogenen Stellung abfangen (Sperre, Hinterhalt) – nicht hinterherlaufen
  if (/\baufhalten\b/.test(t) && !f.capture) { kind = KIND.HOLD; f.hold = true; }
  f.hunt = /aufreiben|zerschlagen|vernicht/.test(t);
  // „halten, dann … nachziehen/übersetzen“: erst halten; der Marsch folgt, wenn die Mission ihn freigibt
  f.bridge = /notbrucke|ponton|instand setzen/.test(t);
  f.clear = /\bsperren?\b|entscharf|entfernen|minen|sprengfallen/.test(t);
  f.blow = /sprengen|zunden/.test(t);
  return { kind, flags: f };
}

// Zähler „(1/3)“ im Zieltext → [erledigt, nötig] oder null
export function counterOf(text) {
  const m = /(\d+)\s*\/\s*(\d+)/.exec(text);
  return m ? [+m[1], +m[2]] : null;
}
// Zieltext ohne Zähler, Zeiten und Klammerzusätze mit Zahlen (die würden beim Markervergleich täuschen)
export function cleanText(text) {
  return String(text).replace(/\([^)]*\d[^)]*\)/g, ' ').replace(/\d+\s*\/\s*\d+/g, ' ').replace(/\d+:\d+/g, ' ');
}

// Marker, die zum Zieltext passen (Wortstamm-Vergleich). Mehrere möglich („Höhen besetzen (0/3)“): bei einem Zähler n
// die n besten, sonst alle, die mindestens halb so gut passen wie der beste. Beste zuerst.
export function matchMarkers(text, markers) {
  const cnt = counterOf(text), t = cleanText(text);
  const sc = markers.map((m, i) => ({ m, i, s: overlap(t, m.label || m.name) })).filter((e) => e.s >= 1);
  if (!sc.length) return [];
  sc.sort((a, b) => b.s - a.s || a.i - b.i);
  const best = sc[0].s;
  if (cnt && cnt[1] >= 2) return sc.slice(0, Math.max(cnt[1], sc.filter((e) => e.s >= best * 0.5).length)).map((e) => e.m);
  return sc.filter((e) => e.s >= Math.max(1, best * 0.5)).map((e) => e.m);
}

// Aufgabe aus einem Ziel bauen. hint = optionaler Eintrag der Hinweisschicht (überschreibt Art/Ort).
// world: { half, places (benannte Kartenobjekte), near(x, z, r) → stehen dort eigene Truppen? }
export function taskFor(o, markers, hint, world) {
  const c = kindOf(o.text);
  let kind = c.kind;
  const flags = c.flags;
  let spots = [];
  const mk = (m) => ({ x: m.x, z: m.z, r: m.r || 16, label: m.label || m.name || '', color: m.color || '' });
  if (hint) {
    if (hint.kind) kind = hint.kind;
    if (hint.flags) Object.assign(flags, hint.flags);
    if (hint.at) spots = (Array.isArray(hint.at[0]) ? hint.at : [hint.at]).map(([x, z, r]) => ({ x, z, r: r || 16, label: 'hint' }));
    if (hint.marker) { const rx = new RegExp(hint.marker, 'i'); spots = markers.filter((m) => rx.test(m.label)).map(mk); }
  }
  const fixed = spots.length > 0 || !!(hint && hint.nospot);
  if (!fixed && kind !== KIND.LIMIT) {
    spots = matchMarkers(o.text, markers).map(mk);
    // kein Marker: benannte Orte der Karte (Ortschaft, Höhe, Brücke …), nur bei klarer Namensgleichheit
    if (!spots.length && world?.places?.length) {
      const t = cleanText(o.text);
      const pl = world.places.map((p) => ({ p, s: overlap(t, p.name) })).filter((e) => e.s >= 2).sort((a, b) => b.s - a.s);
      if (pl.length) spots = [mk(pl[0].p)];
    }
  }
  // „X schützen“ / „X darf nicht fallen“: X ist ein eigenes Objekt (Anlage, Gefechtsstand, Radar) → Halteort dort, wo es steht
  if (!spots.length && !fixed && kind === KIND.HOLD && world?.assets?.length) {
    const t = cleanText(o.text);
    const as = world.assets.map((u) => ({ u, s: overlap(t, u.name) })).filter((e) => e.s >= 2).sort((a, b) => b.s - a.s || a.u.id - b.u.id);
    if (as.length) spots = as.filter((e) => e.s >= as[0].s).slice(0, 3).map((e) => ({ x: e.u.pos.x, z: e.u.pos.z, r: 22, label: e.u.name }));
  }
  // Himmelsrichtung im Text („im Nordwesten“) als grober Suchraum, wenn kein Ort passt
  if (!spots.length && !fixed && (kind === KIND.DESTROY || kind === KIND.CAPTURE)) {
    const dir = compass(o.text);
    if (dir && world) { const h = world.half * 0.6; spots = [{ x: dir[0] * h, z: dir[1] * h, r: 40, label: 'Richtung', vague: true }]; }
  }
  return { id: o.id, kind, flags, spots, optional: !!o.optional, text: o.text, hint: hint || null, count: counterOf(o.text) };
}

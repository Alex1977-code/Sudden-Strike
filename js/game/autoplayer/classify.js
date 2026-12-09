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
  eng: /pionier|sprengladung|entscharf|raumen|\bsperren?\b|notbrucke|ponton|instand setzen|sprengen|zunden|minen/,
  hold: /\bhalten\b|\bhalt\b|schutzen|verteidig|durchhalten|darf nicht fallen|abwehren|einsatzbereit|nicht .*durchbrechen|entladen|verladen|uberstehen/,
  escort: /(lkw|kolonne|konvoi|karawane|nachschubfahrten|transporte|verwundete).*(bringen|durchbringen)|(bringen).*(lkw|kolonne|konvoi)/,
  reach: /erreichen|anlanden|ubersetzen|zuruckkehren|zuruck ins|zuruck .*bringen|sammeln|sammelpunkt|entkommen|nachziehen|ausbruch|ruckzug|ostufer|westrand|abholpunkt/,
  capture: /einnehmen|nehmen|besetzen|saubern|erobern|sichern|beziehen|durchbrechen|freimachen|offnen|einrichten|brechen/,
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
  else if (f.eng && !f.capture && !f.hold) kind = KIND.ENG;
  else if (f.capture) kind = KIND.CAPTURE;
  else if (f.destroy) kind = KIND.DESTROY;
  else if (f.hold) kind = KIND.HOLD;
  else if (f.reach) kind = KIND.REACH;
  else if (f.eng) kind = KIND.ENG;
  else if (f.limit) kind = KIND.LIMIT;
  if (/darf nicht fallen|nicht verlieren/.test(t)) { kind = KIND.HOLD; f.hold = true; }
  // „halten, dann … nachziehen/übersetzen“: erst halten; der Marsch folgt, wenn die Mission ihn freigibt
  f.bridge = /notbrucke|ponton|instand setzen/.test(t);
  f.clear = /raumen|\bsperren?\b|entscharf|entfernen|minen/.test(t);
  f.blow = /sprengen|zunden/.test(t);
  return { kind, flags: f };
}

// Marker, die zum Zieltext passen (Wortstamm-Vergleich). Mehrere möglich („Höhen besetzen (0/3)“).
export function matchMarkers(text, markers) {
  const sc = markers.map((m) => ({ m, s: overlap(text, m.label) }));
  const best = Math.max(0, ...sc.map((e) => e.s));
  if (best < 1) return [];
  return sc.filter((e) => e.s >= Math.max(1, best * 0.5)).map((e) => e.m);
}

// Aufgabe aus einem Ziel bauen. hint = optionaler Eintrag der Hinweisschicht (überschreibt Art/Ort).
export function taskFor(o, markers, hint, world) {
  const c = kindOf(o.text);
  let kind = c.kind;
  const flags = c.flags;
  let spots = [];
  const mk = (m) => ({ x: m.x, z: m.z, r: m.r || 16, label: m.label || '' });
  if (hint) {
    if (hint.kind) kind = hint.kind;
    if (hint.flags) Object.assign(flags, hint.flags);
    if (hint.at) spots = (Array.isArray(hint.at[0]) ? hint.at : [hint.at]).map(([x, z, r]) => ({ x, z, r: r || 16, label: 'hint' }));
    if (hint.marker) { const rx = new RegExp(hint.marker, 'i'); spots = markers.filter((m) => rx.test(m.label)).map(mk); }
  }
  if (!spots.length && !(hint && hint.nospot)) spots = matchMarkers(o.text, markers).map(mk);
  // Himmelsrichtung im Text („im Nordwesten“) als grober Suchraum, wenn kein Marker passt
  let dir = null;
  if (!spots.length && (kind === KIND.DESTROY || kind === KIND.CAPTURE)) dir = compass(o.text);
  if (dir && world) { const h = world.half * 0.6; spots = [{ x: dir[0] * h, z: dir[1] * h, r: 40, label: 'richtung', vague: true }]; }
  return { id: o.id, kind, flags, spots, optional: !!o.optional, text: o.text, hint: hint || null };
}

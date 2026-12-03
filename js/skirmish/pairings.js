// V3-R3: Gefechte für alle Epochen – Paarungen (Epoche + Fraktionen beider Teams).
// Die Teams behalten intern die Seiten-IDs 'UA' (Süden) und 'RU' (Norden); Anzeige-Name, Kurzname, Farbe und
// Fahnen-Icon (ohne verbotene Symbole) kommen aus der Paarung. 'modern' (Ukraine – Russland) wird in skirmish.js aus den
// bisherigen Tabellen (ARMIES/ABIL/REINF …) zusammengesetzt und bleibt unverändert.
//
// Je Paarung: armies/abil/reinf je Rolle und Team, reserve, supply (Ersatz-Lkw), crew (Besatzung bei Ausstieg),
// rifles (Schützen, die bei großen Gefechten gekürzt bzw. von der KI aufgesessen werden), para (Fallschirmtrupp am
// Hauptpunkt; null = zwei Einheiten mehr in der Kolonne), hp (Gefechts-HP-Faktoren je Typ), teamHp (Ausgleich je Team:
// { inf, veh }), conceal (Tarnung stehender Fahrzeuge im Wald), roles (Rollenbeschreibung je Epoche), map (Kartenstil,
// siehe MAP_STYLES in maps.js).
import * as THREE from 'three';
import { UNIT_TYPES, registerUnitTypes } from '../game/unitTypes.js';
import { ABILITIES } from '../game/abilities.js';
import { registerModel, MODEL_KIT } from '../game/models.js';
import { srand as rand } from '../engine/util.js'; // V3-R1/R3: Fähigkeiten laufen im Simulationsschritt – Zufall aus dem Sim-Strom
import { airMission, AIRCRAFT_MODELS } from '../engine/aircraft.js';
import '../eras/index.js'; // Epochen-Typen und -Fähigkeiten müssen registriert sein

// ---------------------------------------------------------------- Besatzungen je Fraktion (Ausstieg aus Fahrzeugen)
const CREW = { desc: 'Ausgestiegene Fahrzeugbesatzung. Kann verlassene Fahrzeuge übernehmen.', name: 'Besatzung', icon: '🧑‍✈️', cls: 'inf', hp: 45, armor: 'soft', speed: 4.2, sight: 27, radius: 0.8, weapons: ['pistol'], conceal: 0.38, isCrew: true, hidden: true };
const crewTypes = {};
for (const [k, fac, era, model, wm] of [
  ['ww2_us_crew', 'US', 'ww2', 'ww2_us_officer'], ['ww2_uk_crew', 'UK', 'ww2', 'ww2_uk_officer'], ['ww2_su_crew', 'SU', 'ww2', 'ww2_su_officer'], ['ww2_de_crew', 'DE', 'ww2', 'ww2_de_officer'],
  ['af_bw_crew', 'BW', 'afghan', 'af_soldier_BW', 'jtac'], ['af_sa_crew', 'SA', 'afghan', 'af_soldier_SA', 'jtac'], ['af_tal_crew', 'TAL', 'afghan', 'af_soldier_TAL', 'rifle'], ['af_muj_crew', 'MUJ', 'afghan', 'af_soldier_MUJ', 'rifle'],
]) if (!UNIT_TYPES[k]) crewTypes[k] = { ...CREW, era, faction: fac, model, ...(wm ? { weaponModel: wm } : {}) };
// Epochentypische Eroberungspunkte (einfache neue Modelle, siehe unten): Funkstation (WK2), Außenposten (Afghanistan)
crewTypes.cp_fieldradio = { name: 'Funkstation', icon: '📡', cls: 'struct', model: 'cp_fieldradio', hp: 1e9, armor: 'struct', sight: 0, radius: 1, weapons: [], neutral: true, cp: true };
crewTypes.cp_outpost = { name: 'Außenposten', icon: '🏰', cls: 'struct', model: 'cp_outpost', hp: 1e9, armor: 'struct', sight: 0, radius: 2.2, weapons: [], neutral: true, cp: true };
registerUnitTypes(Object.fromEntries(Object.entries(crewTypes).filter(([k]) => !UNIT_TYPES[k])));

// ---------------------------------------------------------------- Neue Punkt-Modelle (über die Modell-Registry)
// Besitzerfarben: r.owner = { a, b } (Materialien je Instanz, nicht zusammengeführt: userData.noWreck), skirmish.js färbt
// sie in den Farben der Paarung; r.flag wird von animateSkirmish bewegt.
function ownerParts() {
  const a = new THREE.MeshStandardMaterial({ color: 0x8c9096, roughness: 0.7, side: THREE.DoubleSide });
  const b = new THREE.MeshStandardMaterial({ color: 0x8c9096, roughness: 0.7, side: THREE.DoubleSide });
  return { a, b, set(hexA, hexB) { a.color.set(hexA); b.color.set(hexB ?? hexA); const em = hexA === '#8c9096' ? 0 : 0.18; a.emissive.set(hexA).multiplyScalar(em); b.emissive.set(hexB ?? hexA).multiplyScalar(em); } };
}
function flagPole(K, g, om, x, z, h) {
  const { cyl, add, boxG, M } = K;
  cyl(g, 0.08, 0.11, h, M.darkMetal, x, h / 2, z, 0, 0, 0, 6);
  const flag = new THREE.Group(); flag.position.set(x, h - 1.0, z); g.add(flag);
  for (const [m, y] of [[om.a, 0.45], [om.b, -0.45]]) { const f = add(flag, boxG(2.8, 0.9, 0.04), m, 1.45, y, 0); f.userData.noWreck = true; }
  return flag;
}
registerModel('cp_fieldradio', (side, type, K) => {
  const { box, cyl, M } = K;
  const g = new THREE.Group(), om = ownerParts();
  // Holzmast mit Abspannung und Drahtantenne, Funkzelt, Kisten, Feldkabeltrommel
  cyl(g, 0.16, 0.24, 16, M.wood, 0, 8, 0, 0, 0, 0, 7);
  cyl(g, 0.1, 0.1, 5, M.wood, 0, 15, 0, 0, 0, Math.PI / 2, 5);
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + 0.4, ax = Math.cos(a) * 8, az = Math.sin(a) * 8, mx = ax / 2, mz = az / 2;
    const len = Math.hypot(8, 14), ang = Math.atan2(8, 14);
    const w = cyl(g, 0.025, 0.025, len, M.darkMetal, mx, 7.2, mz, 0, 0, 0, 3); w.rotation.set(0, -a + Math.PI / 2, 0); w.rotateX(ang);
    box(g, 0.5, 0.3, 0.5, M.wood, ax, 0.15, az);
  }
  box(g, 5, 2.2, 4, M.tent, -5, 1.1, 4); box(g, 5.6, 0.15, 4.6, M.tent, -5, 2.3, 4, 0.04, 0, 0);
  for (let i = 0; i < 3; i++) box(g, 1.1, 0.7, 0.8, M.crate, 3 + i * 1.2, 0.35, 4.5);
  cyl(g, 0.45, 0.45, 0.6, M.wood, 4, 0.45, -3, Math.PI / 2, 0, 0, 10);
  const flag = flagPole(K, g, om, 2.5, -4, 9);
  return { root: g, height: 16, owner: om, setOwner: () => {}, flag, rotors: [] };
});
registerModel('cp_outpost', (side, type, K) => {
  const { box, cyl, M } = K;
  const g = new THREE.Group(), om = ownerParts();
  // Kleiner Außenposten: Ring aus Schutzwall-Körben (Sandfarbe), Wachturm, Zelt, Funkmast, Fahne
  const sand = M.sandbag || M.sand;
  const R = 9;
  for (let k = 0; k < 16; k++) {
    if (k === 4 || k === 12) continue; // zwei Zufahrten
    const a = k / 16 * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R;
    box(g, 3.4, 1.8, 1.4, sand, x, 0.9, z, 0, -a + Math.PI / 2, 0);
  }
  for (const [x, z] of [[-4, -4]]) {
    for (const s of [-1, 1]) for (const t of [-1, 1]) cyl(g, 0.12, 0.12, 6, M.wood, x + s * 1.2, 3, z + t * 1.2, 0, 0, 0, 5);
    box(g, 3.2, 0.2, 3.2, M.wood, x, 5.2, z); box(g, 3.2, 1.0, 0.15, sand, x, 5.8, z + 1.55); box(g, 3.2, 1.0, 0.15, sand, x, 5.8, z - 1.55);
    box(g, 3.6, 0.15, 3.6, M.tent, x, 7.0, z);
  }
  box(g, 6, 2.4, 4, M.tent, 3.5, 1.2, 2.5); box(g, 6.4, 0.15, 4.4, M.tent, 3.5, 2.5, 2.5, 0.05, 0, 0);
  cyl(g, 0.06, 0.06, 12, M.darkMetal, 4, 6, -4, 0, 0, 0, 4);
  for (let i = 0; i < 3; i++) box(g, 1.1, 0.7, 0.8, M.crate, -3 + i * 1.2, 0.35, 4.5);
  const flag = flagPole(K, g, om, 0, 0, 10);
  return { root: g, height: 10, owner: om, setOwner: () => {}, flag, rotors: [] };
});

// ---------------------------------------------------------------- Zusätzliche Fähigkeiten der Epochen-Gefechte
const FLAK_NOTE = ' Abschusschance durch feindliche Flugabwehr in Reichweite (Würfelprobe, max. 75 %).';
function reconFlight(model, label) {
  return {
    name: label, icon: '🛩️', cooldown: 40, radius: 36,
    desc: 'Aufklärungsflug (nur Optik): deckt einen Streifen über dem Ziel 15 s lang auf.' + FLAK_NOTE,
    exec(game, x, z, p) {
      const lead = 30, sp = AIRCRAFT_MODELS[model].speed;
      const f = airMission(game, p, x, z, {
        model, radio: 'Luftwaffe', dropAt: lead,
        onOverTarget: () => {
          const [dx, dz] = f.spec.dir;
          for (let i = -1; i <= 2; i++) game.later(Math.max(0, (i * 24 + lead) / sp - 0.8), () => game.addReveal(x + dx * i * 24, z + dz * i * 24, 36, 15, p.team));
        },
      });
      game.markerTo(p.team, x, z, 0x6ab0ff, 12, 36);
      game.uiTo(p.id, 'radio');
    },
  };
}
function heliLanding(heli, unit, label) {
  return {
    name: label, icon: '🚁', cooldown: 120, charges: 1, radius: 14,
    desc: 'Transporthubschrauber fliegt einen Trupp (6 Mann) zum Ziel, landet und setzt ab. Kann von Flugabwehr abgeschossen werden.',
    exec(game, x, z, p) { return game.support ? game.support.heliInsert(p, x, z, { era: 'afghan', heli, unit, n: 6 }) : false; },
  };
}
function scouts(label) {
  return {
    name: label, icon: '👁️', cooldown: 45, radius: 26,
    desc: 'Späher und Informanten melden Feindbewegungen: deckt das Zielgebiet 12 s lang auf (nur nahe eigener Einheiten, ≤ 140 m).',
    exec(game, x, z, p) {
      const near = game.units.some((u) => u.alive && u.owner === p.id && !u.type.structure && Math.hypot(u.pos.x - x, u.pos.z - z) < 140);
      if (!near) { game.sayTo(p.id, 'Späher', 'Keine eigenen Leute in der Nähe – keine Meldung.', 3); return false; }
      game.addReveal(x, z, 26, 12, p.team); game.markerTo(p.team, x, z, 0x6ab0ff, 12, 26);
      game.sayTo(p.id, 'Späher', 'Späher melden Bewegungen im Zielgebiet.', 3);
    },
  };
}
const ROCKET107 = { name: '107-mm-Rakete', dmg: 120, splash: 6.5, vs: { soft: 1, light: 0.8, heavy: 0.3, air: 0, struct: 0.6 } };
const rockets107 = {
  name: 'Raketenbeschuss (107 mm)', icon: '🎆', cooldown: 60, charges: 4, radius: 18,
  desc: '6 improvisiert gestartete 107-mm-Raketen auf das Zielgebiet (Flugzeit ~6 s), große Streuung.',
  exec(game, x, z, p) {
    const visible = game.fowFor(p.team).isVisible(x, z), spread = visible ? 14 : 22;
    game.sayTo(p.id, 'Raketen', 'Raketen gestartet!', 3);
    for (let i = 0; i < 6; i++) game.combat.incomingShell(x + rand(-spread, spread), z + rand(-spread, spread), ROCKET107, p.team, 5.5 + i * 0.4, null, 1.3, p.id);
    game.markerTo(p.team, x, z, 0xff8030, 7, 18);
  },
};
Object.assign(ABILITIES, {
  sk_bw_recon: reconFlight('tornado', 'Aufklärungsflug (Tornado RECCE)'),
  sk_sa_recon: reconFlight('mig23', 'Aufklärungsflug (MiG-23)'),
  sk_heli_bw: heliLanding('af_bw_ch53', 'af_bw_para', 'Luftlandung (CH-53)'),
  sk_heli_sa: heliLanding('af_sa_mi8', 'af_sa_vdv', 'Luftlandung (Mi-8)'),
  sk_scout_tal: scouts('Späher'),
  sk_scout_muj: scouts('Späher'),
  sk_rockets_ins: rockets107,
});
// Einsatzart je Fähigkeit für die Gefechts-KI (js/skirmish/ai.js useAbilities): strike = Feuerschlag auf Feindballung,
// carpet = großflächig, recon = aufklären, para = Luftlandung auf schwach verteidigten Punkt, medevac = eigene Verwundete,
// ambush = Hinterhalt nahe eigener Einheiten
const AI_KIND = {
  ww2_artillery: 'strike', ww2_airstrike_us: 'strike', ww2_airstrike_uk: 'strike', ww2_airstrike_su: 'strike', ww2_airstrike_de: 'strike',
  ww2_carpet_us: 'carpet', ww2_carpet_uk: 'carpet', ww2_katyusha: 'strike', ww2_nebelwerfer: 'strike',
  ww2_recon_us: 'recon', ww2_recon_uk: 'recon', ww2_recon_su: 'recon', ww2_recon_de: 'recon',
  ww2_paradrop_us: 'para', ww2_paradrop_uk: 'para', ww2_paradrop_de: 'para',
  af_bw_cas: 'strike', af_bw_arty: 'strike', af_sa_su25: 'strike', af_sa_mig23: 'strike', af_sa_hind: 'strike', af_sa_grad: 'strike',
  af_muj_mortar: 'strike', af_tal_mortar: 'strike', af_bw_medevac: 'medevac', af_muj_ambush: 'ambush', af_tal_ambush: 'ambush',
  sk_bw_recon: 'recon', sk_sa_recon: 'recon', sk_heli_bw: 'para', sk_heli_sa: 'para', sk_scout_tal: 'recon', sk_scout_muj: 'recon', sk_rockets_ins: 'strike',
};
for (const [id, k] of Object.entries(AI_KIND)) if (ABILITIES[id]) ABILITIES[id].ai = k;

// ---------------------------------------------------------------- Fahnen-Icons (SVG, ohne verbotene Symbole)
// spec: { t: 'stripes', c: [..] (waagerecht) } | { t: 'vstripes', c } | { t: 'star', bg, fg } | { t: 'cross', bg } (Balkenkreuz)
//       | { t: 'roundel', bg } | { t: 'plain', bg, band }
export function flagSVG(spec, w = 22, h = 14) {
  if (!spec) return '';
  const r = (x, y, ww, hh, c) => `<rect x="${x}" y="${y}" width="${ww}" height="${hh}" fill="${c}"/>`;
  let body = '';
  if (spec.t === 'stripes') { const n = spec.c.length; spec.c.forEach((c, i) => { body += r(0, (i * h) / n, w, h / n + 0.2, c); }); }
  else if (spec.t === 'vstripes') { const n = spec.c.length; spec.c.forEach((c, i) => { body += r((i * w) / n, 0, w / n + 0.2, h, c); }); }
  else if (spec.t === 'star') {
    body = r(0, 0, w, h, spec.bg);
    const cx = spec.cx ?? w / 2, cy = h / 2, R = h * 0.36, ri = R * 0.4, pts = [];
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? ri : R; pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`); }
    body += `<polygon points="${pts.join(' ')}" fill="${spec.fg}"/>`;
  } else if (spec.t === 'cross') {
    body = r(0, 0, w, h, spec.bg);
    const cx = w / 2, cy = h / 2, L = h * 0.42, T = h * 0.16;
    body += r(cx - L - 1, cy - T - 1, 2 * L + 2, 2 * T + 2, '#ffffff') + r(cx - T - 1, cy - L - 1, 2 * T + 2, 2 * L + 2, '#ffffff');
    body += r(cx - L, cy - T, 2 * L, 2 * T, '#111111') + r(cx - T, cy - L, 2 * T, 2 * L, '#111111');
  } else if (spec.t === 'roundel') {
    body = r(0, 0, w, h, spec.bg) + `<circle cx="${w / 2}" cy="${h / 2}" r="${h * 0.42}" fill="#1f3f8f"/><circle cx="${w / 2}" cy="${h / 2}" r="${h * 0.28}" fill="#ffffff"/><circle cx="${w / 2}" cy="${h / 2}" r="${h * 0.15}" fill="#c8102e"/>`;
  } else { body = r(0, 0, w, h, spec.bg) + (spec.band ? r(0, h * 0.38, w, h * 0.24, spec.band) : ''); }
  return `<svg class="flag" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" style="vertical-align:-2px;border-radius:2px;box-shadow:0 0 0 1px rgba(0,0,0,.35)">${body}</svg>`;
}

// ---------------------------------------------------------------- Paarungen
const A = (...pairs) => pairs; // [[typ, anzahl], …]
const VC = { ww2_m10: 0.7, ww2_stug3: 0.75, ww2_hetzer: 0.78, ww2_jagdpz4: 0.72, ww2_su76: 0.65, ww2_su100: 0.7, ww2_puma: 0.55, ww2_ba64: 0.55, ww2_jeep: 0.55, ww2_kubel: 0.55,
  ww2_pak40: 0.7, ww2_6pdr: 0.7, ww2_us_57mm: 0.7, ww2_zis3: 0.7, ww2_flak88: 0.45,
  af_bw_wiesel_tow: 0.75, af_bw_wiesel_mk: 0.65, af_bw_fennek: 0.75, af_tal_technical: 0.6, af_tal_bike: 0.6, af_muj_btr: 0.5, af_muj_zpu1: 0.6, af_muj_zu23: 0.55, default: 0.4 };

const ROLE_TEXT = {
  ww2: {
    armor: 'Mittlere und schwere Panzer, Jagdpanzer und Schützenpanzerwagen mit Begleitinfanterie – Durchbruch und Panzerduell.',
    infantry: 'Schützen, MG-Trupps, Panzerabwehr, Scharfschütze, Mörser, Sanitäter und Offizier – Wald, Ortschaft, Häuser besetzen.',
    support: 'Feldhaubitzen/Selbstfahrlafetten, Pak, Flak, Raketenwerfer, Jabo-Angriffe, Nebel und Aufklärungsflüge.',
    logistics: 'Nachschub-Lkw (Munition/Treibstoff, ziehen Geschütze), Pioniere mit Sperren/Minen, Sanitäter, Pak und ein Panzer.',
  },
  afghan: {
    armor: 'Gepanzerte Fahrzeuge (Schützenpanzer, Spähwagen, Waffenträger) mit Begleitinfanterie – bei der Gegenseite Pick-ups mit schweren MG.',
    infantry: 'Viel Infanterie, Scharfschütze, Panzerabwehr, Offizier/Anführer – Täler, Gehöfte (Qalats) und Höhen besetzen.',
    support: 'Artillerie bzw. Mörser, Luftnahunterstützung bzw. Raketen, Flugabwehr, Aufklärung.',
    logistics: 'Versorgungs-Lkw bzw. Karawanen, Pioniere/Sprengfallen-Leger, Sanitäter, Bergepanzer.',
  },
};

export const ERA_PAIRINGS = {
  // ======================================================================== WK2 Westfront
  ww2_west: {
    id: 'ww2_west', name: 'WK2 Westfront', label: 'WK2 Westfront: Alliierte (USA/UK) – Deutschland', era: 'ww2', year: 1944,
    teams: {
      UA: { name: 'Alliierte', long: 'Alliierte (USA/UK)', short: 'ALL', color: '#4f8fd8', flag: { t: 'star', bg: '#4b5320', fg: '#ffffff' }, callsigns: ['Able', 'Baker', 'Charlie', 'Dog', 'Easy', 'Fox'], fac: 'US' },
      RU: { name: 'Wehrmacht', long: 'Deutschland (Wehrmacht)', short: 'DE', color: '#d0573f', flag: { t: 'cross', bg: '#6b6f5b' }, callsigns: ['Adler', 'Falke', 'Luchs', 'Wolf', 'Bär', 'Fuchs'], fac: 'DE' },
    },
    armies: {
      armor: {
        UA: A(['ww2_sherman', 2], ['ww2_sherman76', 1], ['ww2_firefly', 1], ['ww2_m10', 1], ['ww2_m3ht', 1], ['ww2_us_rifle', 4], ['ww2_us_bazooka', 1], ['ww2_us_bar', 1], ['ww2_us_engineer', 1], ['ww2_us_officer', 1]),
        RU: A(['ww2_pz4', 2], ['ww2_panther', 1], ['ww2_stug3', 1], ['ww2_sdkfz251', 1], ['ww2_de_rifle', 4], ['ww2_de_panzer', 1], ['ww2_de_mg42', 1], ['ww2_de_engineer', 1], ['ww2_de_officer', 1]),
      },
      infantry: {
        UA: A(['ww2_us_rifle', 5], ['ww2_us_bar', 2], ['ww2_us_thompson', 1], ['ww2_us_bazooka', 2], ['ww2_us_sniper', 1], ['ww2_us_mortar', 1], ['ww2_us_engineer', 1], ['ww2_us_medic', 1], ['ww2_us_officer', 1], ['ww2_jeep', 1]),
        RU: A(['ww2_de_rifle', 5], ['ww2_de_mg42', 2], ['ww2_de_mp40', 1], ['ww2_de_panzer', 2], ['ww2_de_sniper', 1], ['ww2_de_mortar', 1], ['ww2_de_engineer', 1], ['ww2_de_medic', 1], ['ww2_de_officer', 1], ['ww2_kubel', 1]),
      },
      support: {
        UA: A(['ww2_m7', 1], ['ww2_m101', 1], ['ww2_us_57mm', 1], ['ww2_bofors_us', 1], ['ww2_jeep', 1], ['ww2_us_rifle', 4], ['ww2_us_bar', 1], ['ww2_us_bazooka', 1], ['ww2_us_engineer', 1], ['ww2_us_officer', 1]),
        RU: A(['ww2_wespe', 1], ['ww2_nebelwerfer', 1], ['ww2_pak40', 1], ['ww2_flak37', 1], ['ww2_kubel', 1], ['ww2_de_rifle', 4], ['ww2_de_mg42', 1], ['ww2_de_panzer', 1], ['ww2_de_engineer', 1], ['ww2_de_officer', 1]),
      },
      logistics: {
        UA: A(['ww2_bedford', 2], ['ww2_churchill_arv', 1], ['ww2_cromwell', 1], ['ww2_carrier', 1], ['ww2_6pdr', 1], ['ww2_uk_engineer', 2], ['ww2_uk_medic', 1], ['ww2_uk_rifle', 3], ['ww2_uk_bren', 1], ['ww2_uk_piat', 1]),
        RU: A(['ww2_opel', 2], ['ww2_bergepanther', 1], ['ww2_pz4', 1], ['ww2_sdkfz251', 1], ['ww2_pak40', 1], ['ww2_de_engineer', 2], ['ww2_de_medic', 1], ['ww2_de_rifle', 3], ['ww2_de_mg42', 1], ['ww2_de_panzer', 1]),
      },
    },
    abil: {
      armor: { UA: ['ww2_recon_us', { id: 'ww2_artillery', charges: 3 }, { id: 'smoke', charges: 3 }], RU: ['ww2_recon_de', { id: 'ww2_artillery', charges: 3 }, { id: 'smoke', charges: 3 }] },
      infantry: { UA: [{ id: 'ww2_airstrike_us', charges: 2 }, 'ww2_recon_us', { id: 'ww2_paradrop_us', charges: 1 }], RU: [{ id: 'ww2_airstrike_de', charges: 2 }, 'ww2_recon_de', { id: 'ww2_paradrop_de', charges: 1 }] },
      support: { UA: ['ww2_artillery', { id: 'ww2_airstrike_uk', charges: 3 }, { id: 'ww2_carpet_us', charges: 1 }, 'ww2_recon_uk', { id: 'smoke', charges: 4 }], RU: ['ww2_nebelwerfer', 'ww2_artillery', { id: 'ww2_airstrike_de', charges: 3 }, 'ww2_recon_de', { id: 'smoke', charges: 4 }] },
      logistics: { UA: ['ww2_recon_uk', { id: 'ww2_artillery', charges: 3 }], RU: ['ww2_recon_de', { id: 'ww2_artillery', charges: 3 }] },
    },
    reinf: {
      armor: { UA: ['ww2_sherman', 'ww2_us_rifle', 'ww2_m3ht', 'ww2_us_rifle', 'ww2_us_bazooka', 'ww2_sherman76', 'ww2_us_bar', 'ww2_m10', 'ww2_firefly'], RU: ['ww2_pz4', 'ww2_de_rifle', 'ww2_sdkfz251', 'ww2_de_rifle', 'ww2_de_panzer', 'ww2_stug3', 'ww2_de_mg42', 'ww2_jagdpz4', 'ww2_panther'] },
      infantry: { UA: ['ww2_us_rifle', 'ww2_us_rifle', 'ww2_us_bazooka', 'ww2_us_bar', 'ww2_us_sniper', 'ww2_us_rifle', 'ww2_us_thompson', 'ww2_us_bazooka'], RU: ['ww2_de_rifle', 'ww2_de_rifle', 'ww2_de_panzer', 'ww2_de_mg42', 'ww2_de_sniper', 'ww2_de_rifle', 'ww2_de_mp40', 'ww2_de_panzer'] },
      support: { UA: ['ww2_us_rifle', 'ww2_us_57mm', 'ww2_us_bazooka', 'ww2_us_rifle', 'ww2_bofors_us', 'ww2_jeep'], RU: ['ww2_de_rifle', 'ww2_pak40', 'ww2_de_panzer', 'ww2_de_rifle', 'ww2_flak37', 'ww2_kubel'] },
      logistics: { UA: ['ww2_bedford', 'ww2_uk_rifle', 'ww2_carrier', 'ww2_uk_engineer', 'ww2_uk_rifle', 'ww2_cromwell', 'ww2_uk_piat', 'ww2_uk_medic', 'ww2_churchill_arv'], RU: ['ww2_opel', 'ww2_de_rifle', 'ww2_sdkfz251', 'ww2_de_engineer', 'ww2_de_rifle', 'ww2_pz4', 'ww2_de_panzer', 'ww2_de_medic', 'ww2_bergepanther'] },
    },
    reserve: { UA: ['ww2_us_rifle', 'ww2_us_rifle', 'ww2_us_bazooka'], RU: ['ww2_de_rifle', 'ww2_de_rifle', 'ww2_de_panzer'] },
    supply: { UA: 'ww2_gmc', RU: 'ww2_opel' }, crew: { UA: 'ww2_us_crew', RU: 'ww2_de_crew' },
    rifles: { UA: ['ww2_us_rifle', 'ww2_uk_rifle', 'ww2_us_bar', 'ww2_uk_bren'], RU: ['ww2_de_rifle', 'ww2_de_mg42'] },
    para: null, hp: {}, teamHp: { UA: { inf: 1, veh: 1 }, RU: { inf: 1.05, veh: 1.08 } }, // Ausgleich nach KI-gegen-KI-Läufen (siehe orchestrator/v3/r3/bericht.md)
    map: { style: 'ww2_west' },
  },
  // ======================================================================== WK2 Ostfront
  ww2_east: {
    id: 'ww2_east', name: 'WK2 Ostfront', label: 'WK2 Ostfront: UdSSR – Deutschland', era: 'ww2', year: 1943,
    teams: {
      UA: { name: 'Rote Armee', long: 'UdSSR (Rote Armee)', short: 'SU', color: '#d64541', flag: { t: 'star', bg: '#c8102e', fg: '#ffd400', cx: 6 }, callsigns: ['Sokol', 'Berkut', 'Orjol', 'Medwed', 'Wolk', 'Burja'], fac: 'SU' },
      RU: { name: 'Wehrmacht', long: 'Deutschland (Wehrmacht)', short: 'DE', color: '#7f9cbb', flag: { t: 'cross', bg: '#6b6f5b' }, callsigns: ['Adler', 'Falke', 'Luchs', 'Wolf', 'Bär', 'Fuchs'], fac: 'DE' },
    },
    armies: {
      armor: {
        UA: A(['ww2_t34_76', 2], ['ww2_t34_85', 1], ['ww2_kv1', 1], ['ww2_su76', 1], ['ww2_ba64', 1], ['ww2_su_rifle', 4], ['ww2_su_ptrd', 1], ['ww2_su_dp28', 1], ['ww2_su_engineer', 1], ['ww2_su_officer', 1]),
        RU: A(['ww2_pz4', 2], ['ww2_tiger', 1], ['ww2_stug3', 1], ['ww2_sdkfz251', 1], ['ww2_de_rifle', 4], ['ww2_de_panzer', 1], ['ww2_de_mg42', 1], ['ww2_de_engineer', 1], ['ww2_de_officer', 1]),
      },
      infantry: {
        UA: A(['ww2_su_rifle', 6], ['ww2_su_ppsh', 2], ['ww2_su_dp28', 2], ['ww2_su_ptrd', 2], ['ww2_su_sniper', 1], ['ww2_su_mortar', 1], ['ww2_su_engineer', 1], ['ww2_su_medic', 1], ['ww2_su_officer', 1]),
        RU: A(['ww2_de_rifle', 5], ['ww2_de_mg42', 2], ['ww2_de_mp40', 1], ['ww2_de_panzer', 2], ['ww2_de_sniper', 1], ['ww2_de_mortar', 1], ['ww2_de_engineer', 1], ['ww2_de_medic', 1], ['ww2_de_officer', 1], ['ww2_kubel', 1]),
      },
      support: {
        UA: A(['ww2_bm13', 1], ['ww2_zis3', 2], ['ww2_61k', 1], ['ww2_ba64', 1], ['ww2_su_rifle', 4], ['ww2_su_dp28', 1], ['ww2_su_ptrd', 1], ['ww2_su_engineer', 1], ['ww2_su_officer', 1]),
        RU: A(['ww2_wespe', 1], ['ww2_nebelwerfer', 1], ['ww2_pak40', 1], ['ww2_flak37', 1], ['ww2_kubel', 1], ['ww2_de_rifle', 4], ['ww2_de_mg42', 1], ['ww2_de_panzer', 1], ['ww2_de_engineer', 1], ['ww2_de_officer', 1]),
      },
      logistics: {
        UA: A(['ww2_zis_truck', 2], ['ww2_t34t', 1], ['ww2_t34_76', 1], ['ww2_su76', 1], ['ww2_zis3', 1], ['ww2_su_engineer', 2], ['ww2_su_medic', 1], ['ww2_su_rifle', 3], ['ww2_su_dp28', 1], ['ww2_su_ptrd', 1]),
        RU: A(['ww2_opel', 2], ['ww2_bergepanther', 1], ['ww2_pz4', 1], ['ww2_sdkfz251', 1], ['ww2_pak40', 1], ['ww2_de_engineer', 2], ['ww2_de_medic', 1], ['ww2_de_rifle', 3], ['ww2_de_mg42', 1], ['ww2_de_panzer', 1]),
      },
    },
    abil: {
      armor: { UA: ['ww2_recon_su', { id: 'ww2_artillery', charges: 3 }, { id: 'smoke', charges: 3 }], RU: ['ww2_recon_de', { id: 'ww2_artillery', charges: 3 }, { id: 'smoke', charges: 3 }] },
      infantry: { UA: [{ id: 'ww2_airstrike_su', charges: 2 }, 'ww2_recon_su', { id: 'smoke', charges: 3 }], RU: [{ id: 'ww2_airstrike_de', charges: 2 }, 'ww2_recon_de', { id: 'smoke', charges: 3 }] },
      support: { UA: ['ww2_katyusha', 'ww2_artillery', { id: 'ww2_airstrike_su', charges: 3 }, 'ww2_recon_su', { id: 'smoke', charges: 4 }], RU: ['ww2_nebelwerfer', 'ww2_artillery', { id: 'ww2_airstrike_de', charges: 3 }, 'ww2_recon_de', { id: 'smoke', charges: 4 }] },
      logistics: { UA: ['ww2_recon_su', { id: 'ww2_artillery', charges: 3 }], RU: ['ww2_recon_de', { id: 'ww2_artillery', charges: 3 }] },
    },
    reinf: {
      armor: { UA: ['ww2_t34_76', 'ww2_su_rifle', 'ww2_t34_85', 'ww2_su_rifle', 'ww2_su_ptrd', 'ww2_t34_76', 'ww2_su_dp28', 'ww2_su100', 'ww2_is2'], RU: ['ww2_pz4', 'ww2_de_rifle', 'ww2_sdkfz251', 'ww2_de_rifle', 'ww2_de_panzer', 'ww2_stug3', 'ww2_de_mg42', 'ww2_hetzer', 'ww2_panther'] },
      infantry: { UA: ['ww2_su_rifle', 'ww2_su_rifle', 'ww2_su_ptrd', 'ww2_su_dp28', 'ww2_su_ppsh', 'ww2_su_rifle', 'ww2_su_sniper', 'ww2_su_ppsh'], RU: ['ww2_de_rifle', 'ww2_de_rifle', 'ww2_de_panzer', 'ww2_de_mg42', 'ww2_de_sniper', 'ww2_de_rifle', 'ww2_de_mp40', 'ww2_de_panzer'] },
      support: { UA: ['ww2_su_rifle', 'ww2_zis3', 'ww2_su_ptrd', 'ww2_su_rifle', 'ww2_61k', 'ww2_ba64'], RU: ['ww2_de_rifle', 'ww2_pak40', 'ww2_de_panzer', 'ww2_de_rifle', 'ww2_flak37', 'ww2_kubel'] },
      logistics: { UA: ['ww2_zis_truck', 'ww2_su_rifle', 'ww2_su76', 'ww2_su_engineer', 'ww2_su_rifle', 'ww2_t34_76', 'ww2_su_ptrd', 'ww2_su_medic', 'ww2_t34t'], RU: ['ww2_opel', 'ww2_de_rifle', 'ww2_sdkfz251', 'ww2_de_engineer', 'ww2_de_rifle', 'ww2_pz4', 'ww2_de_panzer', 'ww2_de_medic', 'ww2_bergepanther'] },
    },
    reserve: { UA: ['ww2_su_rifle', 'ww2_su_rifle', 'ww2_su_ptrd'], RU: ['ww2_de_rifle', 'ww2_de_rifle', 'ww2_de_panzer'] },
    supply: { UA: 'ww2_zis_truck', RU: 'ww2_opel' }, crew: { UA: 'ww2_su_crew', RU: 'ww2_de_crew' },
    rifles: { UA: ['ww2_su_rifle', 'ww2_su_dp28'], RU: ['ww2_de_rifle', 'ww2_de_mg42'] },
    para: null, hp: {}, teamHp: { UA: { inf: 1, veh: 1 }, RU: { inf: 1, veh: 1 } }, // nach dem KI-Taktausgleich ohne Zuschlag (siehe orchestrator/v3/r3/bericht.md)
    map: { style: 'ww2_east' },
  },
  // ======================================================================== WK2 Nordafrika
  ww2_africa: {
    id: 'ww2_africa', name: 'WK2 Nordafrika', label: 'WK2 Nordafrika: Großbritannien – Deutschland (Wüste)', era: 'ww2', year: 1942,
    teams: {
      UA: { name: '8. Armee', long: 'Großbritannien (8. Armee)', short: 'UK', color: '#4f8fd8', flag: { t: 'roundel', bg: '#b49a6a' }, callsigns: ['Desert', 'Rat', 'Monty', 'Tobruk', 'Nile', 'Sphinx'], fac: 'UK' },
      RU: { name: 'Afrikakorps', long: 'Deutschland (Afrikakorps)', short: 'DAK', color: '#d6a243', flag: { t: 'cross', bg: '#a8956a' }, callsigns: ['Adler', 'Falke', 'Luchs', 'Wüstenfuchs', 'Bär', 'Fuchs'], fac: 'DE' },
    },
    armies: {
      armor: {
        UA: A(['ww2_cromwell', 1], ['ww2_sherman', 1], ['ww2_churchill', 1], ['ww2_firefly', 1], ['ww2_carrier', 1], ['ww2_uk_rifle', 4], ['ww2_uk_piat', 1], ['ww2_uk_bren', 1], ['ww2_uk_engineer', 1], ['ww2_uk_officer', 1]),
        RU: A(['ww2_pz4', 3], ['ww2_stug3', 1], ['ww2_puma', 1], ['ww2_de_rifle', 4], ['ww2_de_panzer', 1], ['ww2_de_mg42', 1], ['ww2_de_engineer', 1], ['ww2_de_officer', 1]),
      },
      infantry: {
        UA: A(['ww2_uk_rifle', 5], ['ww2_uk_bren', 2], ['ww2_uk_sten', 1], ['ww2_uk_piat', 2], ['ww2_uk_sniper', 1], ['ww2_uk_mortar', 1], ['ww2_uk_engineer', 1], ['ww2_uk_medic', 1], ['ww2_uk_officer', 1], ['ww2_carrier', 1]),
        RU: A(['ww2_de_rifle', 5], ['ww2_de_mg42', 2], ['ww2_de_mp40', 1], ['ww2_de_panzer', 2], ['ww2_de_sniper', 1], ['ww2_de_mortar', 1], ['ww2_de_engineer', 1], ['ww2_de_medic', 1], ['ww2_de_officer', 1], ['ww2_kubel', 1]),
      },
      support: {
        UA: A(['ww2_m101', 1], ['ww2_6pdr', 2], ['ww2_bofors_uk', 1], ['ww2_carrier', 1], ['ww2_uk_rifle', 4], ['ww2_uk_bren', 1], ['ww2_uk_piat', 1], ['ww2_uk_engineer', 1], ['ww2_uk_officer', 1]),
        RU: A(['ww2_lefh18', 1], ['ww2_flak88', 1], ['ww2_pak40', 1], ['ww2_kubel', 1], ['ww2_de_rifle', 4], ['ww2_de_mg42', 1], ['ww2_de_panzer', 1], ['ww2_de_engineer', 1], ['ww2_de_officer', 1]),
      },
      logistics: {
        UA: A(['ww2_bedford', 2], ['ww2_churchill_arv', 1], ['ww2_cromwell', 1], ['ww2_carrier', 1], ['ww2_6pdr', 1], ['ww2_uk_engineer', 2], ['ww2_uk_medic', 1], ['ww2_uk_rifle', 3], ['ww2_uk_bren', 1], ['ww2_uk_piat', 1]),
        RU: A(['ww2_opel', 2], ['ww2_bergepanther', 1], ['ww2_pz4', 1], ['ww2_sdkfz251', 1], ['ww2_pak40', 1], ['ww2_de_engineer', 2], ['ww2_de_medic', 1], ['ww2_de_rifle', 3], ['ww2_de_mg42', 1], ['ww2_de_panzer', 1]),
      },
    },
    abil: {
      armor: { UA: ['ww2_recon_uk', { id: 'ww2_artillery', charges: 3 }, { id: 'smoke', charges: 3 }], RU: ['ww2_recon_de', { id: 'ww2_artillery', charges: 3 }, { id: 'smoke', charges: 3 }] },
      infantry: { UA: [{ id: 'ww2_airstrike_uk', charges: 2 }, 'ww2_recon_uk', { id: 'ww2_paradrop_uk', charges: 1 }], RU: [{ id: 'ww2_airstrike_de', charges: 2 }, 'ww2_recon_de', { id: 'ww2_paradrop_de', charges: 1 }] },
      support: { UA: ['ww2_artillery', { id: 'ww2_airstrike_uk', charges: 3 }, { id: 'ww2_carpet_uk', charges: 1 }, 'ww2_recon_uk', { id: 'smoke', charges: 4 }], RU: ['ww2_artillery', { id: 'ww2_airstrike_de', charges: 3 }, 'ww2_recon_de', { id: 'smoke', charges: 4 }] },
      logistics: { UA: ['ww2_recon_uk', { id: 'ww2_artillery', charges: 3 }], RU: ['ww2_recon_de', { id: 'ww2_artillery', charges: 3 }] },
    },
    reinf: {
      armor: { UA: ['ww2_cromwell', 'ww2_uk_rifle', 'ww2_carrier', 'ww2_uk_rifle', 'ww2_uk_piat', 'ww2_churchill', 'ww2_uk_bren', 'ww2_firefly', 'ww2_sherman'], RU: ['ww2_pz4', 'ww2_de_rifle', 'ww2_puma', 'ww2_de_rifle', 'ww2_de_panzer', 'ww2_stug3', 'ww2_de_mg42', 'ww2_pz4', 'ww2_sdkfz251'] },
      infantry: { UA: ['ww2_uk_rifle', 'ww2_uk_rifle', 'ww2_uk_piat', 'ww2_uk_bren', 'ww2_uk_sniper', 'ww2_uk_rifle', 'ww2_uk_sten', 'ww2_uk_piat'], RU: ['ww2_de_rifle', 'ww2_de_rifle', 'ww2_de_panzer', 'ww2_de_mg42', 'ww2_de_sniper', 'ww2_de_rifle', 'ww2_de_mp40', 'ww2_de_panzer'] },
      support: { UA: ['ww2_uk_rifle', 'ww2_6pdr', 'ww2_uk_piat', 'ww2_uk_rifle', 'ww2_bofors_uk', 'ww2_carrier'], RU: ['ww2_de_rifle', 'ww2_pak40', 'ww2_de_panzer', 'ww2_de_rifle', 'ww2_flak37', 'ww2_kubel'] },
      logistics: { UA: ['ww2_bedford', 'ww2_uk_rifle', 'ww2_carrier', 'ww2_uk_engineer', 'ww2_uk_rifle', 'ww2_cromwell', 'ww2_uk_piat', 'ww2_uk_medic', 'ww2_churchill_arv'], RU: ['ww2_opel', 'ww2_de_rifle', 'ww2_sdkfz251', 'ww2_de_engineer', 'ww2_de_rifle', 'ww2_pz4', 'ww2_de_panzer', 'ww2_de_medic', 'ww2_bergepanther'] },
    },
    reserve: { UA: ['ww2_uk_rifle', 'ww2_uk_rifle', 'ww2_uk_piat'], RU: ['ww2_de_rifle', 'ww2_de_rifle', 'ww2_de_panzer'] },
    supply: { UA: 'ww2_bedford', RU: 'ww2_opel' }, crew: { UA: 'ww2_uk_crew', RU: 'ww2_de_crew' },
    rifles: { UA: ['ww2_uk_rifle', 'ww2_uk_bren'], RU: ['ww2_de_rifle', 'ww2_de_mg42'] },
    para: null, hp: {}, teamHp: { UA: { inf: 1.1, veh: 1.12 }, RU: { inf: 1, veh: 1 } }, // Ausgleich nach KI-gegen-KI-Läufen (siehe orchestrator/v3/r3/bericht.md)
    map: { style: 'ww2_africa' },
  },
  // ======================================================================== Afghanistan ISAF
  af_isaf: {
    id: 'af_isaf', name: 'Afghanistan ISAF', label: 'Afghanistan ISAF: Bundeswehr/ISAF – Taliban', era: 'afghan', year: 2010,
    teams: {
      UA: { name: 'ISAF', long: 'Bundeswehr / ISAF', short: 'ISAF', color: '#4f8fd8', flag: { t: 'stripes', c: ['#111111', '#dd0000', '#ffce00'] }, callsigns: ['Kilo', 'Lima', 'Mike', 'Oscar', 'Romeo', 'Tango'], fac: 'BW' },
      RU: { name: 'Taliban', long: 'Taliban (Aufständische)', short: 'TAL', color: '#c9844a', flag: { t: 'plain', bg: '#cbb48a', band: '#6b5536' }, callsigns: ['Kandahar', 'Helmand', 'Kundus', 'Baghlan', 'Chahar', 'Paktia'], fac: 'TAL' },
    },
    armies: {
      armor: {
        UA: A(['af_bw_marder', 2], ['af_bw_dingo', 1], ['af_bw_wiesel_mk', 1], ['af_bw_wiesel_tow', 1], ['af_bw_rifle', 4], ['af_bw_at', 1], ['af_bw_mg', 1], ['af_bw_engineer', 1], ['af_bw_jtac', 1]),
        RU: A(['af_tal_technical', 4], ['af_tal_bike', 2], ['af_tal_fighter', 6], ['af_tal_rpg', 4], ['af_tal_pkm', 2], ['af_tal_ied', 1], ['af_tal_commander', 1]),
      },
      infantry: {
        UA: A(['af_bw_rifle', 5], ['af_bw_mg', 2], ['af_bw_milan', 1], ['af_bw_at', 1], ['af_bw_sniper', 1], ['af_bw_engineer', 1], ['af_bw_medic', 1], ['af_bw_jtac', 1], ['af_bw_fennek', 1]),
        RU: A(['af_tal_fighter', 9], ['af_tal_pkm', 3], ['af_tal_rpg', 3], ['af_tal_sniper', 2], ['af_tal_mortar', 1], ['af_tal_ied', 1], ['af_tal_commander', 1], ['af_tal_bike', 1]),
      },
      support: {
        UA: A(['af_bw_pzh2000', 1], ['af_bw_wiesel_mk', 1], ['af_bw_eagle', 1], ['af_bw_rifle', 4], ['af_bw_mg', 1], ['af_bw_milan', 1], ['af_bw_engineer', 1], ['af_bw_jtac', 1]),
        RU: A(['af_tal_mortar', 3], ['af_tal_technical', 2], ['af_tal_fighter', 6], ['af_tal_pkm', 1], ['af_tal_rpg', 3], ['af_tal_ied', 1], ['af_tal_commander', 1]),
      },
      logistics: {
        UA: A(['af_bw_truck', 2], ['af_bw_buffel', 1], ['af_bw_dingo', 1], ['af_bw_mungo', 1], ['af_bw_engineer', 2], ['af_bw_medic', 1], ['af_bw_rifle', 3], ['af_bw_mg', 1], ['af_bw_at', 1]),
        RU: A(['af_tal_ural', 2], ['af_tal_pickup', 1], ['af_tal_technical', 1], ['af_tal_ied', 2], ['af_tal_fighter', 7], ['af_tal_pkm', 1], ['af_tal_rpg', 3], ['af_tal_commander', 1]),
      },
    },
    abil: {
      armor: { UA: ['sk_bw_recon', { id: 'af_bw_cas', charges: 2 }, { id: 'smoke', charges: 3 }], RU: [{ id: 'af_tal_ambush', charges: 3 }, 'sk_scout_tal', { id: 'sk_rockets_ins', charges: 2 }] },
      infantry: { UA: [{ id: 'sk_heli_bw', charges: 1 }, 'af_bw_medevac', 'sk_bw_recon'], RU: [{ id: 'af_tal_ambush', charges: 4 }, 'af_tal_mortar', 'sk_scout_tal'] },
      support: { UA: ['af_bw_arty', { id: 'af_bw_cas', charges: 3 }, 'sk_bw_recon', { id: 'smoke', charges: 4 }], RU: ['af_tal_mortar', { id: 'sk_rockets_ins', charges: 4 }, 'sk_scout_tal', { id: 'af_tal_ambush', charges: 2 }] },
      logistics: { UA: ['sk_bw_recon', 'af_bw_medevac'], RU: ['sk_scout_tal', { id: 'af_tal_ambush', charges: 3 }] },
    },
    reinf: {
      armor: { UA: ['af_bw_marder', 'af_bw_rifle', 'af_bw_dingo', 'af_bw_rifle', 'af_bw_at', 'af_bw_wiesel_tow', 'af_bw_mg', 'af_bw_wiesel_mk', 'af_bw_eagle'], RU: ['af_tal_technical', 'af_tal_fighter', 'af_tal_rpg', 'af_tal_fighter', 'af_tal_bike', 'af_tal_technical', 'af_tal_pkm', 'af_tal_rpg', 'af_tal_fighter'] },
      infantry: { UA: ['af_bw_rifle', 'af_bw_rifle', 'af_bw_at', 'af_bw_mg', 'af_bw_sniper', 'af_bw_rifle', 'af_bw_milan', 'af_bw_para'], RU: ['af_tal_fighter', 'af_tal_fighter', 'af_tal_rpg', 'af_tal_pkm', 'af_tal_sniper', 'af_tal_fighter', 'af_tal_fighter', 'af_tal_rpg'] },
      support: { UA: ['af_bw_rifle', 'af_bw_wiesel_mk', 'af_bw_milan', 'af_bw_rifle', 'af_bw_mg', 'af_bw_eagle'], RU: ['af_tal_fighter', 'af_tal_mortar', 'af_tal_rpg', 'af_tal_fighter', 'af_tal_technical', 'af_tal_pkm'] },
      logistics: { UA: ['af_bw_truck', 'af_bw_rifle', 'af_bw_dingo', 'af_bw_engineer', 'af_bw_rifle', 'af_bw_mungo', 'af_bw_at', 'af_bw_medic'], RU: ['af_tal_ural', 'af_tal_fighter', 'af_tal_technical', 'af_tal_ied', 'af_tal_fighter', 'af_tal_rpg', 'af_tal_fighter', 'af_tal_pkm'] },
    },
    reserve: { UA: ['af_bw_rifle', 'af_bw_rifle', 'af_bw_at'], RU: ['af_tal_fighter', 'af_tal_fighter', 'af_tal_rpg', 'af_tal_fighter'] },
    supply: { UA: 'af_bw_truck', RU: 'af_tal_ural' }, crew: { UA: 'af_bw_crew', RU: 'af_tal_crew' },
    rifles: { UA: ['af_bw_rifle', 'af_bw_mg'], RU: ['af_tal_fighter', 'af_tal_pkm'] },
    // Asymmetrie-Ausgleich (Gelände-/Ortskenntnis, Masse): Aufständische zäher, wirksamer und mit mehr Nachschub
    para: null, hp: {}, teamHp: { UA: { inf: 1, veh: 0.9 }, RU: { inf: 1.75, veh: 1.55 } }, teamDmg: { RU: 1.4 }, reinfMul: { RU: 1.4 },
    map: { style: 'afghan' },
  },
  // ======================================================================== Afghanistan 1980er
  af_soviet: {
    id: 'af_soviet', name: 'Afghanistan 1980er', label: 'Afghanistan 1980er: Sowjetarmee – Mudschaheddin', era: 'afghan', year: 1986,
    teams: {
      UA: { name: 'Sowjetarmee', long: 'Sowjetarmee (40. Armee)', short: 'SA', color: '#d64541', flag: { t: 'star', bg: '#c8102e', fg: '#ffd400', cx: 6 }, callsigns: ['Kaskad', 'Sokol', 'Granit', 'Kobra', 'Saljut', 'Rubin'], fac: 'SA' },
      RU: { name: 'Mudschaheddin', long: 'Mudschaheddin', short: 'MUJ', color: '#45a866', flag: { t: 'stripes', c: ['#2e7d32', '#f4f4f4', '#222222'] }, callsigns: ['Pandschir', 'Herat', 'Kunar', 'Paktia', 'Logar', 'Badachschan'], fac: 'MUJ' },
    },
    armies: {
      armor: {
        UA: A(['af_sa_t62', 1], ['af_sa_bmp2', 1], ['af_sa_bmp1', 1], ['af_sa_btr80', 1], ['af_sa_rifle', 4], ['af_sa_rpg', 1], ['af_sa_pk', 1], ['af_sa_engineer', 1], ['af_sa_officer', 1]),
        RU: A(['af_muj_btr', 2], ['af_muj_zpu1', 1], ['af_muj_ak', 6], ['af_muj_rpg', 5], ['af_muj_rifle', 3], ['af_muj_commander', 1]),
      },
      infantry: {
        UA: A(['af_sa_rifle', 5], ['af_sa_pk', 2], ['af_sa_rpg', 1], ['af_sa_spg9', 1], ['af_sa_sniper', 1], ['af_sa_vdv', 2], ['af_sa_engineer', 1], ['af_sa_medic', 1], ['af_sa_officer', 1], ['af_sa_uaz', 1]),
        RU: A(['af_muj_ak', 8], ['af_muj_rifle', 4], ['af_muj_rpg', 3], ['af_muj_stinger', 1], ['af_muj_mortar', 1], ['af_muj_commander', 1]),
      },
      support: {
        UA: A(['af_sa_bm21', 1], ['af_sa_2s1', 1], ['af_sa_shilka', 1], ['af_sa_btr70', 1], ['af_sa_rifle', 4], ['af_sa_pk', 1], ['af_sa_rpg', 1], ['af_sa_engineer', 1], ['af_sa_officer', 1]),
        RU: A(['af_muj_mortar', 3], ['af_muj_zu23', 1], ['af_muj_zpu1', 1], ['af_muj_stinger', 2], ['af_muj_ak', 6], ['af_muj_rpg', 3], ['af_muj_commander', 1]),
      },
      logistics: {
        UA: A(['af_sa_ural', 2], ['af_sa_brem', 1], ['af_sa_uaz', 1], ['af_sa_bmp1', 1], ['af_sa_engineer', 2], ['af_sa_medic', 1], ['af_sa_rifle', 3], ['af_sa_pk', 1], ['af_sa_rpg', 1]),
        RU: A(['af_muj_caravan', 2], ['af_muj_btr', 1], ['af_muj_ak', 7], ['af_muj_rifle', 2], ['af_muj_rpg', 3], ['af_muj_commander', 1]),
      },
    },
    abil: {
      armor: { UA: [{ id: 'af_sa_hind', charges: 2 }, 'sk_sa_recon', { id: 'smoke', charges: 3 }], RU: [{ id: 'af_muj_ambush', charges: 3 }, 'sk_scout_muj', { id: 'sk_rockets_ins', charges: 2 }] },
      infantry: { UA: [{ id: 'sk_heli_sa', charges: 1 }, 'sk_sa_recon', { id: 'af_sa_su25', charges: 2 }], RU: [{ id: 'af_muj_ambush', charges: 4 }, 'af_muj_mortar', 'sk_scout_muj'] },
      support: { UA: ['af_sa_grad', { id: 'af_sa_su25', charges: 3 }, { id: 'af_sa_mig23', charges: 2 }, 'sk_sa_recon', { id: 'smoke', charges: 4 }], RU: ['af_muj_mortar', { id: 'sk_rockets_ins', charges: 4 }, 'sk_scout_muj', { id: 'af_muj_ambush', charges: 2 }] },
      logistics: { UA: ['sk_sa_recon', { id: 'af_sa_hind', charges: 1 }], RU: ['sk_scout_muj', { id: 'af_muj_ambush', charges: 3 }] },
    },
    reinf: {
      armor: { UA: ['af_sa_bmp2', 'af_sa_rifle', 'af_sa_btr70', 'af_sa_rifle', 'af_sa_rpg', 'af_sa_btr80', 'af_sa_pk', 'af_sa_bmp1', 'af_sa_t62'], RU: ['af_muj_ak', 'af_muj_rpg', 'af_muj_ak', 'af_muj_btr', 'af_muj_rifle', 'af_muj_rpg', 'af_muj_ak', 'af_muj_zpu1', 'af_muj_ak'] },
      infantry: { UA: ['af_sa_rifle', 'af_sa_rifle', 'af_sa_rpg', 'af_sa_pk', 'af_sa_sniper', 'af_sa_vdv', 'af_sa_spg9', 'af_sa_vdv'], RU: ['af_muj_ak', 'af_muj_ak', 'af_muj_rpg', 'af_muj_rifle', 'af_muj_ak', 'af_muj_rifle', 'af_muj_ak', 'af_muj_rpg'] },
      support: { UA: ['af_sa_rifle', 'af_sa_btr70', 'af_sa_rpg', 'af_sa_rifle', 'af_sa_pk', 'af_sa_uaz'], RU: ['af_muj_ak', 'af_muj_mortar', 'af_muj_rpg', 'af_muj_ak', 'af_muj_stinger', 'af_muj_zpu1'] },
      logistics: { UA: ['af_sa_ural', 'af_sa_rifle', 'af_sa_btr70', 'af_sa_engineer', 'af_sa_rifle', 'af_sa_bmp1', 'af_sa_rpg', 'af_sa_medic', 'af_sa_brem'], RU: ['af_muj_caravan', 'af_muj_ak', 'af_muj_rpg', 'af_muj_ak', 'af_muj_btr', 'af_muj_rifle', 'af_muj_ak', 'af_muj_rpg'] },
    },
    reserve: { UA: ['af_sa_rifle', 'af_sa_rifle', 'af_sa_rpg'], RU: ['af_muj_ak', 'af_muj_ak', 'af_muj_rpg', 'af_muj_ak'] },
    supply: { UA: 'af_sa_ural', RU: 'af_muj_caravan' }, crew: { UA: 'af_sa_crew', RU: 'af_muj_crew' },
    rifles: { UA: ['af_sa_rifle', 'af_sa_pk'], RU: ['af_muj_ak', 'af_muj_rifle'] },
    // Asymmetrie-Ausgleich (Gelände-/Ortskenntnis, Masse): Mudschaheddin zäher, wirksamer und mit mehr Nachschub
    para: null, hp: {}, teamHp: { UA: { inf: 1, veh: 0.8 }, RU: { inf: 2.0, veh: 1.8 } }, teamDmg: { RU: 1.5 }, teamRange: { RU: 1.1 }, reinfMul: { RU: 1.5 },
    map: { style: 'afghan' },
  },
};
for (const P of Object.values(ERA_PAIRINGS)) { P.conceal = VC; P.roles = ROLE_TEXT[P.era]; }

// Prüfhilfe (Tests): alle in den Paarungen verwendeten Typen/Fähigkeiten existieren
export function validatePairings() {
  const bad = [];
  for (const P of Object.values(ERA_PAIRINGS)) {
    const types = new Set([...Object.values(P.supply), ...Object.values(P.crew), ...Object.values(P.reserve).flat()]);
    for (const role of Object.values(P.armies)) for (const l of Object.values(role)) for (const [k] of l) types.add(k);
    for (const role of Object.values(P.reinf)) for (const l of Object.values(role)) for (const k of l) types.add(k);
    for (const k of types) if (!UNIT_TYPES[k]) bad.push(`${P.id}: Typ ${k}`);
    for (const role of Object.values(P.abil)) for (const l of Object.values(role)) for (const a of l) { const id = typeof a === 'string' ? a : a.id; if (!ABILITIES[id]) bad.push(`${P.id}: Fähigkeit ${id}`); }
  }
  return bad;
}

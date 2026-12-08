// C1 – Eben-Emael (10. Mai 1940): Kommandounternehmen. Lastensegler setzen auf dem Festungsplateau auf, Kasematten und Kuppeln
// werden mit Hohlladungen ausgeschaltet, danach hält der Trupp das Plateau bis zur Ablösung durch das Heer.
import { placeMission, PLACE_BY_ID } from '../../maps/places/index.js';
import { landGlider } from '../../game/gliders.js'; // V5-EMAEL
import { de, uk, setText, mmss, alive, fort, wave } from './_h.js';

const HOLD = 600;                 // s bis zur Ablösung (Heerespioniere über den Kanal)
const LIMIT = 900;
const NEED = 6;                   // von 8 Kasematten/Kuppeln
// V5-EMAEL: acht Lastensegler (DFS 230), je Landegruppe zwei; Haltepunkte abseits der Kampfstände. Anflug von Osten über
// den Kanal (Landerichtung WSW), Abstand ~0,6–0,7 s. Vorher: kleine Explosion, danach standen die Trupps plötzlich da.
const HEAD = -1.9;
const PARA = [-6, -46]; // V6-B: Absprungpunkt der Fallschirm-Verstärkung (zwischen den nördlichen Landepunkten, ≥ 40 m von Kuppeln/Flak)
const GLIDERS = [
  // Aussteigepunkte (≈ Segler + 4,5 m Richtung Süd) liegen so weit von Kuppeln/MG-Nestern weg wie die alten Landepunkte (≥ 25 m)
  { x: -28, z: -56, delay: 0.4, g: 0 }, { x: 2, z: -36, delay: 1.1, g: 1 }, { x: -18, z: -64, delay: 1.7, g: 0 }, { x: -12, z: -32, delay: 2.4, g: 1 },
  { x: -26, z: 38, delay: 3.0, g: 2 }, { x: 34, z: 50, delay: 3.6, g: 3 }, { x: -40, z: 42, delay: 4.3, g: 2 }, { x: 20, z: 58, delay: 4.9, g: 3 },
];
// Kampfstände (Namen wie in der Kartenvorlage): Typ, Lage, Schussrichtung. Maastricht nach Norden, Visé nach Süden,
// Kanal Nord/Süd flankieren den Kanal, Kuppel 120 = Doppelturm, Kuppel Nord = MG-/Beobachtungskuppel.
const CAS = [
  ['Maastricht 1', -20, -150, 'ww2_casemate', Math.PI], ['Maastricht 2', 30, -110, 'ww2_casemate', Math.PI],
  ['Visé 1', -40, 120, 'ww2_casemate', 0], ['Visé 2', 20, 110, 'ww2_casemate', 0],
  ['Kanal Nord', 112, -60, 'ww2_casemate', Math.PI], ['Kanal Süd', 110, 60, 'ww2_casemate', 0],
  ['Kuppel 120', -10, -3, 'ww2_cupola120', 0], ['Kuppel Nord', -60, -74, 'ww2_cupola', 0],
];
// Gebäude der Vorlage, die in dieser Mission als echte Bauwerke (Einheiten) gesetzt bzw. weggelassen werden
const REPLACED = new Set(['Maastricht 1', 'Maastricht 2', 'Visé 1', 'Visé 2', 'Kanal Nord', 'Kanal Süd', 'Kuppel 120 (Doppelturm)', 'Kuppel Nord', 'Kuppel Süd', 'Mi-Nord']);
const PLACE = PLACE_BY_ID.ebenemael;
const MAP = { ...PLACE.map, features: PLACE.map.features.filter((f) => !(f.type === 'house' && REPLACED.has(f.name))) };

export default placeMission(PLACE, {
  structures: false, markers: false, map: MAP,
  id: 'c1', era: 'ww2', difficulty: 1,
  title: 'Eben-Emael – Handstreich', place: 'Plateau über dem Albert-Kanal, Belgien · angelehnt an Fort Eben-Emael', date: '10. Mai 1940, 04:25 Uhr',
  summary: 'Lastensegler landen auf dem Festungsplateau: Kasematten und Kuppeln mit Hohlladungen ausschalten und das Plateau bis zur Ablösung halten.',
  briefing: [
    { s: 'Leutnant Hofer', t: 'Neun Lastensegler, ein Fort, das als uneinnehmbar gilt. Wir landen auf dem Dach, noch vor dem ersten Licht. Die Besatzung dort unten hat nie auf uns gewartet – es ist ein neutrales Land, in das wir ohne Kriegserklärung einfallen. Das sollte man sich einmal klarmachen, bevor man Hohlladungen scharf macht.' },
    { s: 'Feldwebel Kraus', t: 'Die Pioniere gehen an die Kasematten und Kuppeln, die Schützen halten ihnen die Köpfe frei. Sechs von acht Kampfständen müssen schweigen, sonst können die Geschütze die Brücken über den Kanal unter Feuer halten. Danach graben wir uns ein und warten, bis die Pioniere des Heeres den Kanal überquert haben.' },
    { s: 'Gefreiter Lenz (Sanitäter)', t: 'Die Belgier werden aus der Festung heraus und aus dem Dorf gegen uns antreten. Es sind Rekruten und Reservisten wie wir, mit Briefen in den Taschen. Die Stukas helfen, wenn ihr sie ruft – aber sie ersetzen keinen Mann, der zurückkommt.' },
  ],
  objectivesPreview: ['Mindestens 6 von 8 Kasematten/Kuppeln ausschalten', 'Das Plateau bis zur Ablösung halten (10 Minuten)', 'Optional: Alle 8 Kampfstände ausschalten', 'Optional: Mindestens 12 Mann am Leben behalten'],
  forces: ['10× Fallschirmjäger', '12× Pioniere (Hohlladungen)', '4× MG-Schützen', '4× Offiziere/Unteroffiziere', '1× Sanitäter', 'Verstärkung: 6× Fallschirmjäger springen nach etwa zwei Minuten über dem Plateau ab', 'Fähigkeiten: Sturzkampfangriff (Ju 87), Fallschirmjäger-Abwurf (1×), Rauch'],
  weather: { type: 'fog', intensity: 0.25, changes: [{ at: 240, type: 'clear', intensity: 0, fade: 120 }] },
  time: { start: '04:25', speed: 6 },
  env: { season: 'summer', sunElev: 5, sunAzim: 80, fogDensity: 0.0032 },
  camera: { x: -2, z: -22, dist: 120 },
  supplyTruck: false, stockMul: 2, // V7-M: kein automatischer Versorgungs-Lkw (Luftlandung per Lastensegler) – dafür größerer Startvorrat
  abilities: [{ id: 'ww2_airstrike_de', charges: 2 }, { id: 'ww2_paradrop_de', charges: 1 }, { id: 'smoke', charges: 2 }], // V6-B: Fallschirm-Verstärkung

  setup(g) {
    this.t0 = g.time; this.lost = 0; this.phase = 'assault'; this.relief = false;
    // Besatzung: Kampfstände (Beton, eingegraben – V5-EMAEL), MG-Nester, Flak, Infanterie in kleinen Gruppen
    for (const [name, x, z, kind, heading] of CAS) {
      const u = fort(g, kind, 'RU', x, z, { heading, tags: ['cas'], name });
      if (u) { u.hp = u.maxHp = 1000; }
    }
    fort(g, 'ww2_mgnest', 'RU', -70, 10, { heading: -Math.PI / 2 });
    fort(g, 'ww2_mgnest', 'RU', 10, 30, { heading: 0 });
    fort(g, 'ww2_foxhole', 'RU', -50, -40, {});
    g.spawn('ww2_bofors_uk', 'RU', 40, -30, { ai: { mode: 'hold' } });
    g.spawn('ww2_bofors_uk', 'RU', -75, 70, { ai: { mode: 'hold' } });
    g.spawnGroup([[uk.rifle, 4], [uk.lmg, 1]], 'RU', 40, -90, { spacing: 4, cols: 3, ai: { mode: 'guard', radius: 26 } });
    g.spawnGroup([[uk.rifle, 4], [uk.lmg, 1]], 'RU', 0, 80, { spacing: 4, cols: 3, ai: { mode: 'guard', radius: 26 } });
    g.spawnGroup([[uk.rifle, 3], [uk.lmg, 1]], 'RU', 80, 10, { spacing: 4, cols: 3, ai: { mode: 'guard', radius: 24 } });
    g.spawnGroup([[uk.rifle, 3], [uk.smg, 1]], 'RU', -90, -40, { spacing: 4, cols: 3, ai: { mode: 'guard', radius: 24 } });
    // V5-EMAEL: Lastensegler gleiten lautlos ein, rutschen aus und bleiben liegen; erst dann steigt der Trupp aus (keine Explosion)
    const TRUPP = [
      [[[de.engineer, 4], [de.officer, 1]], [[de.fj, 3], [de.lmg, 1]]],
      [[[de.engineer, 4]], [[de.fj, 3], [de.lmg, 1], [de.medic, 1]]],
      [[[de.engineer, 4], [de.officer, 1]], [[de.fj, 4], [de.lmg, 1]]],
      [[[de.fj, 3], [de.officer, 1]], [[de.smg, 3], [de.lmg, 1]]],
    ];
    const used = [0, 0, 0, 0];
    let first = Infinity;
    for (const gl of GLIDERS) {
      const units = TRUPP[gl.g][used[gl.g]++];
      const t = landGlider(g, { x: gl.x, z: gl.z, heading: HEAD + ((gl.delay * 7) % 1 - 0.5) * 0.14, delay: gl.delay, approach: 4.2, kind: 'dfs230', side: 'UA', units, group: { tags: ['trupp'] } });
      first = Math.min(first, t);
    }
    // Allgemeine Niederlage („Alle Einheiten sind gefallen“) erst prüfen, wenn der erste Trupp ausgestiegen ist
    this.noDefaultDefeat = true;
    g.later(first + 1, () => { this.noDefaultDefeat = false; });
    g.say('Hofer', 'Schleppseil ausgeklinkt! Landung in fünf, vier …', 3);
    g.later(first + 0.5, () => g.say('Kraus', 'Gelandet. Pioniere zu den Kampfständen – Schützen, deckt sie! Wer eine Ladung angebracht hat, geht sofort in Deckung.', 6));
    // Kampfstände kurz markieren, damit der Auftrag ohne Kartenstudium verständlich ist
    g.later(first + 3, () => { for (const [, x, z] of CAS) g.markerTo?.('UA', x, z, 0xffd36b, 6, 7); });

    g.addObjective('cas', `Kasematten und Kuppeln ausschalten (0/${NEED}, 8 vorhanden)`);
    g.addObjective('hold', `Plateau halten – Ablösung in ${mmss(HOLD)}`);
    g.addObjective('all', 'Alle 8 Kampfstände ausschalten', { optional: true });
    g.addObjective('men', 'Mindestens 12 Mann am Leben behalten', { optional: true });
    // V6-B: Fallschirmjäger-Verstärkung – Ju 52 werfen über dem Nordteil des Plateaus ab (Schirme sichtbar, danach steuerbar).
    // Angelehnt an den verspätet eingetroffenen Segler und die Nachschub-/Verstärkungsabwürfe am Vormittag.
    this.paraLanded = 0;
    g.later(first + 95, () => {
      if (g.ended) return;
      const p = g.players.find((q) => q.team === 'UA');
      g.say('Hofer', 'Ju 52 über uns – die Verstärkung springt! Sammelt die Männer am Nordrand des Plateaus.', 5);
      g.support?.paraDrop(p, PARA[0], PARA[1], { unit: de.fj, model: 'ju52', n: 6, noFlak: true, tags: ['trupp', 'para'], onUnit: () => { this.paraLanded++; } });
    });
    g.later(70, () => g.say('Hofer', 'Maastricht 1 und 2 decken die Brücken im Norden, Visé 1 und 2 im Süden. Die Kuppel 120 ist der große Doppelturm in der Mitte.', 6));
    // Gegenangriffe der Besatzung und der Reserve im Dorf
    g.later(150, () => { g.alert('⚠ Gegenstoß aus Richtung Eben-Emael!', 4); g.say('Kraus', 'Belgische Infanterie von Süden! Sie wollen den Eingang freikämpfen.', 5); wave(g, [[uk.rifle, 8], [uk.lmg, 2]], -190, 150, [[-170, 60], [-90, 10]], { tags: ['w'] }); });
    g.later(320, () => { g.alert('⚠ Zweiter Gegenstoß von Westen!', 4); wave(g, [[uk.rifle, 8], [uk.smg, 2], [uk.at, 1]], -230, -40, [[-150, -30], [-70, -20]], { tags: ['w'] }); wave(g, [['ww2_carrier', 1], [uk.rifle, 4]], -230, 20, [[-150, 10], [-60, 0]], { tags: ['w'] }); });
    g.later(470, () => { wave(g, [[uk.rifle, 8], [uk.lmg, 2]], 150, 200, [[100, 120], [40, 60]], { tags: ['w'] }); g.say('Lenz', 'Noch einmal von Süden. Die Munition wird knapp, spart sie.', 4); });
  },

  onKill(g, u) { if (u.side === 'UA' && !u.type.structure) this.lost++; },

  update(g, dt) {
    if (g.ended) return;
    const t = g.time - this.t0;
    const n = CAS.length - g.countTag('cas');
    const mine = alive(g, 'UA').length;
    setText(g, 'cas', `Kasematten und Kuppeln ausschalten (${Math.min(n, NEED)}/${NEED}, ${n} von 8 stumm)`);
    if (n >= NEED && g.objState('cas') === 'open') { g.setObjective('cas', 'done'); g.say('Hofer', 'Die Geschütze schweigen. Brücken sind frei. Jetzt halten, bis die Pioniere übersetzen.', 5); }
    if (n >= CAS.length && g.objState('all') === 'open') g.setObjective('all', 'done');
    if (g.objState('men') === 'open' && mine < 12 && t > 20) g.setObjective('men', 'failed');
    if (t < HOLD) setText(g, 'hold', `Plateau halten – Ablösung in ${mmss(HOLD - t)}`);
    else if (!this.relief) {
      this.relief = true;
      g.say('Hofer', 'Die Heerespioniere sind über den Kanal! Ablösung trifft ein.', 5);
      g.spawnGroup([[de.rifle, 8], [de.lmg, 2]], 'UA', -196, 110, { spacing: 4, cols: 5, ai: { mode: 'attackMove', points: [[-150, 40]], after: 'guard' } });
    }
    if (n >= NEED && t >= HOLD) {
      g.setObjective('hold', 'done');
      g.win('Das Fort ist gefallen. Nach wenigen Stunden hat der Handstreich sein Ziel erreicht – mit Dutzenden Toten auf beiden Seiten. Für die Belgier beginnt eine Besatzung, die fünf Jahre dauert; die Männer dieses Plateaus werden Teil eines Krieges, den niemand von ihnen gewählt hat.');
      return;
    }
    if (mine < 3 && t > 20) { g.setObjective('hold', 'failed'); g.lose('Das Landekommando ist aufgerieben. Die Geschütze des Forts schießen weiter.'); return; }
    if (t > LIMIT && n < NEED) { g.setObjective('cas', 'failed'); g.lose('Zu spät: Die Kampfstände sind nicht ausgeschaltet, die Brücken bleiben unter Feuer.'); }
  },
  victory: 'Das Fort ist gefallen. Der Handstreich war operativ ein Erfolg – für die Menschen auf beiden Seiten der Kasematten war er der Anfang von fünf Kriegsjahren.',
});
